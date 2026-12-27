"""Exercise the actual built public snapshot over PHP's loopback HTTP server."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import time
import unittest
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ACCEPT = "application/json, text/event-stream"
VERSIONS = ("2025-11-25", "2025-06-18")
TOOLS = {
    "get_profile": "profile",
    "list_projects": "projects",
    "list_skills": "skills",
    "get_cv_links": "cv",
    "get_contact_links": "contact",
}


class MCPHTTPTests(unittest.TestCase):
    base: str
    snapshot: dict

    def request(self, body=None, method="POST", headers=None, raw=None):
        if raw is not None:
            payload = raw
        else:
            payload = json.dumps(body).encode("utf-8") if body is not None else None
        request = Request(
            self.base,
            data=payload,
            method=method,
            headers={"Accept": ACCEPT, "Content-Type": "application/json", **(headers or {})},
        )
        try:
            response = urlopen(request, timeout=8)
        except HTTPError as error:
            response = error
        with response:
            data = response.read()
            return response.code, dict(response.headers.items()), json.loads(data) if data else None

    def rpc(self, method, params=None, headers=None, expected_status=200, identity=1):
        message = {"jsonrpc": "2.0", "id": identity, "method": method}
        if params is not None:
            message["params"] = params
        status, response_headers, body = self.request(message, headers=headers)
        self.assertEqual(status, expected_status, body)
        self.assertEqual(response_headers.get("Content-Type", "").split(";")[0], "application/json")
        self.assertEqual(body["jsonrpc"], "2.0")
        self.assertEqual(body["id"], identity)
        return body

    def initialize(self, version):
        return self.rpc("initialize", {
            "protocolVersion": version,
            "capabilities": {},
            "clientInfo": {"name": "portfolio-test", "version": "1.0"},
        })["result"]

    def test_legacy_initialization_and_version_negotiation(self):
        for version in VERSIONS:
            result = self.initialize(version)
            self.assertEqual(result["protocolVersion"], version)
            self.assertEqual(result["serverInfo"], self.snapshot["serverInfo"])
            self.assertEqual(result["capabilities"], {"tools": {"listChanged": False}})
        self.assertEqual(self.initialize("2025-03-26")["protocolVersion"], VERSIONS[0])

    def test_initialized_notifications_and_ping(self):
        self.initialize(VERSIONS[0])
        headers = {"MCP-Protocol-Version": VERSIONS[0]}
        status, response_headers, data = self.request(
            {"jsonrpc": "2.0", "method": "notifications/initialized"}, headers=headers
        )
        self.assertEqual(status, 202)
        self.assertIsNone(data)
        self.assertNotIn("Mcp-Session-Id", response_headers)
        self.assertEqual(self.rpc("ping", headers=headers)["result"], {})
        status, _, body = self.request(
            {"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": 1}}, headers=headers
        )
        self.assertEqual((status, body), (202, None))

    def test_list_and_call_each_tool_against_generated_public_data(self):
        for version in VERSIONS:
            self.initialize(version)
            headers = {"MCP-Protocol-Version": version}
            listed = self.rpc("tools/list", headers=headers)["result"]["tools"]
            self.assertEqual(listed, self.snapshot["tools"])
            self.assertEqual({tool["name"] for tool in listed}, set(TOOLS))
            self.assertEqual(self.rpc("tools/list", headers=headers)["result"]["tools"], listed)
            for name, category in TOOLS.items():
                for language in ("es", "en"):
                    result = self.rpc("tools/call", {
                        "name": name, "arguments": {"language": language},
                    }, headers=headers)["result"]
                    self.assertFalse(result["isError"])
                    self.assertEqual(result["content"][0]["type"], "text")
                    self.assertEqual(json.loads(result["content"][0]["text"]), self.snapshot["data"][category][language])
                default = self.rpc("tools/call", {"name": name}, headers=headers)["result"]
                self.assertEqual(json.loads(default["content"][0]["text"]), self.snapshot["data"][category]["es"])

    def test_unknown_tool_method_params_and_cursor(self):
        cases = [
            ("tools/call", {"name": "read_file", "arguments": {"path": "../../private"}}, -32602, 400),
            ("tools/call", {"name": "get_profile", "arguments": {"language": "invalid"}}, -32602, 400),
            ("tools/call", {"name": "get_profile", "arguments": {"path": "../../private"}}, -32602, 400),
            ("tools/call", {"name": "get_profile", "arguments": []}, -32602, 400),
            ("tools/list", {"cursor": "unknown"}, -32602, 400),
            ("resources/list", {}, -32601, 200),
        ]
        for method, params, code, status in cases:
            result = self.rpc(method, params, expected_status=status)
            self.assertEqual(result["error"]["code"], code)

    def test_host_origin_and_no_cross_origin_wildcard(self):
        body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
        for headers in ({"Host": "evil.example"}, {"Origin": "https://evil.example"}, {"Origin": "null"}):
            status, response_headers, _ = self.request(body, headers=headers)
            self.assertEqual(status, 403)
            self.assertNotIn("Access-Control-Allow-Origin", response_headers)
        status, response_headers, _ = self.request(body, headers={"Origin": "https://www.maurotrejoportafolio.com"})
        self.assertEqual(status, 200)
        self.assertNotEqual(response_headers.get("Access-Control-Allow-Origin"), "*")

    def test_content_negotiation_and_methods(self):
        body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
        for method in ("GET", "DELETE", "OPTIONS", "PUT"):
            status, headers, _ = self.request(method=method)
            self.assertEqual(status, 405)
            self.assertEqual(headers["Allow"], "POST")
        self.assertEqual(self.request(body, headers={"Content-Type": "text/plain"})[0], 415)
        for accept in ("text/html", "application/json", "application/json;q=0, text/event-stream", "application/json, text/event-stream;q=0.0000"):
            self.assertEqual(self.request(body, headers={"Accept": accept})[0], 406)
        self.assertEqual(self.request(body, headers={"Accept": "application/json;q=1, text/event-stream;q=.8"})[0], 406)
        self.assertEqual(self.request(body, headers={"Accept": "application/json;q=1, text/event-stream;q=0.8"})[0], 200)

    def test_jsonrpc_bounds(self):
        status, _, body = self.request(raw=b"{" + b"x" * 32768)
        self.assertEqual(status, 413)
        self.assertEqual(body["error"]["code"], -32600)
        for raw in (b"not-json", b'{"jsonrpc":', (b"[" * 25) + (b"]" * 25)):
            status, _, body = self.request(raw=raw)
            self.assertEqual(status, 400)
            self.assertEqual(body["error"]["code"], -32700)
        for msg in (
            {"jsonrpc": "2.0", "id": None, "method": "ping"},
            {"jsonrpc": "2.0", "id": [], "method": "ping"},
            {"jsonrpc": "2.0", "id": "x" * 129, "method": "ping"},
            [{"jsonrpc": "2.0", "id": 1, "method": "ping"}],
        ):
            self.assertEqual(self.request(msg)[0], 400)

    def test_unsupported_modern_protocol(self):
        result = self.rpc("tools/list", headers={"MCP-Protocol-Version": "2026-07-28"}, expected_status=400)
        self.assertEqual(result["error"]["code"], -32022)
        self.assertEqual(result["error"]["data"]["supported"], list(VERSIONS))
        self.assertEqual(result["error"]["data"]["requested"], "2026-07-28")
        result = self.rpc("server/discover", {"_meta": {"io.modelcontextprotocol/protocolVersion": "2026-07-28"}},
                          expected_status=400)
        self.assertEqual(result["error"]["code"], -32022)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-dir", type=Path, default=Path(__file__).resolve().parents[1] / "build")
    parser.add_argument("--php", default=os.getenv("PHP_BINARY") or shutil.which("php") or
                        (r"C:\xampp\php\php.exe" if os.name == "nt" else "php"))
    args = parser.parse_args()
    root = args.build_dir.resolve(strict=True)
    MCPHTTPTests.snapshot = json.loads((root / "data" / "mcp-public.json").read_text(encoding="utf-8"))
    if not (root / "mcp.php").is_file():
        parser.error("Run the production build before testing")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    MCPHTTPTests.base = f"http://127.0.0.1:{port}/mcp.php"
    kwargs = {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}
    with subprocess.Popen([args.php, "-S", f"127.0.0.1:{port}", "-t", str(root)],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **kwargs) as server:
        try:
            for _ in range(60):
                if server.poll() is not None:
                    raise RuntimeError("PHP loopback test server stopped")
                try:
                    urlopen(MCPHTTPTests.base, timeout=0.3).close()
                    break
                except HTTPError as error:
                    error.close()
                    if error.code == 405:
                        break
                except (URLError, TimeoutError):
                    time.sleep(0.1)
            else:
                raise RuntimeError("PHP server unavailable")
            suite = unittest.defaultTestLoader.loadTestsFromTestCase(MCPHTTPTests)
            result = unittest.TextTestRunner(verbosity=2).run(suite)
        finally:
            server.terminate()
            server.wait(timeout=10)
    if not result.wasSuccessful():
        raise SystemExit(1)


if __name__ == "__main__":
    main()
