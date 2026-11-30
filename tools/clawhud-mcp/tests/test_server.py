import sys

from mcp import Client
from mcp.client.stdio import StdioServerParameters

from clawhud_mcp.domain import AdapterError
from clawhud_mcp.server import create_server


class FakeService:
    closed = False

    async def quota(self):
        return {"remaining": 10, "reset_at": "2026-12-01T00:00:00+08:00"}

    async def generate(self, *args):
        raise AdapterError("quota_exhausted", "Stop; wait until reset")

    async def close(self):
        self.closed = True


async def test_sdk_memory_roundtrip_structured_output_and_errors():
    service = FakeService()
    async with Client(create_server(service)) as client:
        tools = (await client.list_tools()).tools
        assert len(tools) == 7
        generate = next(t for t in tools if t.name == "clawhud_generate")
        assert generate.annotations.idempotent_hint is False
        result = await client.call_tool("clawhud_quota")
        assert result.structured_content["remaining"] == 10
        failed = await client.call_tool("clawhud_generate", {"prompt": "cat"})
        assert failed.is_error is True
        assert "quota_exhausted" in failed.content[0].text
    assert service.closed is True


async def test_real_stdio_handshake_discovery_and_resource_without_browser(tmp_path):
    params = StdioServerParameters(
        command=sys.executable,
        args=["-m", "clawhud_mcp.cli", "serve"],
        env={"CLAWHUD_STATE_DIR": str(tmp_path)},
    )
    async with Client(params, read_timeout_seconds=20) as client:
        names = {tool.name for tool in (await client.list_tools()).tools}
        assert {"clawhud_generate", "clawhud_job", "clawhud_quota"} <= names
        resource = await client.read_resource("clawhud://guide")
        assert "Cloudflare" in resource.contents[0].text
    assert not (tmp_path / "browser-profile").exists()
