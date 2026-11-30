import json

import pytest

from clawhud_mcp.browser import StateLock
from clawhud_mcp.domain import (
    AdapterError,
    JobStore,
    generation_result,
    image_extension,
    media_url,
    public_models,
    quota_snapshot,
    validate_generation,
)


@pytest.fixture
def config():
    return {
        "ip_daily": 10,
        "used_today": 0,
        "reset_at": "2026-12-01T00:00:00+08:00",
        "turnstile_enabled": True,
        "max_n": 2,
        "prompt_max_len": 10,
        "models": [
            {
                "id": "m1",
                "label": "Test",
                "provider": "test",
                "max_images": 2,
                "capabilities": {"modes": ["generate"]},
                "aspect_ratios": ["1:1", "16:9"],
                "qualities": ["low", "high"],
            }
        ],
    }


def test_quota_follows_website_and_local_cap(config):
    config.update(used_today=8)
    assert quota_snapshot(config)["remaining"] == 2
    assert quota_snapshot(config, local_used=9)["remaining"] == 1
    config["quota_exempt"] = True
    assert quota_snapshot(config, local_used=10)["remaining"] == 0
    assert quota_snapshot(config)["reset_at"] == "2026-12-01T00:00:00+08:00"


@pytest.mark.parametrize(
    "field,value",
    [
        ("ip_daily", True),
        ("used_today", -1),
        ("reset_at", "bad"),
        ("reset_at", "2026-12-01T00:00:00"),
    ],
)
def test_bad_quota_fails_closed(config, field, value):
    config[field] = value
    with pytest.raises(AdapterError, match="Invalid|invalid"):
        quota_snapshot(config)


@pytest.mark.parametrize("n", [0, -1, True, 3])
def test_invalid_count_never_reaches_browser(config, n):
    with pytest.raises(AdapterError):
        validate_generation(config, "m1", "cat", n)


def test_provider_and_model_subquotas(config):
    config["daily_subquotas"] = {"m1": {"provider": {"remaining": 0, "limit": 2}}}
    with pytest.raises(AdapterError) as exc:
        validate_generation(config, "m1", "cat", 1)
    assert exc.value.code == "subquota_exhausted"
    config["daily_subquotas"]["m1"]["provider"]["exempt"] = True
    assert validate_generation(config, "m1", "cat", 1)["id"] == "m1"
    config["daily_subquotas"]["m1"]["model"] = {"remaining": 0}
    with pytest.raises(AdapterError):
        validate_generation(config, "m1", "cat", 1)


def test_unavailable_models_and_unicode_length(config):
    config["pending_providers"] = ["test"]
    assert public_models(config)[0]["available"] is False
    with pytest.raises(AdapterError) as exc:
        validate_generation(config, "m1", "cat", 1)
    assert exc.value.code == "model_unavailable"
    config["pending_providers"] = []
    config["prompt_max_len"] = 2
    assert validate_generation(config, "m1", "🐱🐈", 1)
    with pytest.raises(AdapterError):
        validate_generation(config, "m1", "🐱🐈🐯", 1)


@pytest.mark.parametrize(
    "url",
    [
        "https://evil.invalid/media/a.png",
        "//evil.invalid/media/a.png",
        "/thumb/a.png",
        "http://img.clawhud.com/media/a.png",
        "/media/../admin",
        "/media/%2e%2e/admin",
        "https://img.clawhud.com.evil.invalid/media/a.png",
    ],
)
def test_download_url_is_origin_and_path_restricted(url):
    with pytest.raises(AdapterError):
        media_url(url)


def test_original_url_and_real_image_extensions():
    assert media_url("/media/a.png") == "https://img.clawhud.com/media/a.png"
    assert image_extension(b"\x89PNG\r\n\x1a\nmore") == ".png"
    assert image_extension(b"\xff\xd8\xffmore") == ".jpg"
    assert image_extension(b"RIFF1234WEBPmore") == ".webp"
    with pytest.raises(AdapterError):
        image_extension(b"<html>not an image</html>")


def test_json_and_sse_results_without_preview_data():
    assert generation_result(
        200, "application/json", b'{"ids":["a","a"],"items":[{"id":"b"}]}'
    ) == {
        "state": "succeeded",
        "media_ids": ["a", "b"],
    }
    body = (
        b'data: {"type":"preview","b64":"secret-preview"}\r\n\r\n'
        b'event: done\r\ndata: {"id":\r\ndata: "image1"}\r\n\r\n'
    )
    result = generation_result(200, "text/event-stream", body)
    assert result == {"state": "succeeded", "media_ids": ["image1"]}
    assert "secret-preview" not in json.dumps(result)
    assert (
        generation_result(409, "application/json", b'{"error":"duplicate_request"}')["state"]
        == "unknown"
    )
    assert (
        generation_result(200, "text/event-stream", b'data: {"type":"error","error":"quota"}\n\n')[
            "state"
        ]
        == "failed"
    )
    assert generation_result(200, "application/json", b"{}")["state"] == "unknown"


def test_journal_persists_and_uncertain_submissions_keep_budget(tmp_path):
    file = tmp_path / "jobs.sqlite3"
    store = JobStore(file)
    first = store.reserve("day1", 6, {})
    store.update(first, "unknown")
    second = store.reserve("day1", 4, {})
    with pytest.raises(AdapterError):
        store.reserve("day1", 1, {})
    store.update(second, "not_submitted")
    assert store.spent("day1") == 6
    store.close()
    reopened = JobStore(file)
    assert reopened.spent("day1") == 6
    assert reopened.spent("day2") == 0
    reopened.close()


def test_cross_connection_reservations_and_restart(tmp_path):
    a = JobStore(tmp_path / "jobs.sqlite3")
    b = JobStore(tmp_path / "jobs.sqlite3")
    job_id = a.reserve("day", 10, {})
    with pytest.raises(AdapterError):
        b.reserve("day", 1, {})
    b.interrupt_pending()
    assert a.get(job_id)["state"] == "unknown"
    assert a.spent("day") == 10
    a.close()
    b.close()


def test_state_lock_excludes_another_instance(tmp_path):
    lock = StateLock(tmp_path / "service.lock")
    try:
        with pytest.raises(AdapterError) as exc:
            StateLock(tmp_path / "service.lock")
        assert exc.value.code == "instance_in_use"
    finally:
        lock.close()
    replacement = StateLock(tmp_path / "service.lock")
    replacement.close()
