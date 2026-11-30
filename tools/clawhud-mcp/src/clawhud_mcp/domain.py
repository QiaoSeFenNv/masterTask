"""Pure validation, response parsing, and a durable conservative daily budget."""

import json
import re
import sqlite3
import uuid
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urljoin, urlsplit

SITE = "https://img.clawhud.com"
STUDIO = SITE + "/?lang=zh-CN"
DAILY_CAP = 10
MEDIA_ID = re.compile(r"^[a-zA-Z0-9_-]{1,128}$")


class AdapterError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def integer(value, name: str, minimum: int = 0) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
        raise AdapterError("config_changed", f"Invalid website field: {name}")
    return value


def quota_snapshot(config: dict, local_used: int = 0) -> dict:
    limit = integer(config.get("ip_daily"), "ip_daily")
    used = integer(config.get("used_today"), "used_today")
    reset = config.get("reset_at")
    try:
        parsed = datetime.fromisoformat(reset)
        if parsed.utcoffset() is None:
            raise ValueError("Missing timezone")
    except (TypeError, ValueError) as exc:
        raise AdapterError("config_changed", "Website reset_at is missing or invalid") from exc
    server_remaining = None if config.get("quota_exempt") is True else max(0, limit - used)
    local_remaining = max(0, DAILY_CAP - local_used)
    return {
        "site_daily_limit": limit,
        "site_used_today": used,
        "site_remaining": server_remaining,
        "local_daily_cap": DAILY_CAP,
        "local_reserved_or_spent": local_used,
        "remaining": min(local_remaining, server_remaining)
        if server_remaining is not None
        else local_remaining,
        "reset_at": parsed.isoformat(),
        "human_verification_enabled": config.get("turnstile_enabled") is True,
    }


def public_models(config: dict) -> list[dict]:
    models = config.get("models")
    if not isinstance(models, list):
        raise AdapterError("config_changed", "Website model list is unavailable")
    keys = ("id", "label", "provider", "aspect_ratios", "resolutions", "qualities", "max_images")
    result = []
    for model in models:
        if not isinstance(model, dict) or "generate" not in model.get("capabilities", {}).get(
            "modes", []
        ):
            continue
        item = {key: model[key] for key in keys if key in model}
        item["available"] = model.get("provider") not in config.get("pending_providers", [])
        item["daily_subquotas"] = config.get("daily_subquotas", {}).get(model.get("id"), {})
        result.append(item)
    return result


def validate_generation(
    config: dict,
    model_id: str,
    prompt: str,
    n: int,
    aspect_ratio: str = "",
    quality: str = "",
    local_used: int = 0,
) -> dict:
    if not isinstance(prompt, str) or not prompt.strip():
        raise AdapterError("invalid_prompt", "A non-empty prompt is required")
    max_length = integer(config.get("prompt_max_len", 10000), "prompt_max_len", 1)
    if len(prompt) > max_length:
        raise AdapterError("invalid_prompt", f"Prompt exceeds {max_length} Unicode characters")
    if isinstance(n, bool) or not isinstance(n, int) or n < 1:
        raise AdapterError("invalid_count", "n must be a positive integer")
    model = next((m for m in public_models(config) if m.get("id") == model_id), None)
    if model is None:
        raise AdapterError("invalid_model", "Choose a current model ID from clawhud_models")
    if not model["available"]:
        raise AdapterError("model_unavailable", "The website has not enabled this provider yet")
    maximum = min(
        integer(config.get("max_n", 1), "max_n", 1),
        integer(model.get("max_images", 1), "max_images", 1),
    )
    if n > maximum:
        raise AdapterError(
            "invalid_count", f"This model currently permits at most {maximum} image(s)"
        )
    if n > quota_snapshot(config, local_used)["remaining"]:
        raise AdapterError("quota_exhausted", "Not enough daily quota; wait until reset_at")
    for scope, quota in model.get("daily_subquotas", {}).items():
        if quota.get("exempt") is True:
            continue
        remaining = integer(quota.get("remaining"), f"{scope}.remaining")
        if n > remaining:
            raise AdapterError(
                "subquota_exhausted", f"The {scope} quota is insufficient for this model"
            )
    if aspect_ratio and aspect_ratio not in model.get("aspect_ratios", []):
        raise AdapterError(
            "invalid_aspect", "Choose an aspect_ratio advertised by the selected model"
        )
    if quality and quality not in model.get("qualities", []):
        raise AdapterError("invalid_quality", "Choose a quality advertised by the selected model")
    if model.get("provider") == "nai" and not prompt.isascii():
        raise AdapterError(
            "invalid_prompt", "This website requires an ASCII/English prompt for this model"
        )
    return model


def media_id(value: str) -> str:
    if not isinstance(value, str) or not MEDIA_ID.fullmatch(value):
        raise AdapterError("invalid_media_id", "Invalid media ID")
    return value


def media_url(value: str) -> str:
    if not isinstance(value, str):
        raise AdapterError("unsafe_url", "Missing original media URL")
    url = urljoin(SITE + "/", value)
    parts = urlsplit(url)
    if (
        parts.scheme != "https"
        or parts.netloc != "img.clawhud.com"
        or parts.username
        or parts.password
        or parts.fragment
        or not parts.path.startswith("/media/")
        or ".." in parts.path
    ):
        raise AdapterError(
            "unsafe_url", "Only original images on img.clawhud.com may be downloaded"
        )
    return url


def image_extension(body: bytes) -> str:
    if body.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if body.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if body.startswith(b"RIFF") and body[8:12] == b"WEBP":
        return ".webp"
    raise AdapterError("invalid_image", "Response is not a PNG, JPEG, or WebP image")


def generation_result(status: int, content_type: str, body: bytes) -> dict:
    events = []
    if "text/event-stream" in content_type:
        # Support CRLF, named events, and multiline data fields. Never return preview base64.
        event_type, data = "", []
        for line in body.decode("utf-8").replace("\r\n", "\n").split("\n") + [""]:
            if line.startswith("event:"):
                event_type = line[6:].strip()
            elif line.startswith("data:"):
                data.append(line[5:].lstrip())
            elif not line:
                if data:
                    event = json.loads("\n".join(data))
                    if isinstance(event, dict):
                        event.setdefault("type", event_type)
                        events.append(event)
                event_type, data = "", []
        terminal = next((e for e in reversed(events) if e.get("type") in ("done", "error")), {})
    else:
        terminal = json.loads(body)
    if not isinstance(terminal, dict):
        raise AdapterError(
            "unknown_result", "Unexpected generation response; do not resubmit automatically"
        )
    code = terminal.get("error")
    if status == 409 and code == "duplicate_request":
        return {"state": "unknown", "error": "duplicate_request", "media_ids": []}
    if status >= 400 or terminal.get("type") == "error" or code:
        return {"state": "failed", "error": str(code or "request_rejected")[:100], "media_ids": []}
    ids = terminal.get("ids", [])
    if not isinstance(ids, list):
        ids = []
    ids = list(ids)
    if terminal.get("id"):
        ids.append(terminal["id"])
    for item in terminal.get("items", []):
        if isinstance(item, dict) and item.get("id"):
            ids.append(item["id"])
    if not ids and terminal.get("url"):
        ids.append(Path(urlsplit(media_url(terminal["url"])).path).stem)
    ids = list(dict.fromkeys(media_id(value) for value in ids))
    return {
        "state": "succeeded" if ids else "unknown",
        "media_ids": ids,
        **({"error": "unknown_result"} if not ids else {}),
    }


class JobStore:
    """Reserve before clicking; uncertain or failed submissions conservatively consume the local cap."""

    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, timeout=10)
        self.db.execute("""CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY, reset_at TEXT NOT NULL, n INTEGER NOT NULL,
            state TEXT NOT NULL, created_at TEXT NOT NULL, details TEXT NOT NULL)""")
        self.db.commit()

    def spent(self, reset_at: str) -> int:
        return self.db.execute(
            "SELECT COALESCE(SUM(n),0) FROM jobs WHERE reset_at=? AND state!='not_submitted'",
            (reset_at,),
        ).fetchone()[0]

    def reserve(self, reset_at: str, n: int, details: dict) -> str:
        integer(n, "n", 1)
        try:
            self.db.execute("BEGIN IMMEDIATE")
            if self.spent(reset_at) + n > DAILY_CAP:
                raise AdapterError("quota_exhausted", "Local daily cap of 10 has been reached")
            job_id = uuid.uuid4().hex
            self.db.execute(
                "INSERT INTO jobs VALUES (?,?,?,?,?,?)",
                (
                    job_id,
                    reset_at,
                    n,
                    "prepared",
                    datetime.now(UTC).isoformat(),
                    json.dumps(details),
                ),
            )
            self.db.commit()
            return job_id
        except BaseException:
            self.db.rollback()
            raise

    def get(self, job_id: str) -> dict:
        row = self.db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        if not row:
            raise AdapterError("job_not_found", "Unknown local job_id")
        return {
            "job_id": row[0],
            "reset_at": row[1],
            "n": row[2],
            "state": row[3],
            "created_at": row[4],
            **json.loads(row[5]),
        }

    def update(self, job_id: str, state: str, **details) -> None:
        previous = self.get(job_id)
        for key in ("job_id", "reset_at", "n", "state", "created_at"):
            previous.pop(key, None)
        previous.update(details)
        self.db.execute(
            "UPDATE jobs SET state=?,details=? WHERE id=?", (state, json.dumps(previous), job_id)
        )
        self.db.commit()

    def interrupt_pending(self) -> None:
        self.db.execute(
            "UPDATE jobs SET state='unknown' WHERE state IN "
            "('prepared','waiting_for_verification','submitted')"
        )
        self.db.commit()

    def close(self) -> None:
        self.db.close()
