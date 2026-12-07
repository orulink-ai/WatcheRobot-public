---
pageClass: agent-onboarding
---

English | [简体中文](../../guide/custom-mcp.md)

# Custom MCP developer guide

WatcheRobot ships with a built-in embedded **AI Chat** mode—once connected to Wi-Fi and activated, you can converse directly with the robot without a computer. With Watcher Desktop's **Custom MCP** support, you can plug local scripts, note folders, CLI tools, internal APIs, or community **Model Context Protocol (MCP)** servers straight into that built-in **AI Chat** mode: when you speak or ask for something during AI Chat, the robot automatically calls your external tools and responds with the result—with **no ESP32 firmware changes** and **no standalone desktop app** required.

## 01 · Overview: what Custom MCP can do {#overview}

Whether you enable ready-made community presets or write your own local script, Custom MCP extends WatcheRobot's built-in **AI Chat** mode with desktop and LAN capabilities:

- **Call everyday tools directly in AI Chat:** Search and read local text files or notes, fetch web pages, check world time zones, or inspect GitHub repositories and issues.
- **Wrap your own workflows:** Expose Python or Node.js automation scripts, CLI utilities, database queries, or private HTTP endpoints straight into the robot's built-in AI Chat while keeping tokens and secrets in the OS credential store instead of plain text on disk.
- **No firmware edits or separate desktop app needed:** Requests travel through Watcher Desktop's local proxy and encrypted LAN link directly into the device's AI Chat session, requiring no stock firmware reflashing or cloud skill submissions.

::: details How it works: architecture, alias mapping, and schema normalization

```text
Local custom MCP server (native managed stdio subprocess or Streamable HTTP)
    ↕  Newline-delimited JSON-RPC 2.0 (stdin/stdout) or HTTP / HTTPS (JSON-RPC 2.0)
Watcher Desktop (AI Tools manager + Hybrid Tool Search routing + LAN TLS proxy)
    ↕  Encrypted LAN RPC (auto-connects for same-region, same-account devices on the same LAN)
WatcheRobot (ESP32 tool catalog proxy)
    ↕  Built-in AI Chat mode
Cloud model (direct fast-path calls or on-demand search & invoke)
```

- **Namespace isolation and alias mapping:** Tools are prefixed with `desktop_mcp_`. Curated presets use concise singleton names when unique (e.g. `desktop_mcp_time_get_current_time`); custom or colliding tools map to `desktop_mcp_<provider>_<tool>_<6hex>`, using the ASCII slug of the service name (`custom` fallback, collapsing duplicate `<provider>_` prefixes) and the first 6 hex chars of the **SHA-256** hash of connection UUID + original tool name.
- **Description and `inputSchema` normalization:** Watcher Desktop prepends `[<service> / <original_tool>] ` to each `description` and strips incompatible `inputSchema` fields before forwarding (`$schema`, `$id`, `$comment`, `default`, `minLength`, `additionalProperties`, `propertyNames`, `unevaluatedProperties`, `patternProperties`, empty `required: []`, and `±9007199254740991`), while omitting `outputSchema`, `annotations`, and `execution`.

:::

## 02 · Use: 3-step setup in Watcher Desktop {#desktop-setup}

Before starting, follow [Getting started](getting-started.md) to power on and provision WatcheRobot over Wi-Fi: scanning the QR code in **WatcheRobot App** automatically binds the robot to your account; then sign into the **same WatcheRobot account in the same-region Watcher Desktop on the same LAN** while the robot is online and Watcher Desktop stays running—they auto-connect over encrypted LAN RPC **without switching to Desktop Link mode or entering a six-digit pairing code** (Desktop Link is only for Python SDK / standalone desktop apps). If you plan to use `npx` or `uvx` community presets, install Node.js or uv first (Watcher Desktop shows live runtime preflight status on the **AI Tools** page).

1. **Add an MCP server:** Open **AI Tools** in Watcher Desktop and choose one of three options:
   - **Fastest (zero code):** Pick a built-in community preset from Discover, fill in any guided field (such as an allowed folder or token), and approve the security consent prompt.
   - **Import a local command tool:** Click **Add MCP**, use **Paste JSON** to import a standard `mcp.json` snippet (or switch to the visual **Form** to enter command, arguments, and environment variables), and confirm the first-run consent dialog; env values are stored in the OS credential store.
   - **Connect an HTTP server:** Click **Add MCP**, enter a name, the Streamable HTTP address, and an optional Bearer token in the form (or paste an HTTP configuration snippet).
2. **Verify, filter, and sync to the robot:** Click **Verify & add** so Watcher Desktop probes and enables the server (first-run `npx` or `uvx` package downloads allow up to **45 seconds**). Toggle individual tools or inspect redacted `stderr` logs anytime, then click **Sync tools** until the top banner reads **Synced** / **Synced to the cloud** (the robot automatically refreshes its AI Chat session within seconds when idle, or you can exit and re-enter **AI Chat** on the device to apply immediately).
3. **Test inside AI Chat mode:** Talk directly to your robot in **AI Chat** mode (for example, ask what desktop MCP tools it has, or ask it to check the current computer time) and verify your MCP server receives the tool call and returns the expected result.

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

## Built-in curated community presets {#curated-presets}

You do not have to author `mcp.json` by hand for common community servers. Watcher Desktop's **AI Tools** page ships with 5 curated community `stdio` presets featuring automatic runtime preflight checks and a curated default toolset:

| Preset | Runtime | Community package | Setup input | Default tools | Default scope |
| --- | --- | --- | --- | --- | --- |
| **Filesystem** | `npx` | `@modelcontextprotocol/server-filesystem` | Required: allowed local directory | **6** | Read-only browse, search, and text file read (write/edit/move disabled by default) |
| **Fetch** | `uvx` | `mcp-server-fetch` | Zero-config, 1-click install | **1** | Fetch and extract readable web page content (`fetch`) |
| **Memory** | `npx` | `@modelcontextprotocol/server-memory` | Zero-config, 1-click install | **6** | Knowledge graph search, inspection, and creation (bulk deletes disabled by default) |
| **Time** | `uvx` | `mcp-server-time` | Optional: IANA timezone (e.g. `UTC` or `Asia/Shanghai`) | **2** | Current time lookup and timezone conversion (`get_current_time`, `convert_time`) |
| **GitHub** | `npx` | `@modelcontextprotocol/server-github` | Required: personal access token (stored in OS Keychain as `GITHUB_PERSONAL_ACCESS_TOKEN`) | **7** | Repo search, file read, and issue/PR inspection & creation (push/merge/repo-create disabled by default) |

Enabling all 5 presets together exposes **22** high-frequency tools by default—above the **20-tool** direct threshold—so Watcher Desktop automatically switches into **Hybrid Tool Search routing** (up to **12** pinned direct tools invoke in 1 step, while the remaining tools stay reachable via `desktop_mcp_search_tools` and `desktop_mcp_invoke_tool`). To keep every enabled tool on 1-step direct invocation, keep the total enabled count **≤ 20** (and the catalog **≤ 48 KiB**). You can toggle individual tools anytime while still reviewing exact commands and env keys in the consent prompt before launch.

## 03 · Develop: build with an AI Skill or from scratch {#quickstart}

Copy the prompt below into your AI coding tool (such as Codex, Claude Code, or TRAE) to scaffold your custom MCP server, run local protocol checks, and generate a ready-to-paste `mcp.json` snippet:

<McpPrompt english />

::: details What if the download fails?
[Download the complete Custom MCP Skill ZIP](/downloads/watche-custom-mcp.zip), extract it, and give your AI the local `watche-custom-mcp` folder so it can read `SKILL.md` and its `references` folder.

You can also <a href="/downloads/watche-custom-mcp/SKILL.md" download>view SKILL.md</a> directly, though a single file cannot replace the full bundle. (Reference files inside the bundle are written in Chinese; your AI can read or translate them as needed.)
:::

If you prefer writing code manually, start with native managed `stdio` for local scripts (Watcher Desktop launches and reclaims it automatically) or Streamable HTTP for long-running daemons and shared endpoints. Expand any starter template below:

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
import crypto from "node:crypto";
import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const HOST = process.env.MCP_HOST ?? "127.0.0.1";
const PORT = Number(process.env.MCP_PORT ?? 8787);
const API_TOKEN = process.env.MCP_BEARER_TOKEN?.trim() ?? "";
const IS_LOOPBACK = HOST === "127.0.0.1" || HOST === "localhost" || HOST === "::1";

if (!IS_LOOPBACK && !API_TOKEN) {
  throw new Error("MCP_BEARER_TOKEN is required when binding to a non-loopback host");
}

const EXPECTED_AUTH = API_TOKEN ? Buffer.from(`Bearer ${API_TOKEN}`) : null;
const ALLOWED_HOSTS = new Set(
  (process.env.MCP_ALLOWED_HOSTS ?? `127.0.0.1:${PORT},localhost:${PORT},[::1]:${PORT}`)
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean),
);

function isAuthorized(header: string | undefined): boolean {
  if (!EXPECTED_AUTH) return true;
  const actual = Buffer.from(header ?? "");
  return actual.length === EXPECTED_AUTH.length && crypto.timingSafeEqual(actual, EXPECTED_AUTH);
}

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
  if (!ALLOWED_HOSTS.has(req.header("host") ?? "")) {
    res.status(403).json({ error: "forbidden host" });
    return;
  }
  if (!isAuthorized(req.header("authorization"))) {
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

app.listen(PORT, HOST, () => {
  console.log(`MCP server listening on http://${HOST}:${PORT}/mcp`);
  if (!API_TOKEN) {
    console.warn("WARNING: MCP_BEARER_TOKEN is unset; set it before exposing outside localhost.");
  }
});
```

Key notes: in stateless mode (`sessionIdGenerator: undefined`), create a fresh `McpServer` and `StreamableHTTPServerTransport` per `POST /mcp`; in stateful mode, return `Mcp-Session-Id` and support `DELETE /mcp` (or `405`). Setting `enableJsonResponse: true` makes `curl` checks simpler, and defaults should be documented in `.describe(...)` because `default` fields are stripped from `inputSchema`. When deploying behind a reverse proxy or binding to a non-loopback host, set `MCP_BEARER_TOKEN` (non-loopback startup fails closed without it) and configure `MCP_ALLOWED_HOSTS` for your allowed hostnames.

:::

## Tool design tips {#best-practices}

Because WatcheRobot invokes desktop tools across a local proxy and cloud model, keep tool definitions concise, fast, and predictable:

- **Use short English names:** Pick concise snake-case names (such as status checks or note searches), avoid colliding with built-in integrations (feishu, netease, obsidian, codex), and keep `<provider>` + `<tool>` combined at **≤ 43 characters** (alias **≤ 63 characters**) so tools work identically across both China (JoyInside) and Overseas (Xiaozhi) firmware and remain eligible for Hybrid pinned direct exposure.
- **Document triggers and defaults in descriptions:** State when to call the tool, what it returns, and any parameter formats or defaults inside the text description rather than relying on JSON schema defaults.
- **Keep inputs flat and standard output clean:** Stick to top-level string, integer, number, boolean, or enum parameters; in local command servers, never print logs to standard output—route all diagnostics to `stderr`.
- **Split slow jobs into submit and check tools:** Single tool calls time out after roughly 10 seconds, so builds, slow queries, or scraping tasks should immediately return a task ID and provide a follow-up status tool.
- **Return brief results and focus on high-value tools:** Keep replies short and well under the hardware **64 KiB** cap instead of returning binary blobs, full HTML pages, or wide logs; aim for 3 to 10 focused tools per server, and keep active tools **≤ 20** (and catalog **≤ 48 KiB**) when you want 1-step direct invocation rather than Hybrid Tool Search routing.

## 04 · Import to Desktop and share with others {#publish-and-share}

Unlike desktop Python apps or ESP32-S3 firmware, custom MCP servers do **not** have a separate Store upload CLI or catalog—the [App & Firmware Store Publishing Guide](marketplace.md) covers desktop apps and firmware packages only. Depending on who will use your MCP server, choose one of two routes:

- **For your own computer and robot:** Import your configuration or HTTP endpoint on the **AI Tools** page in Watcher Desktop and click sync; whenever you edit your tools, click refresh and sync again so your same-region, same-account online robot on the same LAN automatically receives the latest list (no Desktop Link pairing needed).
- **Sharing with a team or the community:**
  1. **Publish to npm or PyPI:** Package your MCP server so others can run it from a single `npx` or `uvx` configuration block pasted into Watcher Desktop.
  2. **Host a shared HTTP endpoint:** Deploy your Streamable HTTP server behind HTTPS and Bearer token authentication, then share the URL and token with teammates to add in Watcher Desktop.
  3. **Publish a Git repository:** Document setup steps alongside a sanitized sample configuration with no personal tokens or machine-specific paths.

## 05 · Advanced: large tool sets and Hybrid Tool Search routing {#tool-search-routing}

When many servers or tools are enabled at once, Watcher Desktop automatically switches between direct exposure and a **Hybrid Pinned + Local Tool Search meta-gateway**:

| Routing mode | Automatic trigger | Wire catalog synced to WatcheRobot | Tool invocation flow |
| --- | --- | --- | --- |
| **Direct mode** | Enabled tools **≤ 20** **and** catalog **≤ 48 KiB** | Every enabled tool is exposed directly | 1-step direct invocation (lowest latency) |
| **Hybrid mode** | Enabled tools **> 20** **or** catalog **> 48 KiB** | Up to **12** pinned high-frequency direct tools + 2 local meta-gateway tools (`desktop_mcp_search_tools` and `desktop_mcp_invoke_tool`), packed within **≤ 48 KiB** (well under ESP32's **64 KiB** limit) | Pinned tools invoke in 1 step; long-tail tools invoke in 2 steps (search then invoke) |

- **Local BM25 search:** The model calls `desktop_mcp_search_tools` (supporting Chinese/English keywords, service names, or `*`, returning up to 5 compact schemas by default, max 8) and then `desktop_mcp_invoke_tool` with the exact `tool_name`.
- **Fuzzy self-healing & security gates:** Misspelled `tool_name` calls return up to **3** fuzzy-matched enabled candidates in the same turn; both meta-tools enforce `stdio` SHA-256 verification, OS Keychain credentials, and audit logging, and block recursive meta-calls.

## Protocol and security reference {#protocol-contract}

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

::: details Shared robot (ESP32) hardware budgets and firmware differences

| Limit | Hardware / sync budget | Notes (China JoyInside vs Overseas Xiaozhi) |
| --- | --- | --- |
| Shared LAN RPC hard cap | **64 KiB** (`65,536` bytes) | Shared upper bound on both China and Overseas firmware for `tools/list` pages and single `tools/call` responses |
| Single normalized tool size | **≤ 5,984 bytes** (cross-region & Hybrid pinning limit) | **Mainland China firmware (JoyInside):** uses a `6,144`-byte soft page target and still emits a single tool exceeding `5,984` bytes on its **own standalone page** as long as the response stays **≤ 64 KiB**. **Overseas firmware (Xiaozhi / Global):** enforces **≤ 5,984 bytes**; in Direct mode an oversized entry causes the overseas device proxy to silently ignore the desktop tool catalog for that session (built-in robot features remain unaffected), whereas in Hybrid mode Watcher Desktop skips pinning oversized entries and keeps them reachable via `desktop_mcp_search_tools` / `desktop_mcp_invoke_tool` |
| Tool count and direct threshold | Direct mode **≤ 20 tools** (and **≤ 48 KiB**); Overseas max **128 tools** | **> 20 tools** or **> 48 KiB** automatically switches to **Hybrid Tool Search routing** (up to **12** pinned direct tools + local search and invoke) |
| Alias length limit | Desktop truncates at **64 chars**; Overseas (Xiaozhi) validates **≤ 63 chars** | **China firmware (JoyInside)** has no 63-char alias cap; keep `<provider>` + `<tool>` combined **≤ 43 chars** (alias ≤ 63 chars) so tools work identically across both editions and remain eligible for Hybrid pinned direct exposure |

1. HTTP redirects are disabled: enter `/mcp/` directly if your server redirects `/mcp` to `/mcp/`.
2. Every `tools/list` entry must have a **non-empty string `name`** and **JSON object `inputSchema`**, with at least one valid tool.

:::

## Optional: bridging local stdio to HTTP {#http-bridging}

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
uvx mcp-proxy --host 127.0.0.1 --port 8788 -- \
  uvx mcp-server-time --local-timezone UTC
```

::: warning Network security note for bridged HTTP servers
Place any externally reachable HTTP bridge behind HTTPS and Bearer token auth. For local testing, bind to `127.0.0.1`. Pass only individual required environment variables explicitly (`-e KEY=VALUE`) instead of forwarding your entire shell environment, and never expose unauthenticated bridge ports (such as `supergateway`) on public Wi-Fi or shared LANs.
:::

## Local debugging and troubleshooting {#testing-and-troubleshooting}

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
| Enabled in Watcher Desktop, but the robot cannot see or find a tool | (1) Same-region Watcher Desktop and the App-provisioned robot are not signed into the same WatcheRobot account, not online on the same LAN, or firewall blocks LAN RPC (no Desktop Link pairing needed); (2) On Overseas firmware (Xiaozhi), Direct mode silently ignores the desktop catalog if any tool exceeds `5,984` bytes or its alias exceeds `63` chars, while Hybrid mode skips pinning oversized entries (China JoyInside firmware delivers > `5,984`-byte tools on a standalone page if ≤ `64 KiB`); (3) With > 20 enabled tools or > 48 KiB, Hybrid mode placed a long-tail tool behind local search | Verify same-region account binding, same-LAN online status, and firewall access (no Desktop Link needed); keep `<provider>` + `<tool>` at **≤ 43 chars** and each tool **≤ 5,984 bytes**; in Hybrid mode mention the service name or intent so `desktop_mcp_search_tools` retrieves it, or click **Sync tools** and wait / re-enter **AI Chat** |

## Related guides {#related}

- [Development Overview](develop.md)
- [App & Firmware Store Publishing Guide](marketplace.md)
- [Getting started](getting-started.md)
- [Device guide](../products/watcherobot/device-guide.md)
- [Troubleshooting](../troubleshooting/index.md)
