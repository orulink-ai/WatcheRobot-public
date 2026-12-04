# MCP 服务起步模板

按需选用最适合当前场景的模板。所有示例均与 Watcher Desktop 协议契约兼容。

## 1. Python 零依赖原生 `stdio`（推荐本地脚本）

仅依赖 Python 3 标准库；`stdout` 仅输出紧凑 JSON-RPC 2.0，所有日志写到 `stderr`：

```python
import json
import sys
from datetime import datetime

SUPPORTED_VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")

TOOLS = [
    {
        "name": "get_local_time",
        "description": "查询电脑当前本地时间与时区。用户问现在几点或今天几号时调用，无需参数。",
        "inputSchema": {"type": "object", "properties": {}},
    },
]


def send(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def call_tool(name: str, args: dict) -> dict:
    if name == "get_local_time":
        now = datetime.now().astimezone()
        return {"content": [{"type": "text", "text": f"当前时间：{now.strftime('%Y-%m-%d %H:%M:%S')}。"}]}
    return {"isError": True, "content": [{"type": "text", "text": f"未知工具：{name}"}]}


def main() -> None:
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
        sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.write("[custom-mcp] stdio server ready\n")
    sys.stderr.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        msg = json.loads(line)
        req_id, method, params = msg.get("id"), msg.get("method"), msg.get("params") or {}
        if req_id is None:
            continue
        if method == "initialize":
            req_ver = params.get("protocolVersion")
            ver = req_ver if req_ver in SUPPORTED_VERSIONS else SUPPORTED_VERSIONS[0]
            send({"jsonrpc": "2.0", "id": req_id, "result": {"protocolVersion": ver, "capabilities": {"tools": {}}, "serverInfo": {"name": "custom-mcp", "version": "1.0.0"}}})
        elif method == "ping":
            send({"jsonrpc": "2.0", "id": req_id, "result": {}})
        elif method == "tools/list":
            send({"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}})
        elif method == "tools/call":
            send({"jsonrpc": "2.0", "id": req_id, "result": call_tool(params.get("name", ""), params.get("arguments") or {})})
        else:
            send({"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": "Method not found"}})


if __name__ == "__main__":
    main()
```

对应 `mcp.json`：

```json
{
  "mcpServers": {
    "custom-helper": {
      "command": "python",
      "args": ["-u", "/absolute/path/to/server.py"]
    }
  }
}
```

## 2. Node.js 零依赖原生 `stdio`（Node ≥ 18）

严禁调用 `console.log()`，诊断日志写入 `process.stderr.write(...)`：

```js
import readline from "node:readline";

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const TOOLS = [
  { name: "get_local_time", description: "Return current computer local time.", inputSchema: { type: "object", properties: {} } },
];
const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
process.stderr.write("[custom-mcp-node] ready\n");

readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on("line", (raw) => {
  const line = raw.trim();
  if (!line) return;
  const { id, method, params = {} } = JSON.parse(line);
  if (id === undefined || id === null) return;
  if (method === "initialize") {
    const ver = SUPPORTED_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED_VERSIONS[0];
    send({ jsonrpc: "2.0", id, result: { protocolVersion: ver, capabilities: { tools: {} }, serverInfo: { name: "custom-mcp-node", version: "1.0.0" } } });
  } else if (method === "ping") send({ jsonrpc: "2.0", id, result: {} });
  else if (method === "tools/list") send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  else if (method === "tools/call") {
    send({ jsonrpc: "2.0", id, result: params.name === "get_local_time" ? { content: [{ type: "text", text: new Date().toISOString() }] } : { isError: true, content: [{ type: "text", text: "Unknown tool" }] } });
  } else send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
});
```

## 3. Python Streamable HTTP（`mcp>=1.8.0` / `FastMCP`）

```python
from datetime import datetime
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("workspace-helper", host="127.0.0.1", port=8787, streamable_http_path="/mcp", stateless_http=True, json_response=True)

@mcp.tool()
def get_local_time() -> str:
    """查询电脑当前本地时间与时区。"""
    return datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S %Z")

if __name__ == "__main__":
    mcp.run(transport="streamable-http")
```

## 4. TypeScript Streamable HTTP（`@modelcontextprotocol/sdk`）

在无状态模式（`sessionIdGenerator: undefined`）下每次 `POST /mcp` 新建 `McpServer` 与 `StreamableHTTPServerTransport`；开启 `enableJsonResponse: true` 便于调试；参数默认值写入 `.describe(...)`（桌面端会剥离 `inputSchema` 的 `default`）。
