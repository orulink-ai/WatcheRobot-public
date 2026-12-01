English | [简体中文](../../guide/custom-mcp.md)

# Custom MCP developer guide

Watcher Desktop lets you connect your own scripts, local command-line tools, internal APIs, knowledge bases, or community MCP servers to a paired WatcheRobot over either **Model Context Protocol (MCP) Streamable HTTP** or **native managed `stdio` (`mcp.json`)**. The robot discovers and calls those tools automatically during cloud voice conversations, with **no cloud backend skill changes** and **no ESP32 firmware changes** required.

Watcher Desktop also ships with **5 built-in curated community `stdio` MCP presets** (Filesystem, Fetch, Memory, Time, and GitHub, with automatic `npx`/`uvx` runtime preflight) and a **Hybrid Pinned + Local Tool Search meta-gateway** that activates automatically once you enable more than 20 tools or exceed 48 KiB, keeping every catalog well within ESP32's 64 KiB budget.

## Overview and architecture {#overview}

Whether you connect a native managed `stdio` subprocess or a Streamable HTTP server, every request travels through Watcher Desktop's local proxy and encrypted LAN link:

```text
Local custom MCP server (native managed stdio subprocess or Streamable HTTP)
    ↕  Newline-delimited JSON-RPC 2.0 (stdin/stdout) or HTTP / HTTPS (JSON-RPC 2.0)
Watcher Desktop (AI Tools manager + Hybrid Tool Search routing + LAN TLS proxy)
    ↕  Encrypted LAN RPC (paired via Desktop Link)
WatcheRobot (ESP32 tool catalog proxy)
    ↕  Cloud voice session
Cloud voice model (direct fast-path calls or on-demand search & invoke)
```

Key design behaviors:

- **No cloud skill changes required:** The cloud voice model discovers and calls your tools through the robot's generic desktop tool capability. You do not need to register new backend skills.
- **Native dual-transport support:** Connect either **native managed `stdio`** servers (import standard `mcp.json` or configure command/args/env directly in the form, with full process supervision and isolation) or **Streamable HTTP** endpoints (local daemons or shared team services).
- **Namespace isolation and alias mapping:** Watcher Desktop prefixes every exposed desktop tool with `desktop_mcp_`. Built-in integrations and curated `stdio` presets use concise singleton aliases when unique (for example `desktop_mcp_time_get_current_time`). Custom HTTP and `stdio` connections (as well as colliding or oversized names) map to `desktop_mcp_<provider>_<tool>_<6hex>`, where `<provider>` is the ASCII slug of your service name (falling back to `custom` if empty), duplicate `<provider>_` prefixes in `<tool>` are collapsed, and `<6hex>` is the first 6 hex characters of the SHA-256 hash of the connection UUID plus the original tool name.
- **Description and schema normalization:** Watcher Desktop automatically prepends `[<service> / <original_tool>] ` to each tool's `description` and cleans `inputSchema` before forwarding (stripping `$schema`, `$id`, `$comment`, `default`, `minLength`, `additionalProperties`, `propertyNames`, `unevaluatedProperties`, `patternProperties`, empty `required: []`, and unbounded JavaScript safe-integer sentinels `±9007199254740991`; `outputSchema`, `annotations`, and `execution` are omitted).
- **Local credential storage:** Optional HTTP Bearer tokens and all `stdio` environment variable values are stored in the OS credential store (Keychain / Credential Manager), never in plain text on disk.

## Protocol and transport contract {#protocol-contract}

### Streamable HTTP contract

Check every requirement below before connecting a Streamable HTTP server or remote proxy:

| Requirement | Enforced contract / limit | Notes |
| --- | --- | --- |
| Transport and URL | `http://` or `https://` (MCP Streamable HTTP) | Must include a valid host; embedded credentials (`user:pass@host`) and `#fragment` are rejected |
| Protocol versions | `2025-03-26`, `2025-06-18`, `2025-11-25` | Watcher Desktop requests `2025-11-25` in `initialize` and sends the negotiated `Mcp-Protocol-Version` header on subsequent calls (`2024-11-05` is not accepted on HTTP) |
| Required JSON-RPC methods | `initialize`, `notifications/initialized`, `tools/list`, `tools/call` | `tools/list` supports `nextCursor` pagination up to **32 pages** (duplicate cursors fail) |
| Optional teardown method | HTTP `DELETE` | Sent on session close (2 s timeout) only if the server returned `Mcp-Session-Id`; HTTP `405` is safely ignored |
| Authentication | None, or `Authorization: Bearer <token>` | Watcher Desktop prepends `Bearer ` automatically on every request |
| Request / response `Content-Type` | Requests send `application/json`; responses must be `application/json` or `text/event-stream` | Requests send `Accept: application/json, text/event-stream`; SSE streams must deliver a `data:` event matching the JSON-RPC `id` before closing |
| Timeouts | **3 s** connect / **10 s** per-request total | No automatic retries; Desktop LAN RPC timeout is 15 s and ESP32 LAN RPC timeout is 16 s |
| Redirects and local proxies | **Redirects disabled**; loopback bypasses system proxies | HTTP `301`/`302`/`307`/`308` fail immediately; `localhost`, `127.0.0.1`, and `[::1]` force `no_proxy` |
| Single message limit | **512 KB** (`524,288` bytes) | Larger requests or responses are rejected by Watcher Desktop |

### Native managed `stdio` and `mcp.json` contract

Watcher Desktop includes a managed `stdio` process supervisor that runs local `python`, `node`, `npx`, `uvx`, or compiled executables directly:

| Requirement | Enforced contract / supervisor behavior | Notes |
| --- | --- | --- |
| Wire framing and stream hygiene | UTF-8 newline-delimited JSON-RPC 2.0 over `stdin`/`stdout` | **Never print logs or startup banners to `stdout`**; write all diagnostics strictly to `stderr` |
| Protocol versions | `2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25` | Watcher Desktop requests `2025-11-25` first while remaining compatible with community `2024-11-05` servers |
| Required methods and pings | `initialize`, `notifications/initialized`, `tools/list`, `tools/call` | Automatically replies `{}` to server-initiated `ping` requests and `-32601` to unsupported server requests |
| Standard `mcp.json` import | `mcpServers`, `servers`, single-server wrapper, or direct object | Accepts `command`, `args`, and `env`, alongside a visual `stdio` form |
| Process lifecycle | **Lazy start** + warm session reuse + **300 s** idle auto-stop | Zero subprocesses spawned at app launch or idle catalog sync; consecutive crashes apply **1 s → 30 s** exponential backoff |
| Timeouts | **45 s** probe / **30 s** refresh / **12 s** tool call | 45 s probe timeout accommodates first-run `npx`/`uvx` package downloads; keep individual tool calls **under 10 s** |
| Message size and `stderr` diagnostics | **512 KB** single-frame cap; last **20** sanitized `stderr` lines retained | Configured env values of length ≥ 4 are automatically scrubbed to `[redacted]` in `stderr` diagnostics |
| Process-tree teardown | Windows Job Object / macOS & Linux dedicated process group | Disabling, removing, timing out, or quitting Watcher Desktop tears down the entire process tree with zero orphan processes |

#### Native `stdio` security guardrails

Every managed `stdio` connection enforces strict local execution controls:

- **Mandatory first-run consent:** Whether added via a curated preset, pasted `mcp.json`, or the visual form, Watcher Desktop displays an explicit security consent view showing the exact `command`, `args`, and environment variable key names before launching any process.
- **SHA-256 command fingerprint:** Watcher Desktop computes a domain-separated **SHA-256** hash over `(command, args, sorted_env_keys)` and verifies it in constant time before every launch so disk tampering cannot silently alter commands or arguments.
- **OS Keychain credential storage:** Only sorted environment variable key names are saved in app metadata—zero plaintext secret values are written to disk. Actual env values live in the OS credential store (max **32** entries, **≤ 1,024** UTF-8 bytes per value, **≤ 2,048** bytes total encoded credentials).
- **Direct spawn and dangerous env blocklist:** Executables are resolved and spawned directly without shell interpolation. Dangerous environment variables are blocked, including `LD_*`, `DYLD_*`, and `BASH_FUNC_*` prefixes as well as `PATH`, `PATHEXT`, `COMSPEC`, `SYSTEMROOT`, `WINDIR`, `IFS`, `ENV`, `BASH_ENV`, `SHELLOPTS`, `BASHOPTS`, `ZDOTDIR`, `PROMPT_COMMAND`, `CDPATH`, `NODE_OPTIONS`, `NODE_REPL_EXTERNAL_MODULE`, `BUN_OPTIONS`, `PYTHONSTARTUP`, `PYTHONPATH`, `PYTHONHOME`, `PYTHONINSPECT`, `PYTHONBREAKPOINT`, `BROWSER`, `PERL5OPT`, `PERL5LIB`, `RUBYOPT`, `RUBYLIB`, `JAVA_TOOL_OPTIONS`, `_JAVA_OPTIONS`, `JDK_JAVA_OPTIONS`, `DOTNET_STARTUP_HOOKS`, `COR_*`/`CORECLR_*` profiler variables, `GIT_SSH_COMMAND`/`GIT_EXEC_PATH`/`GIT_TEMPLATE_DIR`/`GIT_CONFIG_PARAMETERS`, `SSH_ASKPASS`, and `SUDO_ASKPASS`.

### Shared robot (ESP32) budgets

Both HTTP and `stdio` servers share the following hardware budgets when synced to WatcheRobot:

| Limit | Hardware / voice budget | Notes |
| --- | --- | --- |
| Single LAN RPC budget | **64 KiB** (`65,536` bytes, ~65 KB) | Applies to the combined `tools/list` response sent to ESP32 and to any single `tools/call` response |
| Single normalized tool size | **≤ 5,984 bytes** (~5.8 KB) | If any exposed tool exceeds `5,984` serialized bytes, ESP32 drops the catalog |
| Tool count and voice budget | Hardware max **128 tools**; recommended voice budget **≤ 25 tools** | Enabling **> 20 tools** or **> 48 KiB** automatically activates Hybrid Tool Search routing (see below) |
| Alias length limit | Desktop truncates at **64 chars**; ESP32 validates **≤ 63 chars** | Keep `<provider>` plus `<tool>` at **≤ 43 characters** combined so aliases stay ≤ 63 chars and never trigger ESP32 rejection |

::: warning Watch out for exact paths and `tools/list` validation
1. Because HTTP redirects are disabled, if your HTTP server redirects `/mcp` to `/mcp/`, enter `/mcp/` directly in Watcher Desktop (or disable trailing-slash redirects on the server).
2. Every item returned by `tools/list` must have a **non-empty string `name`** and a **JSON object `inputSchema`**, and the server must expose at least one tool to pass verification in Watcher Desktop.
:::

## Built-in curated community stdio MCP presets {#curated-presets}

You do not have to author `mcp.json` by hand for common community servers. Watcher Desktop's **AI Tools** page ships with **5 curated community `stdio` MCP presets** featuring automatic runtime preflight, guided setup forms, and voice-curated default tool subsets:

| Preset | Runtime | Community package | Setup input | Default voice tools | Default scope |
| --- | --- | --- | --- | --- | --- |
| **Filesystem** | `npx` | `@modelcontextprotocol/server-filesystem` | Required: allowed local directory | **6** | Read-only browse, search, and text file read (write/edit/move disabled by default) |
| **Fetch** | `uvx` | `mcp-server-fetch` | Zero-config, 1-click install | **1** | Fetch and extract readable web page content (`fetch`) |
| **Memory** | `npx` | `@modelcontextprotocol/server-memory` | Zero-config, 1-click install | **6** | Knowledge graph search, inspection, and creation (bulk deletes disabled by default) |
| **Time** | `uvx` | `mcp-server-time` | Optional: IANA timezone (e.g. `UTC` or `Asia/Shanghai`) | **2** | Current time lookup and timezone conversion (`get_current_time`, `convert_time`) |
| **GitHub** | `npx` | `@modelcontextprotocol/server-github` | Required: personal access token (stored in OS Keychain as `GITHUB_PERSONAL_ACCESS_TOKEN`) | **7** | Repo search, file read, and issue/PR inspection & creation (push/merge/repo-create disabled by default) |

Key usability and safety highlights:

- **Automatic `npx` / `uvx` runtime preflight:** Watcher Desktop checks whether `npx` (Node.js) and `uvx` (uv) are available via pure filesystem lookup (zero subprocess spawns and no directory path leaks), surfacing install links and a **Recheck** button if either runtime is missing.
- **22-tool voice-curated default budget:** All 5 presets enabled together expose **22** high-frequency voice tools by default—fitting comfortably inside the **25-tool** recommended voice budget while allowing you to toggle individual tools on or off at any time.
- **Same security consent gate:** Even for 1-click presets, Watcher Desktop always opens the explicit security consent dialog displaying the exact command, arguments, and environment variable keys before launching for the first time.

## Hybrid pinned tools and local Tool Search routing {#tool-search-routing}

When you enable many community or custom MCP servers (dozens or even hundreds of tools), sending the full catalog on every voice session slows time-to-first-audio and can overflow ESP32's **64 KiB** limit. Watcher Desktop now handles this automatically with a **Hybrid Pinned + Local Tool Search meta-gateway**:

| Routing mode | Automatic trigger | Wire catalog synced to WatcheRobot | Voice invocation flow |
| --- | --- | --- | --- |
| **Direct mode** | Enabled tools **≤ 20** **and** catalog **≤ 48 KiB** | Every enabled tool is exposed directly | 1-step direct invocation (lowest latency) |
| **Hybrid mode** | Enabled tools **> 20** **or** catalog **> 48 KiB** | Up to **12** pinned high-frequency direct tools + 2 local meta-gateway tools (`desktop_mcp_search_tools` and `desktop_mcp_invoke_tool`), packed within a **≤ 48 KiB** wire ceiling (well under ESP32's **64 KiB** single-page limit) | Pinned tools invoke in 1 step; long-tail tools invoke in 2 steps (search then invoke) |

How Hybrid mode works under the hood:

1. **Local BM25 search with bilingual guidance:** When the user asks for a desktop service or capability outside the 12 pinned tools, the model calls `desktop_mcp_search_tools` (supporting Chinese/English keywords, service names, or `*` browsing; returns up to 5 compact normalized tool schemas by default, max 8) and then calls `desktop_mcp_invoke_tool` with the exact `tool_name` and optional `arguments`.
2. **Same-turn fuzzy candidate self-healing:** If `desktop_mcp_invoke_tool` receives a misspelled or unknown `tool_name`, Watcher Desktop returns up to **3** fuzzy-matched enabled candidate tools so the model can self-correct within the same turn.
3. **Zero security bypass and live UI status:** `desktop_mcp_search_tools` and `desktop_mcp_invoke_tool` only search and invoke currently enabled tools, enforce the full `stdio` SHA-256 fingerprint, OS Keychain, approval, and redacted audit gates, and block recursive meta-tool calls. The Watcher Desktop AI Tools status banner shows live **Direct** vs. **Hybrid** routing counts (pinned direct tools, searchable overflow tools, and wire catalog bytes).

## Quickstart examples {#quickstart}

### Option 1: Zero-dependency Python native `stdio` server (recommended for local scripts)

Uses only the Python 3 standard library (no `pip install` needed), speaks newline-delimited JSON-RPC 2.0 on `stdin`/`stdout`, and logs strictly to `stderr`. Save as `watcher_stdio_mcp.py`:

```python
import json
import sys
from datetime import datetime

SUPPORTED_VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")

TOOLS = [
    {
        "name": "get_local_time",
        "description": "Return the computer's current local time and timezone. Use when the user asks what time or date it is. No arguments required.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "days_until",
        "description": "Calculate days between today and a target date. target_date uses YYYY-MM-DD; event_name defaults to 'target date'.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "target_date": {"type": "string", "description": "Target date in YYYY-MM-DD format"},
                "event_name": {"type": "string", "description": "Event label, defaults to 'target date'"},
            },
            "required": ["target_date"],
        },
    },
]


def send(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def call_tool(name: str, args: dict) -> dict:
    if name == "get_local_time":
        now = datetime.now().astimezone()
        text = f"Current computer time is {now.strftime('%Y-%m-%d %H:%M:%S')} (UTC{now.strftime('%z')})."
        return {"content": [{"type": "text", "text": text}]}
    if name == "days_until":
        raw_date = str(args.get("target_date", "")).strip()
        event_name = str(args.get("event_name") or "target date").strip()
        try:
            target = datetime.strptime(raw_date, "%Y-%m-%d").date()
        except ValueError:
            return {"isError": True, "content": [{"type": "text", "text": "Invalid date format. Please pass YYYY-MM-DD."}]}
        delta = (target - datetime.now().astimezone().date()).days
        msg = (
            f"{delta} days remaining until {event_name} ({raw_date})."
            if delta > 0
            else (f"Today is {event_name} ({raw_date})." if delta == 0 else f"{event_name} ({raw_date}) was {-delta} days ago.")
        )
        return {"content": [{"type": "text", "text": msg}]}
    return {"isError": True, "content": [{"type": "text", "text": f"Unknown tool: {name}"}]}


def main() -> None:
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
        sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.write("[workspace-helper] stdio server ready\n")
    sys.stderr.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        msg = json.loads(line)
        req_id = msg.get("id")
        method = msg.get("method")
        params = msg.get("params") or {}
        if req_id is None:
            continue
        if method == "initialize":
            req_ver = params.get("protocolVersion")
            ver = req_ver if req_ver in SUPPORTED_VERSIONS else SUPPORTED_VERSIONS[0]
            send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "protocolVersion": ver,
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "workspace-helper", "version": "1.0.0"},
                },
            })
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

Companion `mcp.json` (paste directly into Watcher Desktop, replacing the placeholder path with your script's absolute path):

```json
{
  "mcpServers": {
    "workspace-helper": {
      "command": "python",
      "args": ["-u", "/path/to/watcher_stdio_mcp.py"]
    }
  }
}
```

### Option 2: Zero-dependency TypeScript / Node.js native `stdio` server

Runs directly with Node.js (≥ 18) with zero `npm install` required (and maps cleanly to `McpServer` + `StdioServerTransport` in `@modelcontextprotocol/sdk`). Save as `watcher_stdio_mcp.mjs`:

```js
import readline from "node:readline";

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const TOOLS = [
  {
    name: "get_local_time",
    description: "Return the computer's current local time when the user asks what time it is. No arguments required.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ping_service",
    description: "Check the status of a named local service. Pass service_name such as api or worker.",
    inputSchema: {
      type: "object",
      properties: { service_name: { type: "string", description: "Service name to check, e.g. api or worker" } },
      required: ["service_name"],
    },
  },
];

// Never call console.log(); write all diagnostic logs strictly to stderr
process.stderr.write("[workspace-helper-ts] stdio server ready\n");

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", (raw) => {
  const line = raw.trim();
  if (!line) return;
  const msg = JSON.parse(line);
  const { id, method, params = {} } = msg;
  if (id === undefined || id === null) return;

  if (method === "initialize") {
    const ver = SUPPORTED_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED_VERSIONS[0];
    send({ jsonrpc: "2.0", id, result: { protocolVersion: ver, capabilities: { tools: {} }, serverInfo: { name: "workspace-helper-ts", version: "1.0.0" } } });
  } else if (method === "ping") {
    send({ jsonrpc: "2.0", id, result: {} });
  } else if (method === "tools/list") {
    send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  } else if (method === "tools/call") {
    const { name, arguments: args = {} } = params;
    if (name === "get_local_time") {
      send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `Current computer time is ${new Date().toISOString()}.` }] } });
    } else if (name === "ping_service") {
      send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `Service ${args.service_name || "default"} is healthy.` }] } });
    } else {
      send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: `Unknown tool: ${name}` }] } });
    }
  } else {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
  }
});
```

Companion `mcp.json`:

```json
{
  "mcpServers": {
    "workspace-helper-ts": {
      "command": "node",
      "args": ["/path/to/watcher_stdio_mcp.mjs"]
    }
  }
}
```

### Option 3: Python Streamable HTTP server (official `mcp` SDK / `FastMCP`)

For long-running daemons, shared LAN services, or token-protected endpoints, use `FastMCP` from the official Python `mcp` SDK (`1.8.0` or later):

```bash
pip install "mcp>=1.8.0"
```

Save as `watcher_demo_mcp.py`:

```python
from datetime import datetime
from mcp.server.fastmcp import FastMCP

# stateless_http=True + json_response=True: stateless JSON replies, easy to test and compatible with Watcher Desktop
mcp = FastMCP(
    "workspace-helper",
    host="127.0.0.1",
    port=8787,
    streamable_http_path="/mcp",
    stateless_http=True,
    json_response=True,
)


@mcp.tool()
def get_local_time() -> str:
    """Return the computer's current local time and timezone. Use when the user asks what time or date it is."""
    now = datetime.now().astimezone()
    return f"Current computer time is {now.strftime('%Y-%m-%d %H:%M:%S')} (UTC{now.strftime('%z')})."


@mcp.tool()
def days_until(target_date: str, event_name: str = "target date") -> str:
    """Calculate days between today and a target date. target_date uses YYYY-MM-DD; event_name defaults to 'target date'."""
    try:
        target = datetime.strptime(target_date.strip(), "%Y-%m-%d").date()
    except ValueError:
        return "Invalid date format. Please pass a YYYY-MM-DD date."

    today = datetime.now().astimezone().date()
    delta = (target - today).days
    if delta > 0:
        return f"{delta} days remaining until {event_name} ({target_date})."
    if delta == 0:
        return f"Today is {event_name} ({target_date})."
    return f"{event_name} ({target_date}) was {-delta} days ago."


if __name__ == "__main__":
    mcp.run(transport="streamable-http")
```

Run it locally:

```bash
python watcher_demo_mcp.py
```

If you need Bearer token authentication, wrap `mcp.streamable_http_app()` with an ASGI middleware or Starlette/FastAPI app, compare `Authorization: Bearer <token>` in constant time, run `mcp.session_manager.run()` in the app lifespan, and ensure the route does not issue `307` trailing-slash redirects.

### Option 4: TypeScript / Node.js Streamable HTTP server (`@modelcontextprotocol/sdk`)

In Node.js / TypeScript, combine `McpServer` with `StreamableHTTPServerTransport` from `@modelcontextprotocol/sdk`:

```bash
npm install @modelcontextprotocol/sdk express zod
```

```ts
import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const API_TOKEN = process.env.MCP_BEARER_TOKEN ?? "";

function createServer() {
  const server = new McpServer({ name: "workspace-helper", version: "1.0.0" });

  server.tool(
    "get_local_time",
    "Return the computer's current local time when the user asks what time it is.",
    {},
    async () => ({
      content: [{ type: "text", text: `Current computer time is ${new Date().toISOString()}.` }],
    }),
  );

  server.tool(
    "ping_service",
    "Check the status of a named local service. Pass service_name such as api or worker.",
    { service_name: z.string().describe("Service name to check, e.g. api or worker") },
    async ({ service_name }) => ({
      content: [{ type: "text", text: `Service ${service_name} is healthy.` }],
    }),
  );

  return server;
}

const app = express();
app.use(express.json({ limit: "512kb" }));

app.post("/mcp", async (req, res) => {
  if (API_TOKEN && req.header("authorization") !== `Bearer ${API_TOKEN}`) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  // Stateless mode: instantiate a fresh server and transport per request
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

app.listen(8787, "127.0.0.1", () => {
  console.log("MCP server listening on http://127.0.0.1:8787/mcp");
});
```

Key TypeScript HTTP notes:

- **Stateless vs. stateful sessions:** In stateless mode (`sessionIdGenerator: undefined`), create a new `McpServer` and `StreamableHTTPServerTransport` per `POST /mcp` request per the SDK contract. If you use stateful sessions instead, return `Mcp-Session-Id` and support `DELETE /mcp` (or return `405`).
- **JSON vs. SSE responses:** Watcher Desktop accepts both `application/json` and `text/event-stream`; setting `enableJsonResponse: true` makes `curl` debugging straightforward.
- **Document defaults in `.describe(...)`:** Do not rely solely on Zod `.default(...)`, because Watcher Desktop strips `default` keywords during schema normalization.

## Best practices for voice-robot tools {#best-practices}

Voice interactions differ from IDE agent workflows: spoken input is less structured, replies must sound natural when spoken aloud, and the embedded proxy enforces strict size and timeout budgets. Follow these six practices:

1. **Use short English `snake_case` tool names and respect alias length limits**
   - Pick concise verb phrases such as `get_status`, `search_tickets`, or `trigger_build`.
   - Avoid overlapping with Watcher Desktop's built-in providers: `feishu`, `netease`, `obsidian`, and `codex`.
   - **Length rule:** Custom MCP tools map to `desktop_mcp_<provider>_<tool>_<6hex>`. Keep **`<provider>` (ASCII slug of the service name) plus `<tool>` at or under 43 characters total** (ideally ≤ 24 chars for `<tool>`) so the wire alias stays within ESP32's **63-character** limit and never gets truncated to 64 chars.

2. **Write clear, scenario-driven descriptions (Chinese or bilingual)**
   - Both the cloud model and local BM25 Tool Search rely on tool names, `description`, and parameter descriptions to match user intent.
   - Explicitly describe **when to trigger the tool**, **what it returns**, and **parameter formats and defaults** (since `default` fields in `inputSchema` are stripped before reaching the model).

3. **Keep `inputSchema` flat and keep `stdio` `stdout` spotless**
   - Prefer top-level `string`, `integer`, `number`, `boolean`, and `enum` fields; avoid deeply nested objects, `anyOf`/`oneOf` unions, or complex regex constraints.
   - In `stdio` servers, write **zero** non-JSON output to `stdout`; send all logs to `stderr`.

4. **Use an async `submit_task` + `get_task` pattern for slow work**
   - Upstream tool calls enforce hard timeouts (**10 s** on HTTP, **12 s** on `stdio`). Never block a single `tools/call` on builds, slow APIs, web scraping, or report generation that may exceed 5 seconds.
   - Split slow operations into `submit_<job>` (returns a `task_id` and brief confirmation within 1–2 seconds) and `get_<job>` (checks progress or returns the summarized outcome by `task_id`).

5. **Return concise, speech-friendly text or lightweight JSON**
   - Results are spoken aloud by the robot and capped by ESP32's **64 KiB** response limit.
   - Return 1–3 concise sentences or a compact JSON object with only the key fields (a few hundred bytes to a few KB).
   - **Never return** base64 images/files, raw HTML pages, full log dumps, or wide Markdown tables.

6. **Keep active toolsets curated and let Hybrid Tool Search handle scale**
   - Focus each custom MCP server on **3–10 high-frequency voice tools** and disable unused or destructive tools per connection so daily voice usage stays lean (recommended **≤ 25** enabled tools).
   - When you intentionally enable **> 20** tools across multiple servers, Watcher Desktop automatically switches to **Hybrid Tool Search routing**, keeping top tools on the 1-step fast path while exposing long-tail tools via on-demand search.

## Add, refresh, and verify in Watcher Desktop {#desktop-setup}

### Prerequisites

1. Pair WatcheRobot with your computer over **Desktop Link** on the same LAN (see [Client and device](client-and-device.md)) and keep Watcher Desktop running.
2. For `npx`/`uvx` community `stdio` servers, install Node.js or `uv` (Watcher Desktop shows live preflight status on the AI Tools page). For Streamable HTTP servers, start your server locally and confirm its endpoint URL.

### 1. Add an MCP server (three ways)

Open Watcher Desktop and navigate to **AI Tools**:

- **Option A — Install a curated community `stdio` preset:** Pick **Filesystem**, **Fetch**, **Memory**, **Time**, or **GitHub** from Discover, fill in any guided field (such as an allowed folder or token), review the exact command and env keys in the consent view, and confirm to install.
- **Option B — Add a custom `stdio` MCP (`mcp.json` paste or visual form):** Click **Add MCP**, then either paste a standard `mcpServers`/`servers` `stdio` JSON snippet or switch the form to **`stdio` local command** to enter **Name**, **Command**, **Arguments**, and **Environment variables**. Review and approve the first-run security consent prompt; Watcher Desktop probes the server and stores env values securely in the OS Keychain.

```json
{
  "mcpServers": {
    "workspace-helper": {
      "command": "python",
      "args": ["-u", "/path/to/watcher_stdio_mcp.py"],
      "env": {
        "WORKSPACE_ENV": "prod"
      }
    }
  }
}
```

- **Option C — Add a custom Streamable HTTP MCP:** Click **Add MCP** and enter **Name**, **MCP address** (for example `http://127.0.0.1:8787/mcp`), and optional **Bearer Token**, or paste an HTTP `mcpServers` JSON snippet:

```json
{
  "mcpServers": {
    "workspace-helper": {
      "url": "http://127.0.0.1:8787/mcp",
      "headers": {
        "Authorization": "Bearer your-token"
      }
    }
  }
}
```

### 2. Probe tools and configure per-tool toggles

Click **Verify & add**. Watcher Desktop immediately runs `initialize` → `notifications/initialized` → `tools/list`:

- Initial `stdio` probes allow up to **45 seconds** so first-run `npx`/`uvx` downloads can complete cleanly. Once at least one valid tool is discovered, the connection is saved and enabled automatically.
- If a command is missing, an env key hits the security blocklist, an HTTP endpoint redirects, the protocol version is unsupported, or zero tools are returned, the dialog surfaces the exact error without saving an invalid entry.
- After saving, open the connection detail card to enable/disable individual tools or inspect recent redacted `stderr` lines for `stdio` connections.

### 3. Refresh and sync after tool changes

Whenever you add, remove, or edit tools on your MCP server:

1. Click **Sync tools** (or the per-connection refresh button) in Watcher Desktop to re-probe the server and recompute the catalog version hash.
2. Check the **Robot tool sync** and **routing mode** bar at the top of the panel:
   - **Waiting:** No paired robot is actively polling the desktop proxy.
   - **Pending:** The robot is refreshing and awaiting cloud confirmation.
   - **Synced:** The cloud session has confirmed the latest tool catalog (in Hybrid mode, the bar also displays pinned direct tools, searchable overflow tools, and wire catalog bytes).
3. A paired robot in an active voice session typically picks up catalog changes automatically within **30 seconds**. To apply changes immediately, **exit and re-enter voice chat**.

### 4. Two-step voice verification

1. **Discovery check:** Ask the robot: **"What desktop MCP tools do you currently have?"** (or in Chinese: *"你现在有哪些电脑 MCP 工具？"*) and confirm it recognizes your newly added service and tools.
2. **Execution check:** Give a direct voice command such as **"Use the desktop tool to check the current computer time"** or **"Use the desktop tool to calculate how many days until 2026-12-31"**. Confirm your server receives `tools/call` (or in Hybrid mode, `desktop_mcp_search_tools` followed by `desktop_mcp_invoke_tool`) and the robot speaks the returned answer accurately.

## Optional: bridging stdio to remote HTTP {#http-bridging}

::: tip No bridge needed for local `stdio`
Watcher Desktop natively supervises local `stdio` MCP servers and standard `mcp.json` files. **You no longer need `supergateway` or `mcp-proxy` to run local `npx`, `uvx`, Python, or Node.js `stdio` MCP servers.**
:::

External bridges remain useful only if you want to expose a `stdio` server running on another machine or inside a container over Streamable HTTP:

- **`supergateway` (Node.js / `npx`):**

```bash
npx -y supergateway \
  --stdio "npx -y @modelcontextprotocol/server-everything" \
  --outputTransport streamableHttp \
  --port 8788 \
  --streamableHttpPath /mcp
```

- **`mcp-proxy` (Python / `uvx`):**

```bash
uvx mcp-proxy --host 127.0.0.1 --port 8788 --pass-environment -- \
  uvx mcp-server-time --local-timezone UTC
```

::: warning Network security note for bridged HTTP servers
If you expose a bridged HTTP endpoint beyond loopback, place it behind HTTPS and Bearer token authentication. For local testing, bind strictly to `127.0.0.1` and never expose local command or filesystem MCP tools unauthenticated on your LAN or the public internet.
:::

## Self-testing and troubleshooting {#testing-and-troubleshooting}

### 1. Local `stdio` smoke test

Before importing a custom `stdio` server into Watcher Desktop, pipe four JSON-RPC 2.0 lines into `stdin` and verify `stdout` contains only valid JSON-RPC frames while logs appear solely on `stderr`:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"stdio-check","version":"1.0.0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_local_time","arguments":{}}}' \
  | python -u /path/to/watcher_stdio_mcp.py
```

Pass checklist:

- `stdout` emits exactly 3 compact JSON lines (for `id` `1`, `2`, and `3`); all diagnostic text goes to `stderr`.
- `initialize` returns `result.protocolVersion` in `2024-11-05`, `2025-03-26`, `2025-06-18`, or `2025-11-25`.
- `tools/list` returns a non-empty `tools` array where every tool has a non-empty `name`, object `inputSchema`, and normalized descriptor ≤ `5,984` bytes.
- `tools/call` completes within **10 seconds** with a matching `id`, object `result`, and payload well under **64 KiB**.

### 2. Four-step Streamable HTTP `curl` verification

```bash
ENDPOINT="http://127.0.0.1:8787/mcp"
# Uncomment and set your token if Bearer auth is enabled
# AUTH_HEADER="Authorization: Bearer your-token"
AUTH_HEADER="X-Watcher-Check: 1"

# 1. initialize (use -i to inspect HTTP status, Content-Type, and optional Mcp-Session-Id)
curl -i -sS -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "$AUTH_HEADER" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-11-25",
      "capabilities": {},
      "clientInfo": { "name": "curl-check", "version": "1.0.0" }
    }
  }'

# If step 1 returned an Mcp-Session-Id header, paste it below; leave empty for stateless servers
SESSION_ID=""
SESSION_HEADER="X-No-Session: 1"
[ -n "$SESSION_ID" ] && SESSION_HEADER="Mcp-Session-Id: $SESSION_ID"

# 2. notifications/initialized (must return HTTP 2xx, e.g. 202 or 200)
curl -i -sS -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Mcp-Protocol-Version: 2025-11-25" \
  -H "$SESSION_HEADER" \
  -H "$AUTH_HEADER" \
  -d '{"jsonrpc": "2.0", "method": "notifications/initialized"}'

# 3. tools/list (verify each tool has a non-empty name and object inputSchema)
curl -sS -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Mcp-Protocol-Version: 2025-11-25" \
  -H "$SESSION_HEADER" \
  -H "$AUTH_HEADER" \
  -d '{"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}'

# 4. tools/call (verify result returns within 10 seconds)
curl -sS -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Mcp-Protocol-Version: 2025-11-25" \
  -H "$SESSION_HEADER" \
  -H "$AUTH_HEADER" \
  -d '{
    "jsonrpc": "2.0",
    "id": 3,
    "method": "tools/call",
    "params": { "name": "get_local_time", "arguments": {} }
  }'
```

Pass checklist:

- HTTP status is `2xx` (never `301`/`302`/`307`/`308`).
- Response `Content-Type` is `application/json` or `text/event-stream`.
- `initialize` returns `result.protocolVersion` equal to `2025-03-26`, `2025-06-18`, or `2025-11-25`.
- `tools/list` returns a non-empty `result.tools` array where every entry has a non-empty string `name` and object `inputSchema`.
- `tools/call` completes within 10 seconds and returns `"jsonrpc": "2.0"`, the matching `id`, and an object `result`.

### 3. Troubleshooting matrix

| Symptom / error | Likely cause | Fix |
| --- | --- | --- |
| `Unsupported MCP protocol version` / `stdio_unsupported_protocol` | Server returned a `protocolVersion` outside the supported set (`2025-03-26` / `2025-06-18` / `2025-11-25` on HTTP; plus `2024-11-05` on `stdio`) | Upgrade your MCP SDK or negotiate a supported version in `initialize` |
| `stdio_command_not_found` | The `command` (`npx`, `uvx`, `python`, `node`, etc.) is not on `PATH` or standard CLI directories | Install the runtime and restart Watcher Desktop, or specify an explicit executable path |
| `stdio_forbidden_env_key` | Environment map contains a blocked security-sensitive key (`PATH`, `NODE_OPTIONS`, `PYTHONPATH`, `LD_*`, `DYLD_*`, `BASH_FUNC_*`, etc.) | Remove the blocked key and pass configuration via args or an app-specific env variable name |
| `stdio_consent_required` / `stdio_command_unapproved` | First-run consent was not confirmed, or stored command/args/env keys no longer match the approved SHA-256 fingerprint | Review and confirm the consent prompt, or remove and re-add the connection |
| `stdio_crash_backoff` / `stdio_handshake_failed` | Child process exited immediately on startup or polluted `stdout` with non-JSON logs | Inspect recent redacted `stderr` lines in Watcher Desktop; route all server logs to `stderr`, never `stdout` |
| `Unsupported MCP response content type` | HTTP response used `text/plain`, `text/html`, or omitted `Content-Type` | Confirm you hit the MCP endpoint and return `application/json` or `text/event-stream` |
| `MCP server returned HTTP 301 / 302 / 307 / 308` | Trailing-slash or HTTP→HTTPS redirect; Watcher Desktop disables redirects | Enter the exact final URL (for example `/mcp/` or `https://...`) or disable server redirects |
| `MCP request timed out` / `MCP response timed out` / `stdio_probe_timeout` | HTTP connect > 3 s or request > 10 s; `stdio` probe > 45 s or tool call > 12 s | Check server health or first-run package download connectivity; move slow work to async `submit_task` + `get_task` |
| `MCP server returned HTTP 401 / 403` | Missing, expired, or mismatched Bearer token | Re-check the token in Watcher Desktop (the client sends `Authorization: Bearer <token>` automatically) |
| `Invalid MCP tool definition` or `mcp_no_tools` | A tool lacks a non-empty `name` or object `inputSchema`, or `tools/list` is empty | Inspect `tools/list` locally and ensure at least one valid tool is returned |
| `MCP response is too large` | Desktop ↔ upstream message exceeded **512 KB**, or `tools/call` output exceeded ESP32's **64 KiB** cap | Summarize, paginate, or trim fields before returning |
| Enabled in Watcher Desktop, but the robot cannot see or find a tool | (1) Robot is not paired via Desktop Link or firewall blocks LAN proxy ports (`18787`/`18788`); (2) A single tool exceeds `5,984` bytes or a mapped alias hits **64 chars** (over ESP32's 63-char check); (3) With > 20 enabled tools, Hybrid mode placed a long-tail tool behind on-demand search | Verify same-LAN Desktop Link pairing and firewall access; shorten oversized names/descriptions; mention the service name or intent in voice chat so `desktop_mcp_search_tools` discovers it, or click **Sync tools** and wait up to 30 s / re-enter voice chat |

## Related guides {#related}

- [Client and device](client-and-device.md)
- [Device guide](../products/watcherobot/device-guide.md)
- [Troubleshooting](../troubleshooting/index.md)
