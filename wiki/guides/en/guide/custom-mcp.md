English | [简体中文](../../guide/custom-mcp.md)

# Custom MCP developer guide

Watcher Desktop lets you connect local scripts, command-line tools, internal APIs, or community **Model Context Protocol (MCP)** servers to a paired WatcheRobot so the robot's AI runtime can discover and invoke them on demand—with **no cloud skill changes** and **no ESP32 firmware changes**.

Watcher Desktop supports **5 zero-config community `stdio` presets**, standard **`mcp.json`** imports, and **Streamable HTTP** endpoints, and automatically switches to **Hybrid Tool Search routing** when you enable large tool sets.

## 3-step quick start in Watcher Desktop {#desktop-setup}

### Prerequisites

1. Pair WatcheRobot with your computer over **Desktop Link** on the same LAN (see [Getting started](getting-started.md)) and keep Watcher Desktop running.
2. If you plan to use `npx` or `uvx` community `stdio` presets, install Node.js or `uv` (Watcher Desktop displays live preflight status on the **AI Tools** page). If you are connecting a custom HTTP server, start it locally first.

### Step 1: Add an MCP server (three ways)

Open Watcher Desktop and go to **AI Tools**:

- **Option A (Fastest, zero code) — Install a built-in community preset:** Pick **Filesystem**, **Fetch**, **Memory**, **Time**, or **GitHub** from Discover (see [Curated presets](#curated-presets)), fill in any guided field (such as an allowed folder or token), and approve the security consent view.
- **Option B — Import a local `stdio` tool (`mcp.json` or visual form):** Click **Add MCP**, paste a standard `mcpServers`/`servers` JSON snippet (or fill the **`stdio` local command** form), and approve the first-run consent prompt. Environment variables are stored in the OS credential store.
- **Option C — Connect a Streamable HTTP endpoint:** Click **Add MCP**, enter a name, **MCP address** (for example `http://127.0.0.1:8787/mcp`), and optional **Bearer Token**, or paste an HTTP `mcpServers` JSON snippet.

::: details Show sample stdio and HTTP mcp.json snippets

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

:::

### Step 2: Verify tools and sync to the robot

1. Click **Verify & add**. Watcher Desktop probes the server and enables it automatically (initial `npx`/`uvx` probes allow up to **45 seconds** for first-run package downloads).
2. Open the connection card anytime to toggle individual tools on or off, or inspect recent redacted `stderr` logs for `stdio` connections.
3. After editing tools or descriptions, click **Sync tools** (or refresh the connection) and check that the top status banner reaches **Synced** (an online paired robot usually pulls updates within **30 seconds**, or you can **reconnect or restart the active robot session** to apply immediately).

### Step 3: Verify tool discovery & execution

1. **Discovery check:** Ask or prompt the robot (for example: **"What desktop MCP tools do you currently have?"** / *"你现在有哪些电脑 MCP 工具？"*) and confirm it recognizes your newly added service and tools.
2. **Execution check:** Trigger a tool call (for example: **"Use the desktop tool to check the current computer time"**) and confirm your local MCP server receives `tools/call` and returns the expected result.

::: tip Only connecting ready-made tools? Stop here
If you just want to connect built-in presets or an existing MCP server, you are ready to use your MCP tools after Step 3. **Only read the sections below if you are writing your own MCP server from scratch, tuning tool definitions, or checking protocol specs.**
:::

## Built-in curated community stdio MCP presets {#curated-presets}

You do not have to write `mcp.json` by hand for common community servers. Watcher Desktop's **AI Tools** page ships with **5 curated community `stdio` MCP presets** featuring automatic `npx`/`uvx` preflight checks and a curated default toolset:

| Preset | Runtime | Community package | Setup input | Default tools | Default scope |
| --- | --- | --- | --- | --- | --- |
| **Filesystem** | `npx` | `@modelcontextprotocol/server-filesystem` | Required: allowed local directory | **6** | Read-only browse, search, and text file read (write/edit/move disabled by default) |
| **Fetch** | `uvx` | `mcp-server-fetch` | Zero-config, 1-click install | **1** | Fetch and extract readable web page content (`fetch`) |
| **Memory** | `npx` | `@modelcontextprotocol/server-memory` | Zero-config, 1-click install | **6** | Knowledge graph search, inspection, and creation (bulk deletes disabled by default) |
| **Time** | `uvx` | `mcp-server-time` | Optional: IANA timezone (e.g. `UTC` or `Asia/Shanghai`) | **2** | Current time lookup and timezone conversion (`get_current_time`, `convert_time`) |
| **GitHub** | `npx` | `@modelcontextprotocol/server-github` | Required: personal access token (stored in OS Keychain as `GITHUB_PERSONAL_ACCESS_TOKEN`) | **7** | Repo search, file read, and issue/PR inspection & creation (push/merge/repo-create disabled by default) |

- **22-tool active budget:** Enabling all 5 presets together exposes **22** high-frequency tools by default—inside the **25-tool** recommended direct budget—and you can toggle individual tools anytime.
- **Automatic runtime preflight & security consent:** Watcher Desktop detects `npx` and `uvx` via pure filesystem lookup (with install links and **Recheck** if missing) and still shows the exact command, args, and env keys in the consent prompt before launching.

## Write your own MCP server (starter templates) {#quickstart}

Choose the transport that fits your workflow:

- **Native `stdio` (recommended for local scripts):** No ports or background daemons to manage; Watcher Desktop starts the process on demand and stops it when idle.
- **Streamable HTTP (for daemons or shared endpoints):** Recommended with official Python `FastMCP` or TypeScript `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`).

Expand any template below to copy and run:

::: details Option 1: Zero-dependency Python native stdio server (recommended for local scripts)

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

Companion `mcp.json` (replace the placeholder path with your script's absolute path):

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

:::

::: details Option 2: Zero-dependency TypeScript / Node.js native stdio server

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

:::

::: details Option 3: Python Streamable HTTP server (official mcp SDK / FastMCP)

For long-running daemons, shared LAN services, or token-protected endpoints, use `FastMCP` from the official Python `mcp` SDK (`1.8.0` or later):

```bash
pip install "mcp>=1.8.0"
```

Save as `watcher_demo_mcp.py` and run `python watcher_demo_mcp.py`:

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

For Bearer token auth, wrap `mcp.streamable_http_app()` with ASGI middleware or Starlette/FastAPI, compare `Authorization: Bearer <token>` in constant time, run `mcp.session_manager.run()` in the app lifespan, and avoid `307` trailing-slash redirects.

:::

::: details Option 4: TypeScript / Node.js Streamable HTTP server (@modelcontextprotocol/sdk)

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

Key notes: in stateless mode (`sessionIdGenerator: undefined`), create a fresh `McpServer` and `StreamableHTTPServerTransport` per `POST /mcp`; in stateful mode, return `Mcp-Session-Id` and support `DELETE /mcp` (or `405`). Setting `enableJsonResponse: true` makes `curl` checks simpler, and defaults should be documented in `.describe(...)` because `default` fields are stripped from `inputSchema`.

:::

## Tool design best practices {#best-practices}

Because WatcheRobot invokes desktop MCP tools through an embedded LAN proxy and cloud LLM, keep tool definitions lean, fast, and predictable:

1. **Keep English `snake_case` names short:** Use concise verb phrases (`get_status`, `search_tickets`), avoid built-in provider names (`feishu`, `netease`, `obsidian`, `codex`), and keep **`<provider>` + `<tool>` at ≤ 43 characters total** so `desktop_mcp_<provider>_<tool>_<6hex>` stays within ESP32's **63-character** check (Desktop truncates at **64 chars**).
2. **Write clear, scenario-driven descriptions:** Describe when to trigger the tool, what it returns, and parameter formats/defaults in `description` (since `default` is stripped from `inputSchema`).
3. **Keep `inputSchema` flat and `stdio` `stdout` spotless:** Prefer top-level `string`, `integer`, `number`, `boolean`, and `enum` fields; write all `stdio` logs strictly to `stderr`.
4. **Use async `submit_task` + `get_task` for slow jobs:** Because upstream timeouts are **10 s** (HTTP) / **12 s** (`stdio`), return a `task_id` immediately for any work over 5 seconds.
5. **Return concise text or lightweight JSON:** Keep results brief (1–3 sentences or compact JSON well under **64 KiB**); never return base64 blobs, full HTML pages, or huge tables.
6. **Focus on high-frequency tools:** Target **3–10** focused tools per custom server and disable unused or destructive tools so active totals stay **≤ 25**.

## How it works: architecture and tool naming {#overview}

Every `stdio` subprocess or Streamable HTTP request passes through Watcher Desktop's local proxy and encrypted LAN link:

```text
Local custom MCP server (native managed stdio subprocess or Streamable HTTP)
    ↕  Newline-delimited JSON-RPC 2.0 (stdin/stdout) or HTTP / HTTPS (JSON-RPC 2.0)
Watcher Desktop (AI Tools manager + Hybrid Tool Search routing + LAN TLS proxy)
    ↕  Encrypted LAN RPC (paired via Desktop Link)
WatcheRobot (ESP32 tool catalog proxy)
    ↕  Robot AI runtime
Cloud model (direct fast-path calls or on-demand search & invoke)
```

- **No cloud skill changes required:** The robot's AI runtime invokes your tools through the generic desktop tool capability.
- **Namespace isolation and alias mapping:** Tools are prefixed with `desktop_mcp_`. Curated presets use concise singleton names when unique (e.g. `desktop_mcp_time_get_current_time`); custom or colliding tools map to `desktop_mcp_<provider>_<tool>_<6hex>`, using the ASCII slug of the service name (`custom` fallback, collapsing duplicate `<provider>_` prefixes) and the first 6 hex chars of the **SHA-256** hash of connection UUID + original tool name.
- **Local credential storage:** HTTP Bearer tokens and `stdio` environment variable values live in the OS credential store (Keychain / Credential Manager), never in plain text on disk.

::: details Description and inputSchema normalization details
Watcher Desktop prepends `[<service> / <original_tool>] ` to each `description` and strips incompatible `inputSchema` fields before forwarding (`$schema`, `$id`, `$comment`, `default`, `minLength`, `additionalProperties`, `propertyNames`, `unevaluatedProperties`, `patternProperties`, empty `required: []`, and `±9007199254740991`), while omitting `outputSchema`, `annotations`, and `execution`.
:::

## Large tool sets and Hybrid Tool Search routing {#tool-search-routing}

When many servers or tools are enabled at once, Watcher Desktop automatically switches between direct exposure and a **Hybrid Pinned + Local Tool Search meta-gateway**:

| Routing mode | Automatic trigger | Wire catalog synced to WatcheRobot | Tool invocation flow |
| --- | --- | --- | --- |
| **Direct mode** | Enabled tools **≤ 20** **and** catalog **≤ 48 KiB** | Every enabled tool is exposed directly | 1-step direct invocation (lowest latency) |
| **Hybrid mode** | Enabled tools **> 20** **or** catalog **> 48 KiB** | Up to **12** pinned high-frequency direct tools + 2 local meta-gateway tools (`desktop_mcp_search_tools` and `desktop_mcp_invoke_tool`), packed within **≤ 48 KiB** (well under ESP32's **64 KiB** limit) | Pinned tools invoke in 1 step; long-tail tools invoke in 2 steps (search then invoke) |

- **Local BM25 search:** The model calls `desktop_mcp_search_tools` (supporting Chinese/English keywords, service names, or `*`, returning up to 5 compact schemas by default, max 8) and then `desktop_mcp_invoke_tool` with the exact `tool_name`.
- **Fuzzy self-healing & security gates:** Misspelled `tool_name` calls return up to **3** fuzzy-matched enabled candidates in the same turn; both meta-tools enforce `stdio` SHA-256 verification, OS Keychain credentials, and audit logging, and block recursive meta-calls.

## Technical reference: protocol and security specs {#protocol-contract}

Expand the sections below if you are implementing a custom gateway or diagnosing protocol validation errors:

::: details Streamable HTTP protocol contract

| Requirement | Enforced contract / limit | Notes |
| --- | --- | --- |
| Transport and URL | `http://` or `https://` (MCP Streamable HTTP) | Valid host required; embedded credentials (`user:pass@host`) and `#fragment` are rejected |
| Protocol versions | `2025-03-26`, `2025-06-18`, `2025-11-25` | Requests `2025-11-25` in `initialize` and sends `Mcp-Protocol-Version` (`2024-11-05` not accepted on HTTP) |
| Required JSON-RPC methods | `initialize`, `notifications/initialized`, `tools/list`, `tools/call` | `tools/list` supports `nextCursor` pagination up to **32 pages** |
| Optional teardown method | HTTP `DELETE` | Sent on session close (2 s timeout) if `Mcp-Session-Id` was returned; `405` ignored |
| Authentication | None, or `Authorization: Bearer <token>` | Watcher Desktop prepends `Bearer ` automatically |
| Request / response `Content-Type` | Requests send `application/json`; responses must be `application/json` or `text/event-stream` | Requests send `Accept: application/json, text/event-stream`; SSE must deliver a `data:` event matching `id` |
| Timeouts | **3 s** connect / **10 s** per-request total | No retries; Desktop LAN RPC timeout is 15 s and ESP32 LAN RPC timeout is 16 s |
| Redirects and local proxies | **Redirects disabled**; loopback bypasses system proxies | `301`/`302`/`307`/`308` fail immediately; `localhost`, `127.0.0.1`, `[::1]` force `no_proxy` |
| Single message limit | **512 KB** (`524,288` bytes) | Larger requests or responses are rejected |

:::

::: details Native managed stdio lifecycle and security guardrails

| Requirement | Enforced contract / supervisor behavior | Notes |
| --- | --- | --- |
| Wire framing and stream hygiene | UTF-8 newline-delimited JSON-RPC 2.0 over `stdin`/`stdout` | **Never print logs to `stdout`**; route all diagnostics to `stderr` |
| Protocol versions | `2024-11-05`, `2025-03-26`, `2025-06-18`, `2025-11-25` | Prefers `2025-11-25`, compatible with `2024-11-05` |
| Required methods and pings | `initialize`, `notifications/initialized`, `tools/list`, `tools/call` | Replies `{}` to `ping` and `-32601` to unknown server requests |
| Standard `mcp.json` import | `mcpServers`, `servers`, single-server wrapper, or direct object | Accepts `command`, `args`, `env` |
| Process lifecycle | **Lazy start** + warm session reuse + **300 s** idle auto-stop | Zero processes spawned at launch; crashes apply **1 s → 30 s** exponential backoff |
| Timeouts | **45 s** probe / **30 s** refresh / **12 s** tool call | 45 s probe covers first-run `npx`/`uvx` downloads; keep tool calls **under 10 s** |
| Message size and `stderr` diagnostics | **512 KB** single-frame cap; last **20** sanitized `stderr` lines retained | Env values of length ≥ 4 are scrubbed to `[redacted]` in `stderr` |
| Process-tree teardown | Windows Job Object / macOS & Linux process group | Tears down entire tree on disable, delete, timeout, or app quit |

- **First-run consent & SHA-256 fingerprint:** Displays exact `command`, `args`, and env keys before any launch; verifies a domain-separated **SHA-256** hash over `(command, args, sorted_env_keys)` before every spawn.
- **OS Keychain credential limits:** Max **32** entries, **≤ 1,024** UTF-8 bytes per value, **≤ 2,048** bytes total encoded credentials.
- **Direct spawn & dangerous env blocklist:** No shell interpolation; blocks `LD_*`, `DYLD_*`, `BASH_FUNC_*` prefixes as well as `PATH`, `PATHEXT`, `COMSPEC`, `SYSTEMROOT`, `WINDIR`, `IFS`, `ENV`, `BASH_ENV`, `SHELLOPTS`, `BASHOPTS`, `ZDOTDIR`, `PROMPT_COMMAND`, `CDPATH`, `NODE_OPTIONS`, `NODE_REPL_EXTERNAL_MODULE`, `BUN_OPTIONS`, `PYTHONSTARTUP`, `PYTHONPATH`, `PYTHONHOME`, `PYTHONINSPECT`, `PYTHONBREAKPOINT`, `BROWSER`, `PERL5OPT`, `PERL5LIB`, `RUBYOPT`, `RUBYLIB`, `JAVA_TOOL_OPTIONS`, `_JAVA_OPTIONS`, `JDK_JAVA_OPTIONS`, `DOTNET_STARTUP_HOOKS`, `COR_*`/`CORECLR_*`, `GIT_SSH_COMMAND`/`GIT_EXEC_PATH`/`GIT_TEMPLATE_DIR`/`GIT_CONFIG_PARAMETERS`, `SSH_ASKPASS`, and `SUDO_ASKPASS`.

:::

::: details Shared robot (ESP32) hardware budgets

| Limit | Hardware / sync budget | Notes |
| --- | --- | --- |
| Single LAN RPC budget | **64 KiB** (`65,536` bytes) | Covers combined `tools/list` and single `tools/call` responses |
| Single normalized tool size | **≤ 5,984 bytes** | Exceeding this causes ESP32 to drop the catalog |
| Tool count and direct budget | Hardware max **128 tools**; recommended **≤ 25 tools** | **> 20 tools** or **> 48 KiB** switches to Hybrid Tool Search routing |
| Alias length limit | Desktop truncates at **64 chars**; ESP32 validates **≤ 63 chars** | Keep `<provider>` + `<tool>` at **≤ 43 chars** combined |

1. HTTP redirects are disabled: enter `/mcp/` directly if your server redirects `/mcp` to `/mcp/`.
2. Every `tools/list` entry must have a **non-empty string `name`** and **JSON object `inputSchema`**, with at least one valid tool.

:::

## Optional: bridging stdio to remote HTTP {#http-bridging}

::: tip No bridge needed for local stdio
Watcher Desktop natively supervises local `stdio` MCP servers and standard `mcp.json` files. **You no longer need `supergateway` or `mcp-proxy` to run local `npx`, `uvx`, Python, or Node.js `stdio` MCP servers.**
:::

Use an external bridge only if you need to expose a `stdio` server running on another machine or inside a container over Streamable HTTP:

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
Place any externally reachable HTTP bridge behind HTTPS and Bearer token auth. For local testing, bind to `127.0.0.1`.
:::

## Debugging and troubleshooting {#testing-and-troubleshooting}

::: details 1. Local stdio smoke test command

Pipe four JSON-RPC 2.0 lines into `stdin` and confirm `stdout` emits exactly 3 compact JSON lines (for `id` `1`, `2`, `3`) while logs appear solely on `stderr`:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"stdio-check","version":"1.0.0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_local_time","arguments":{}}}' \
  | python -u /path/to/watcher_stdio_mcp.py
```

:::

::: details 2. Four-step Streamable HTTP curl verification

Confirm HTTP `2xx` (never `301`/`302`/`307`/`308`), `Content-Type` is `application/json` or `text/event-stream`, and `tools/call` completes within 10 seconds with a matching `id` and `result`:

```bash
ENDPOINT="http://127.0.0.1:8787/mcp"
# Uncomment and set your token if Bearer auth is enabled
# AUTH_HEADER="Authorization: Bearer your-token"
AUTH_HEADER="X-Watcher-Check: 1"

# 1. initialize (use -i to inspect status, Content-Type, and optional Mcp-Session-Id)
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

SESSION_ID=""
SESSION_HEADER="X-No-Session: 1"
[ -n "$SESSION_ID" ] && SESSION_HEADER="Mcp-Session-Id: $SESSION_ID"

# 2. notifications/initialized
curl -i -sS -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Mcp-Protocol-Version: 2025-11-25" \
  -H "$SESSION_HEADER" \
  -H "$AUTH_HEADER" \
  -d '{"jsonrpc": "2.0", "method": "notifications/initialized"}'

# 3. tools/list
curl -sS -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Mcp-Protocol-Version: 2025-11-25" \
  -H "$SESSION_HEADER" \
  -H "$AUTH_HEADER" \
  -d '{"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}'

# 4. tools/call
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

:::

### Troubleshooting matrix

| Symptom / error | Likely cause | Fix |
| --- | --- | --- |
| `Unsupported MCP protocol version` / `stdio_unsupported_protocol` | Server returned an unsupported `protocolVersion` (`2025-03-26` / `2025-06-18` / `2025-11-25` on HTTP; plus `2024-11-05` on `stdio`) | Upgrade your MCP SDK or negotiate a supported version in `initialize` |
| `stdio_command_not_found` | `command` (`npx`, `uvx`, `python`, `node`, etc.) is not on `PATH` | Install the runtime and restart Watcher Desktop, or specify an explicit executable path |
| `stdio_forbidden_env_key` | Environment map contains a blocked security-sensitive key (`PATH`, `NODE_OPTIONS`, `PYTHONPATH`, `LD_*`, `DYLD_*`, `BASH_FUNC_*`, etc.) | Remove the blocked key and pass configuration via args or an app-specific env variable name |
| `stdio_consent_required` / `stdio_command_unapproved` | First-run consent not confirmed, or command/args/env keys differ from the SHA-256 fingerprint | Review and confirm the consent prompt, or remove and re-add the connection |
| `stdio_crash_backoff` / `stdio_handshake_failed` | Child process exited immediately or polluted `stdout` with non-JSON logs | Inspect recent redacted `stderr` lines in Watcher Desktop; route all logs to `stderr` |
| `Unsupported MCP response content type` | HTTP response used `text/plain`, `text/html`, or omitted `Content-Type` | Confirm you hit the MCP endpoint and return `application/json` or `text/event-stream` |
| `MCP server returned HTTP 301 / 302 / 307 / 308` | Trailing-slash or HTTP→HTTPS redirect | Enter the exact final URL (e.g. `/mcp/` or `https://...`) or disable server redirects |
| `MCP request timed out` / `MCP response timed out` / `stdio_probe_timeout` | HTTP connect > 3 s or request > 10 s; `stdio` probe > 45 s or tool call > 12 s | Check server health or package download connectivity; move slow work to async `submit_task` + `get_task` |
| `MCP server returned HTTP 401 / 403` | Missing, expired, or mismatched Bearer token | Re-check the token in Watcher Desktop (the client sends `Authorization: Bearer <token>` automatically) |
| `Invalid MCP tool definition` or `mcp_no_tools` | Tool lacks a non-empty `name` or object `inputSchema`, or `tools/list` is empty | Inspect `tools/list` locally and ensure at least one valid tool is returned |
| `MCP response is too large` | Desktop ↔ upstream message exceeded **512 KB**, or `tools/call` output exceeded ESP32's **64 KiB** cap | Summarize, paginate, or trim fields before returning |
| Enabled in Watcher Desktop, but the robot cannot see or find a tool | (1) Not paired via Desktop Link or firewall blocks LAN proxy; (2) Single tool > `5,984` bytes or mapped alias hits **64 chars** (over ESP32's 63-char check); (3) With > 20 enabled tools, Hybrid mode placed a long-tail tool behind search | Verify same-LAN Desktop Link pairing, shorten oversized names/descriptions; reference the service name or intent in your prompt so `desktop_mcp_search_tools` finds it, or click **Sync tools** and wait up to 30 s / restart the robot session |

## Related guides {#related}

- [Development Overview](develop.md) (compare Python SDK, Custom MCP, and C SDK paths)
- [Getting started](getting-started.md)
- [Device guide](../products/watcherobot/device-guide.md)
- [Troubleshooting](../troubleshooting/index.md)
