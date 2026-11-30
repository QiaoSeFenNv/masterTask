"""CLI fallback plus the stdio MCP entry point."""

import argparse
import asyncio
import json
import sys

from .browser import BrowserService
from .domain import AdapterError
from .server import create_server


def emit(value):
    print(json.dumps(value, ensure_ascii=False, indent=2), flush=True)


async def run(args):
    service = BrowserService()
    try:
        if args.command == "open":
            result = await service.open_studio(args.acknowledge_announcement)
        elif args.command == "quota":
            result = await service.quota()
        elif args.command == "models":
            result = await service.models()
        elif args.command == "history":
            result = await service.history(args.limit)
        elif args.command == "job":
            result = await service.job(args.job_id)
        elif args.command == "download":
            result = await service.download(args.media_ids)
        else:
            prompt = args.prompt
            if args.prompt_file:
                prompt = args.prompt_file.read_text(encoding="utf-8")
            result = await service.generate(
                prompt, args.model_id, args.n, args.aspect_ratio, args.quality, args.wait_seconds
            )
        emit(result)
        if getattr(args, "keep_open", False):
            if args.command == "generate":
                previous = result.get("state")
                while not service.page.is_closed() and previous in (
                    "prepared",
                    "waiting_for_verification",
                    "submitted",
                ):
                    result = await service.job(result["job_id"], wait_seconds=10)
                    if result["state"] != previous:
                        emit(result)
                        previous = result["state"]
            if not service.page.is_closed():
                print(
                    "Browser left open for inspection; close its tab/window to end this CLI.",
                    file=sys.stderr,
                )
                await service.page.wait_for_event("close", timeout=0)
        return 0
    except AdapterError as exc:
        emit({"state": "error", "error": exc.code, "message": str(exc)})
        return 1
    except Exception:
        emit(
            {
                "state": "error",
                "error": "browser_operation_failed",
                "message": "Inspect Chrome, the visible studio, and the local configuration",
            }
        )
        return 1
    finally:
        await service.close()


def main():
    from pathlib import Path

    # Windows pipe encoding must not corrupt Chinese prompts or JSON output.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="ClawHUD browser-backed MCP / CLI")
    sub = parser.add_subparsers(dest="command")
    sub.add_parser("serve", help="Run the stdio MCP server (default)")
    opened = sub.add_parser("open", help="Open the studio for normal human interaction")
    opened.add_argument("--keep-open", action="store_true")
    opened.add_argument("--acknowledge-announcement", action="store_true")
    sub.add_parser("quota")
    sub.add_parser("models")
    history = sub.add_parser("history")
    history.add_argument("--limit", type=int, default=20)
    job = sub.add_parser("job", help="Read a local durable job; never resubmit")
    job.add_argument("job_id")
    download = sub.add_parser("download")
    download.add_argument("media_ids", nargs="+")
    generate = sub.add_parser(
        "generate", help="Submit exactly once; --keep-open allows human verification"
    )
    prompt = generate.add_mutually_exclusive_group(required=True)
    prompt.add_argument("--prompt")
    prompt.add_argument("--prompt-file", type=Path)
    generate.add_argument("--model-id", default="")
    generate.add_argument("--n", type=int, default=1)
    generate.add_argument("--aspect-ratio", default="")
    generate.add_argument("--quality", default="")
    generate.add_argument("--wait-seconds", type=int, default=3)
    generate.add_argument("--keep-open", action="store_true")
    args = parser.parse_args()
    if args.command in (None, "serve"):
        create_server().run(transport="stdio")
    else:
        sys.exit(asyncio.run(run(args)))


if __name__ == "__main__":
    main()
