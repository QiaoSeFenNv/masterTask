"""Use the site's own visible UI. No CAPTCHA solving, token extraction, or stealth patches."""

import asyncio
import hashlib
import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from playwright.async_api import Error as PlaywrightError
from playwright.async_api import async_playwright

from .domain import (
    SITE,
    STUDIO,
    AdapterError,
    JobStore,
    generation_result,
    image_extension,
    media_id,
    media_url,
    public_models,
    quota_snapshot,
    validate_generation,
)


@dataclass
class Settings:
    state_dir: Path
    output_dir: Path
    profile_dir: Path
    channel: str = "chrome"
    cdp_url: str = ""
    job_timeout: float = 660

    @classmethod
    def from_env(cls):
        home = Path(os.environ.get("LOCALAPPDATA", str(Path.home() / ".local" / "share")))
        state = Path(os.environ.get("CLAWHUD_STATE_DIR", str(home / "clawhud-mcp"))).resolve()
        return cls(
            state_dir=state,
            output_dir=Path(os.environ.get("CLAWHUD_OUTPUT_DIR", str(state / "images"))).resolve(),
            profile_dir=Path(
                os.environ.get("CLAWHUD_PROFILE_DIR", str(state / "browser-profile"))
            ).resolve(),
            channel=os.environ.get("CLAWHUD_BROWSER_CHANNEL", "chrome"),
            cdp_url=os.environ.get("CLAWHUD_CDP_URL", ""),
        )


class StateLock:
    """One service owns a state directory. Lock is released by the OS on a process crash."""

    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.file = path.open("a+b")
        self.file.seek(0)
        self.file.write(b"0")
        self.file.flush()
        self.file.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(self.file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(self.file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            self.file.close()
            raise AdapterError(
                "instance_in_use", "Another ClawHUD service owns this state directory"
            ) from exc

    def close(self):
        self.file.close()


class BrowserService:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or Settings.from_env()
        self.page = None
        self.context = None
        self.playwright = None
        self.store = None
        self.state_lock = None
        self._start_lock = asyncio.Lock()
        self._control_lock = asyncio.Lock()
        self._active_task = None
        self._active_job = ""
        self._borrowed_browser = False

    async def start(self):
        async with self._start_lock:
            if self.page is not None and not self.page.is_closed():
                if urlsplit(self.page.url).netloc != "img.clawhud.com":
                    raise AdapterError(
                        "wrong_page", "Return this service's browser tab to img.clawhud.com"
                    )
                return
            if self.context is not None:
                raise AdapterError(
                    "browser_closed", "Browser tab was closed; restart this MCP service"
                )
            if self.settings.cdp_url:
                parts = urlsplit(self.settings.cdp_url)
                if (
                    parts.scheme != "http"
                    or parts.hostname not in ("localhost", "127.0.0.1", "::1")
                    or parts.username
                    or parts.password
                ):
                    raise AdapterError(
                        "invalid_cdp", "CLAWHUD_CDP_URL must be a local HTTP debugging endpoint"
                    )
            self.state_lock = StateLock(self.settings.state_dir / "service.lock")
            self.store = JobStore(self.settings.state_dir / "jobs.sqlite3")
            self.store.interrupt_pending()
            try:
                self.playwright = await async_playwright().start()
                if self.settings.cdp_url:
                    browser = await self.playwright.chromium.connect_over_cdp(self.settings.cdp_url)
                    if not browser.contexts:
                        raise AdapterError(
                            "browser_unavailable", "No context in the attached browser"
                        )
                    self.context = browser.contexts[0]
                    self._borrowed_browser = True
                    self.page = await self.context.new_page()
                else:
                    self.context = await self.playwright.chromium.launch_persistent_context(
                        str(self.settings.profile_dir),
                        channel=self.settings.channel,
                        headless=False,
                        viewport={"width": 1280, "height": 1000},
                        locale="zh-CN",
                    )
                    self.page = (
                        self.context.pages[0]
                        if self.context.pages
                        else await self.context.new_page()
                    )
                self.page.set_default_timeout(15000)
                await self.page.goto(STUDIO, wait_until="domcontentloaded", timeout=60000)
                await self.page.locator("#image-model").wait_for(state="visible", timeout=30000)
            except BaseException as exc:
                await self.close()
                if isinstance(exc, PlaywrightError):
                    raise AdapterError(
                        "browser_unavailable",
                        "Could not open the studio. Check Chrome, network, and profile lock; "
                        "or attach a normal local Chrome with CLAWHUD_CDP_URL. No stealth fallback is used.",
                    ) from exc
                raise

    async def _read_json(self, path: str, *, ids: list[str] | None = None):
        await self.start()
        # Read in the real tab so cookies, egress IP, and quota scope match the actual generation.
        result = await self.page.evaluate(
            """async ({path, ids}) => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 20000);
            try {
                const options = {cache: 'no-store', credentials: 'same-origin', signal: controller.signal};
                if (ids !== null) {
                    options.method = 'POST'; options.headers = {'Content-Type': 'application/json'};
                    options.body = JSON.stringify({ids});
                }
                const response = await fetch(path, options);
                return {ok: response.ok, status: response.status, body: await response.json()};
            } finally { clearTimeout(timer); }
        }""",
            {"path": path, "ids": ids},
        )
        if not result["ok"] or not isinstance(result["body"], dict):
            raise AdapterError(
                "site_unavailable", f"Website read failed with HTTP {result['status']}"
            )
        return result["body"]

    async def config(self):
        return await self._read_json("/api/public/config")

    async def quota(self):
        config = await self.config()
        reset = quota_snapshot(config)["reset_at"]
        return quota_snapshot(config, self.store.spent(reset))

    async def models(self):
        return {"models": public_models(await self.config())}

    async def open_studio(self, acknowledge_announcement: bool = False):
        await self.start()
        await self.page.bring_to_front()
        notice = self.page.locator("#announcement-dialog[open]")
        announcement = await notice.inner_text() if await notice.count() else ""
        if announcement and acknowledge_announcement:
            await notice.locator(".ann-dismiss").click()
        return {
            "url": STUDIO,
            "quota": await self.quota(),
            "announcement": announcement[:4000],
            "instructions": "Read and dismiss any announcement in the browser. "
            "If Cloudflare asks for verification, complete it yourself. The service never solves it.",
        }

    async def _choose_button(self, selector: str, value: str):
        group = self.page.locator(selector)
        button = group.get_by_role("button", name=value, exact=True)
        if await button.count() != 1:
            raise AdapterError("ui_changed", f"The current browser UI does not offer {value}")
        await button.click()
        if await button.get_attribute("aria-pressed") != "true":
            raise AdapterError("ui_changed", "The website did not retain the selected option")

    async def generate(
        self,
        prompt: str,
        model_id: str = "",
        n: int = 1,
        aspect_ratio: str = "",
        quality: str = "",
        wait_seconds: int = 3,
    ):
        if (
            isinstance(wait_seconds, bool)
            or not isinstance(wait_seconds, int)
            or not 0 <= wait_seconds <= 30
        ):
            raise AdapterError("invalid_wait", "wait_seconds must be between 0 and 30")
        async with self._control_lock:
            await self.start()
            if self._active_task is not None and not self._active_task.done():
                return {
                    **self.store.get(self._active_job),
                    "instructions": "A job is already in progress. Complete verification or call clawhud_job; do not resubmit.",
                }
            if await self.page.locator("#announcement-dialog[open]").count():
                raise AdapterError(
                    "human_action_required", "Read and dismiss the website announcement first"
                )
            workflow = self.page.locator('[data-workflow="generate"]')
            if await workflow.count() != 1:
                raise AdapterError("ui_changed", "Generation workflow control is unavailable")
            if await workflow.get_attribute("aria-selected") != "true":
                await workflow.click()
            selection = self.page.locator("#image-model")
            config = await self.config()
            chosen = model_id or await selection.input_value()
            candidates = public_models(config)
            if not model_id and not any(
                m.get("id") == chosen and m["available"] for m in candidates
            ):
                chosen = next((m["id"] for m in candidates if m["available"]), "")
            reset = quota_snapshot(config)["reset_at"]
            model = validate_generation(
                config, chosen, prompt, n, aspect_ratio, quality, self.store.spent(reset)
            )
            await selection.select_option(chosen)
            if await selection.input_value() != chosen:
                raise AdapterError("ui_changed", "Selected model did not match")
            if aspect_ratio:
                canvas = self.page.locator("#native-image-canvas")
                if await canvas.count():
                    await canvas.select_option(aspect_ratio)
                    if await canvas.input_value() != aspect_ratio:
                        raise AdapterError("ui_changed", "Selected canvas did not match")
                elif len(model.get("aspect_ratios", [])) > 1:
                    await self._choose_button(".ratio-tile-grid", aspect_ratio)
            if quality:
                quality_input = self.page.locator("#image-quality")
                if await quality_input.count():
                    await quality_input.select_option(quality)
                    if await quality_input.input_value() != quality:
                        raise AdapterError("ui_changed", "Selected quality did not match")
            if await self.page.locator(".image-count-options").count():
                await self._choose_button(".image-count-options", str(n))
            elif n != 1:
                raise AdapterError("ui_changed", "The current website UI only supports one image")
            await self.page.locator("#prompt").fill(prompt)
            if await self.page.locator("#prompt").input_value() != prompt:
                raise AdapterError("ui_changed", "The website did not retain the prompt")
            button = self.page.locator(".sb-footer .btn-generate")
            if await button.count() != 1 or not await button.is_enabled():
                raise AdapterError(
                    "ui_unavailable", "Generate is disabled; inspect the studio before retrying"
                )
            # Re-check the authoritative quota immediately before reserving and clicking.
            config = await self.config()
            reset = quota_snapshot(config)["reset_at"]
            validate_generation(
                config, chosen, prompt, n, aspect_ratio, quality, self.store.spent(reset)
            )
            job_id = self.store.reserve(
                reset,
                n,
                {
                    "model_id": chosen,
                    "model_label": model.get("label", ""),
                    "prompt": prompt,
                    "aspect_ratio": aspect_ratio,
                    "quality": quality,
                    "media_ids": [],
                    "files": [],
                },
            )
            self._active_job = job_id
            self._active_task = asyncio.create_task(self._run_job(job_id, button, config))
        return await self.job(job_id, wait_seconds)

    async def _run_job(self, job_id: str, button, config: dict):
        posted = False
        loop = asyncio.get_running_loop()
        received = loop.create_future()

        def matches(request):
            return (
                request.method == "POST"
                and request.url.split("?", 1)[0] == SITE + "/api/public/generate"
            )

        def on_request(request):
            nonlocal posted
            if matches(request):
                posted = True
                self.store.update(job_id, "submitted")

        def on_response(response):
            if matches(response.request) and not received.done():
                received.set_result(response)

        self.page.on("request", on_request)
        self.page.on("response", on_response)
        try:
            self.store.update(
                job_id,
                "waiting_for_verification" if config.get("turnstile_enabled") else "prepared",
            )
            await (
                button.click()
            )  # Exactly one ordinary UI submission. Never click the CAPTCHA iframe.
            deadline = loop.time() + self.settings.job_timeout
            while not received.done():
                if self.page.is_closed():
                    raise AdapterError(
                        "unknown_result", "Browser closed; inspect history instead of resubmitting"
                    )
                errors = await self.page.locator(".studio-err").all_text_contents()
                if errors and not posted:
                    self.store.update(
                        job_id,
                        "not_submitted",
                        error="verification_or_ui_failed",
                        message="Website stopped before submitting. Inspect the visible browser.",
                    )
                    return
                if loop.time() >= deadline:
                    raise AdapterError(
                        "unknown_result", "Timed out; inspect history instead of resubmitting"
                    )
                await asyncio.sleep(0.5)
            response = received.result()
            async with asyncio.timeout(max(1, deadline - loop.time())):
                parsed = generation_result(
                    response.status, response.headers.get("content-type", ""), await response.body()
                )
            state = parsed.pop("state")
            self.store.update(job_id, state, **parsed)
            if state == "succeeded":
                try:
                    result = await self.download(parsed["media_ids"])
                    self.store.update(job_id, "succeeded", **result)
                except Exception:
                    self.store.update(
                        job_id,
                        "succeeded",
                        download_error="Image generated but download failed; "
                        "use clawhud_download, not another generation.",
                    )
        except asyncio.CancelledError:
            self.store.update(
                job_id, "unknown", error="interrupted", message="Do not automatically resubmit"
            )
            raise
        except Exception:
            self.store.update(
                job_id,
                "unknown",
                error="unknown_result",
                message="Outcome is uncertain. Inspect website history; do not automatically resubmit.",
            )
        finally:
            self.page.remove_listener("request", on_request)
            self.page.remove_listener("response", on_response)
            if not received.done():
                received.cancel()

    async def job(self, job_id: str = "", wait_seconds: int = 0):
        await self.start()
        if (
            isinstance(wait_seconds, bool)
            or not isinstance(wait_seconds, int)
            or not 0 <= wait_seconds <= 30
        ):
            raise AdapterError("invalid_wait", "wait_seconds must be between 0 and 30")
        chosen = job_id or self._active_job
        if not chosen:
            raise AdapterError("job_not_found", "Provide a job_id returned by clawhud_generate")
        if wait_seconds and chosen == self._active_job and self._active_task is not None:
            await asyncio.wait(
                {self._active_task}, timeout=wait_seconds
            )  # Timeout does not cancel submission.
        result = self.store.get(chosen)
        if result["state"] == "waiting_for_verification":
            result["instructions"] = (
                "Complete Cloudflare verification in the visible browser, then call "
            )
            result["instructions"] += "clawhud_job with this job_id. Do not generate again."
        if result["state"] == "unknown":
            result["instructions"] = (
                "Inspect clawhud_history/the website. No automatic retry; quota stays reserved."
            )
        return result

    async def history(self, limit: int = 20):
        if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 120:
            raise AdapterError("invalid_limit", "limit must be between 1 and 120")
        body = await self._read_json(f"/api/public/creator/media?limit={limit}&offset=0")
        items = body.get("items", body.get("media", []))
        if not isinstance(items, list):
            raise AdapterError("config_changed", "Unexpected history response")
        fields = ("id", "url", "mime", "model_label", "date", "moderation", "owner_hidden")
        return {
            "items": [
                {k: item[k] for k in fields if k in item}
                for item in items[:limit]
                if isinstance(item, dict)
            ]
        }

    async def download(self, media_ids: list[str]):
        if not isinstance(media_ids, list) or not 1 <= len(media_ids) <= 10:
            raise AdapterError("invalid_media_id", "Provide between 1 and 10 media IDs")
        ids = list(dict.fromkeys(media_id(value) for value in media_ids))
        body = await self._read_json("/api/public/media/check", ids=ids)
        descriptors = {
            item["id"]: item
            for item in body.get("items", [])
            if isinstance(item, dict) and item.get("id") in ids
        }
        # Creator-owned pending images may not yet be in the public media descriptors.
        missing = [
            value for value in ids if value not in descriptors or not descriptors[value].get("url")
        ]
        if missing:
            history = await self.history(120)
            descriptors.update(
                {item["id"]: item for item in history["items"] if item.get("id") in missing}
            )
        self.settings.output_dir.mkdir(parents=True, exist_ok=True)
        files = []
        for value in ids:
            item = descriptors.get(value, {})
            url = media_url(item.get("url"))
            response = await self.context.request.get(url, max_redirects=0, timeout=60000)
            try:
                if response.status != 200:
                    raise AdapterError(
                        "download_unavailable", f"Original image returned HTTP {response.status}"
                    )
                raw = await response.body()
                if len(raw) > 32 * 1024 * 1024:
                    raise AdapterError(
                        "image_too_large", "Original image exceeds the 32 MiB download cap"
                    )
                extension = image_extension(raw)
                target = self.settings.output_dir / (value + extension)
                if target.exists():
                    if hashlib.sha256(target.read_bytes()).digest() != hashlib.sha256(raw).digest():
                        raise AdapterError(
                            "file_exists", "A different image already exists at the target path"
                        )
                else:
                    with target.open("xb") as handle:
                        handle.write(raw)
                files.append(
                    {
                        "media_id": value,
                        "path": str(target),
                        "bytes": len(raw),
                        "sha256": hashlib.sha256(raw).hexdigest(),
                    }
                )
            finally:
                await response.dispose()
        return {"files": files}

    async def close(self):
        if self._active_task is not None and not self._active_task.done():
            self._active_task.cancel()
            await asyncio.gather(self._active_task, return_exceptions=True)
        try:
            if self.context is not None:
                if self._borrowed_browser:
                    if self.page is not None and not self.page.is_closed():
                        await self.page.close()
                else:
                    await self.context.close()
        finally:
            if self.playwright is not None:
                await self.playwright.stop()
            if self.store is not None:
                self.store.close()
            if self.state_lock is not None:
                self.state_lock.close()
            self.context = self.page = self.playwright = self.store = self.state_lock = None
