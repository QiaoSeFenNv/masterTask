import asyncio
import json
from unittest.mock import AsyncMock

import pytest
from playwright.async_api import async_playwright

from clawhud_mcp.browser import BrowserService, Settings
from clawhud_mcp.domain import AdapterError, JobStore

# Completely offline fixture. The mock verification button is not a real CAPTCHA.
HTML = """<!doctype html><html><body>
<button data-workflow="generate" aria-selected="true">Generate workflow</button>
<select id="image-model"><option value="m1">Test</option></select>
<textarea id="prompt"></textarea>
<div class="ratio-tile-grid"><button aria-pressed="true" onclick="choose(this)">1:1</button>
<button aria-pressed="false" onclick="choose(this)">16:9</button></div>
<div class="image-count-options"><button aria-pressed="true" onclick="choose(this)">1</button>
<button aria-pressed="false" onclick="choose(this)">2</button></div>
<div class="sb-footer"><button class="btn-generate" onclick="submit()">Generate</button></div>
<button id="mock-confirm" onclick="humanReady=true;send()">Complete mock verification</button>
<script>
window.clicks=0;window.posts=0;window.humanReady=false;
function choose(button){for(const b of button.parentElement.children)b.setAttribute('aria-pressed','false');
button.setAttribute('aria-pressed','true');}
function submit(){window.clicks++;
if(window.failUI){const e=document.createElement('div');e.className='studio-err';e.textContent='Stopped';
document.body.append(e);return;}
if(!window.needHuman || window.humanReady)send();}
async function send(){window.posts++;
await fetch('/api/public/generate',{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({n:Number(document.querySelector('.image-count-options [aria-pressed=true]').textContent),
prompt:document.querySelector('#prompt').value})});}
</script></body></html>"""


@pytest.fixture
async def service(tmp_path):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel="chrome", headless=True)
        context = await browser.new_context()
        config = {
            "ip_daily": 10,
            "used_today": 0,
            "max_n": 2,
            "reset_at": "2026-12-01T00:00:00+08:00",
            "turnstile_enabled": True,
            "models": [
                {
                    "id": "m1",
                    "provider": "test",
                    "max_images": 2,
                    "capabilities": {"modes": ["generate"]},
                    "aspect_ratios": ["1:1", "16:9"],
                }
            ],
        }
        requests = []

        async def route_handler(route):
            path = route.request.url.split("img.clawhud.com", 1)[-1]
            if path == "/api/public/config":
                await route.fulfill(json=config)
            elif path == "/api/public/generate":
                requests.append(json.loads(route.request.post_data))
                await route.fulfill(json={"ids": ["made1"]})
            elif path == "/":
                await route.fulfill(content_type="text/html", body=HTML)
            else:
                await route.fulfill(status=404, body="offline fixture: unexpected URL")

        await context.route("**/*", route_handler)
        page = await context.new_page()
        await page.goto("https://img.clawhud.com/")
        svc = BrowserService(Settings(tmp_path, tmp_path / "images", tmp_path / "profile"))
        svc.page, svc.context = page, context
        svc.store = JobStore(tmp_path / "jobs.sqlite3")
        # APIRequestContext downloads are independently tested with a fake request client below.
        svc.download = AsyncMock(return_value={"files": [{"path": "offline/made1.png"}]})
        try:
            yield svc, requests
        finally:
            await svc.close()
            await browser.close()


async def test_normal_form_submission_once_and_duplicate_call_returns_same_job(service):
    svc, requests = service
    first = await svc.generate("cat", n=2, aspect_ratio="16:9", wait_seconds=0)
    second = await svc.generate("cat", n=2, wait_seconds=0)
    assert first["job_id"] == second["job_id"]
    final = await svc.job(first["job_id"], wait_seconds=3)
    assert final["state"] == "succeeded"
    assert requests == [{"n": 2, "prompt": "cat"}]
    assert await svc.page.evaluate("window.clicks") == 1
    assert await svc.page.locator('.ratio-tile-grid [aria-pressed="true"]').inner_text() == "16:9"
    svc.download.assert_awaited_once_with(["made1"])


async def test_human_verification_waits_and_polling_never_resubmits(service):
    svc, requests = service
    await svc.page.evaluate("window.needHuman=true")
    first = await svc.generate("cat", wait_seconds=0)
    await asyncio.sleep(0.2)
    pending = await svc.job(first["job_id"])
    assert pending["state"] == "waiting_for_verification"
    assert requests == []
    again = await svc.generate("cat", wait_seconds=0)
    assert again["job_id"] == first["job_id"]
    assert await svc.page.evaluate("window.clicks") == 1
    # Simulate the user, on our own offline fixture, not a Cloudflare iframe.
    await svc.page.locator("#mock-confirm").click()
    final = await svc.job(first["job_id"], wait_seconds=3)
    assert final["state"] == "succeeded"
    assert len(requests) == 1


async def test_no_submission_ui_error_releases_only_unspent_reservation(service):
    svc, requests = service
    await svc.page.evaluate("window.failUI=true")
    result = await svc.generate("cat", wait_seconds=2)
    assert result["state"] == "not_submitted"
    assert requests == []
    assert (await svc.quota())["local_reserved_or_spent"] == 0


async def test_timeout_preserves_budget_and_does_not_retry(service):
    svc, requests = service
    await svc.page.evaluate("window.needHuman=true")
    svc.settings.job_timeout = 0.05
    result = await svc.generate("cat", wait_seconds=2)
    assert result["state"] == "unknown"
    assert requests == []
    assert (await svc.quota())["local_reserved_or_spent"] == 1
    assert await svc.page.evaluate("window.clicks") == 1


async def test_invalid_counts_do_not_click(service):
    svc, requests = service
    with pytest.raises(AdapterError):
        await svc.generate("cat", n=11)
    assert requests == []
    assert await svc.page.evaluate("window.clicks") == 0


async def test_downloads_validate_bytes_and_never_overwrite(tmp_path):
    from types import SimpleNamespace

    raw = b"\x89PNG\r\n\x1a\nimage-data"
    response = SimpleNamespace(status=200, body=AsyncMock(return_value=raw), dispose=AsyncMock())
    request = SimpleNamespace(get=AsyncMock(return_value=response))
    svc = BrowserService(Settings(tmp_path, tmp_path / "images", tmp_path / "profile"))
    svc.context = SimpleNamespace(request=request)
    svc._read_json = AsyncMock(return_value={"items": [{"id": "made1", "url": "/media/made1.png"}]})
    result = await svc.download(["made1"])
    path = svc.settings.output_dir / "made1.png"
    assert path.read_bytes() == raw
    assert result["files"][0]["bytes"] == len(raw)
    request.get.assert_awaited_with(
        "https://img.clawhud.com/media/made1.png", max_redirects=0, timeout=60000
    )
    assert await svc.download(["made1"]) == result
    response.body.return_value = b"\x89PNG\r\n\x1a\ndifferent-image"
    with pytest.raises(AdapterError) as exc:
        await svc.download(["made1"])
    assert exc.value.code == "file_exists"
    assert path.read_bytes() == raw
