English | [简体中文](../../guide/custom-mcp.md)

# Custom MCP developer guide

Watcher Desktop lets you connect your own **Model Context Protocol (MCP) Streamable HTTP** server—scripts, internal APIs, knowledge bases, or desktop automations—directly to a paired WatcheRobot. The robot discovers those tools automatically during cloud voice conversations, with **no cloud backend skill changes** and **no ESP32 firmware changes** required.

## Overview and architecture {#overview}

Every custom MCP request travels through Watcher Desktop's local LAN proxy:

```text
Local custom MCP server (Streamable HTTP)
    ↕  HTTP / HTTPS (JSON-RPC 2.0)
Watcher Desktop (AI Tools manager + LAN TLS proxy)
    ↕  Encrypted LAN RPC (paired via Desktop Link)
WatcheRobot (ESP32 tool catalog proxy)
    ↕  Cloud voice session
Cloud voice model (discovers and invokes desktop MCP tools)
```

Key design behaviors:

- **No cloud skill changes required:** The cloud voice model discovers and calls your tools through the robot's generic desktop tool capability. You do not need to register new backend skills.
- **Namespace isolation and alias mapping:** Watcher Desktop prefixes every exposed desktop tool with `desktop_mcp_`. For custom HTTP MCP servers (as well as colliding or oversized names), the wire alias format is `desktop_mcp_<provider>_<tool>_<6hex>`, where `<provider>` is the ASCII slug of your service name (falling back to `custom` if empty), duplicate `<provider>_` prefixes in `<tool>` are collapsed, and `<6hex>` is the first 6 hex characters of the SHA-256 hash of the connection UUID plus the original tool name.
- **Description and schema normalization:** Watcher Desktop automatically prepends `[<service> / <original_tool>] ` to each tool's `description` and cleans `inputSchema` before forwarding (stripping `$schema`, `$id`, `$comment`, `default`, `minLength`, `additionalProperties`, `propertyNames`, `unevaluatedProperties`, `patternProperties`, empty `required: []`, and unbounded JavaScript safe-integer sentinels `±9007199254740991`; `outputSchema`, `annotations`, and `execution` are omitted).
- **Local credential storage:** Optional Bearer tokens are stored in the OS credential store (keyring) rather than plain text in local config files.

## Protocol and transport contract {#protocol-contract}

Watcher Desktop's upstream MCP client enforces a strict **Streamable HTTP** contract. Check every requirement below before connecting a server or proxy:

| Requirement | Enforced contract / limit | Notes |
| --- | --- | --- |
| Transport and URL | `http://` or `https://` (MCP Streamable HTTP) | Must include a valid host; embedded credentials (`user:pass@host`) and `#fragment` are rejected |
| Protocol versions | `2025-03-26`, `2025-06-18`, `2025-11-25` | Watcher Desktop requests `2025-11-25` in `initialize` and sends the negotiated `Mcp-Protocol-Version` header on subsequent calls |
| Required JSON-RPC methods | `initialize`, `notifications/initialized`, `tools/list`, `tools/call` | `tools/list` supports `nextCursor` pagination up to **32 pages** (duplicate cursors fail) |
| Optional teardown method | HTTP `DELETE` | Sent on session close (2 s timeout) only if the server returned `Mcp-Session-Id`; HTTP `405` is safely ignored |
| Authentication | None, or `Authorization: Bearer <token>` | Watcher Desktop prepends `Bearer ` automatically on every request |
| Request / response `Content-Type` | Requests send `application/json`; responses must be `application/json` or `text/event-stream` | Requests send `Accept: application/json, text/event-stream`; SSE streams must deliver a `data:` event matching the JSON-RPC `id` before closing |
| Timeouts | **3 s** connect / **10 s** per-request total | No automatic retries; Desktop LAN RPC timeout is 15 s and ESP32 LAN RPC timeout is 16 s |
| Redirects and local proxies | **Redirects disabled**; loopback bypasses system proxies | HTTP `301`/`302`/`307`/`308` fail immediately; `localhost`, `127.0.0.1`, and `[::1]` force `no_proxy` |
| Single message limit (Desktop ↔ Upstream) | **512 KB** (`524,288` bytes) | Larger requests or responses are rejected by Watcher Desktop |
| Robot catalog / call budget (ESP32 ↔ Desktop) | **64 KiB** (`65,536` bytes, ~65 KB) | Applies to the combined `tools/list` payload across all enabled local MCP services and to any single `tools/call` response |
| Robot tool count and single-tool size | Max **128 tools**; single tool ≤ ~**5.8 KB** | If any tool exceeds `5,984` serialized bytes or the total catalog exceeds 64 KiB, ESP32 drops the catalog |
| Alias length budget | Desktop truncates at **64 chars**; ESP32 validates **≤ 63 chars** | Keep service and tool names short so generated aliases stay ≤ 63 characters (see naming guidance below) |

::: warning Watch out for exact paths and `tools/list` validation
1. Because HTTP redirects are disabled, if your server redirects `/mcp` to `/mcp/`, enter `/mcp/` directly in Watcher Desktop (or disable trailing-slash redirects on the server).
2. Every item returned by `tools/list` must have a **non-empty string `name`** and a **JSON object `inputSchema`**, and the server must expose at least one tool to pass verification in Watcher Desktop.
:::

## Quickstart examples {#quickstart}

### Minimal runnable Python server (official `mcp` SDK)

Use `FastMCP` from the official Python `mcp` SDK (`1.8.0` or later, which includes Streamable HTTP support). This example exposes one **zero-argument query tool** and one **parameterized tool** on `http://127.0.0.1:8787/mcp`:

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

If you need Bearer token authentication, mount `mcp.streamable_http_app()` inside Starlette or FastAPI, verify `Authorization: Bearer <token>` in middleware, run `mcp.session_manager.run()` in the app lifespan, and ensure the route does not issue `307` trailing-slash redirects.

### TypeScript / Node.js essentials (`@modelcontextprotocol/sdk`)

In Node.js / TypeScript, combine `McpServer` with `StreamableHTTPServerTransport` from `@modelcontextprotocol/sdk`:

```bash
npm install @modelcontextprotocol/sdk express zod
```

Minimal stateless Streamable HTTP setup with optional Bearer token check:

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

Key TypeScript notes:

- **Stateless vs. stateful sessions:** In stateless mode (`sessionIdGenerator: undefined`), create a new `McpServer` and `StreamableHTTPServerTransport` per `POST /mcp` request per the SDK contract. If you use stateful sessions instead, return `Mcp-Session-Id` and support `DELETE /mcp` (or return `405`).
- **JSON vs. SSE responses:** Watcher Desktop accepts both `application/json` and `text/event-stream`; setting `enableJsonResponse: true` makes `curl` debugging straightforward.
- **Document defaults in `.describe(...)`:** Do not rely solely on Zod `.default(...)`, because Watcher Desktop strips `default` keywords during schema normalization.

## Best practices for voice-robot tools {#best-practices}

Voice interactions differ from IDE agent workflows: spoken input is less structured, replies must sound natural when spoken aloud, and the embedded proxy enforces strict size and timeout budgets. Follow these six practices:

1. **Use short English `snake_case` tool names and respect alias length limits**
   - Pick concise verb phrases such as `get_status`, `search_tickets`, or `trigger_build`.
   - Avoid overlapping with Watcher Desktop's built-in providers: `feishu`, `netease`, `obsidian`, and `codex`.
   - **Length rule:** Custom MCP tools map to `desktop_mcp_<provider>_<tool>_<6hex>`. After the fixed 19 characters (`desktop_mcp_` + `_` + 6 hex chars), keep **`<provider>` (ASCII slug of the service name) plus `<tool>` at or under 43 characters total** (ideally ≤ 24 chars for `<tool>`) so the wire alias stays within ESP32's **63-character** limit and never gets truncated to 64 chars.

2. **Write clear, scenario-driven descriptions (Chinese or bilingual)**
   - The cloud model relies on the tool name, `description`, and parameter descriptions to decide when to invoke a tool.
   - Explicitly describe **when to trigger the tool**, **what it returns**, and **parameter formats and defaults** (since `default` fields in `inputSchema` are stripped before reaching the model).

3. **Keep `inputSchema` flat**
   - Prefer top-level `string`, `integer`, `number`, `boolean`, and `enum` fields.
   - Avoid deeply nested objects, `anyOf`/`oneOf` unions, or complex regex constraints that are error-prone to extract from speech transcripts.

4. **Use an async `submit_task` + `get_task` pattern for slow work**
   - Upstream requests have a hard **10-second timeout**. Never block a single `tools/call` on builds, slow APIs, web scraping, or report generation that may take more than 5 seconds.
   - Split slow operations into `submit_<job>` (returns a `task_id` and brief confirmation within 1–2 seconds) and `get_<job>` (checks progress or returns the summarized outcome by `task_id`).

5. **Return concise, speech-friendly text or lightweight JSON**
   - Results are spoken aloud by the robot and capped by ESP32's **64 KiB** response limit.
   - Return 1–3 concise sentences or a compact JSON object with only the key fields (a few hundred bytes to a few KB).
   - **Never return** base64 images/files, raw HTML pages, full log dumps, or wide Markdown tables.

6. **Keep the active tool count lean**
   - Even though ESP32 allows up to **128 tools / 64 KiB**, exposing dozens of tools bloats the voice prompt, increases time-to-first-audio, and lowers tool-selection accuracy.
   - Focus each custom MCP server on **3–10 high-frequency voice tools** and keep total enabled tools across all services around **20–30**; split infrequent ops tools into a separate server that you toggle on only when needed.

## Add, refresh, and verify in Watcher Desktop {#desktop-setup}

### Prerequisites

1. Pair WatcheRobot with your computer over **Desktop Link** on the same LAN (see [Client and device](client-and-device.md)) and keep Watcher Desktop running.
2. Start your custom MCP server locally and confirm its HTTP/HTTPS address.

### 1. Add a custom MCP connection

1. Open Watcher Desktop, go to **AI Tools**, and click **Add MCP**.
2. Choose either configuration tab:
   - **Form:** Enter a **Name** (e.g. `Workspace Helper`), **MCP address** (e.g. `http://127.0.0.1:8787/mcp`), and choose **No auth** or **Bearer Token** (enter the raw token; Watcher Desktop adds the `Bearer ` prefix automatically).
   - **Paste JSON:** Paste a standard `mcpServers` or `servers` HTTP snippet (supports `url`/`endpoint`/`serverUrl` plus `headers.Authorization`, `token`, `bearerToken`, or `apiKey`). You can submit directly or click **Inspect in form** to review fields first.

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

### 2. Probe tools and save enabled

Click **Verify & add**. Watcher Desktop immediately runs `initialize` → `notifications/initialized` → `tools/list`:

- Once at least one valid tool is discovered, the connection is saved and enabled automatically.
- If the endpoint is unreachable, uses an unsupported protocol version, fails auth, or returns zero tools, the dialog reports the error without saving an invalid entry.

### 3. Refresh and sync after tool changes

Whenever you add, remove, or edit tools on your MCP server:

1. Click **Sync tools** (or the per-connection refresh button) in Watcher Desktop to re-probe the server and recompute the catalog version hash.
2. Check the **Robot tool sync** status bar at the top of the panel:
   - **Waiting:** No paired robot is actively polling the desktop proxy.
   - **Pending:** The robot is refreshing and awaiting cloud confirmation.
   - **Synced:** The cloud session has confirmed the latest tool catalog.
3. A paired robot in an active voice session typically picks up catalog changes automatically within **30 seconds**. To apply changes immediately, **exit and re-enter voice chat**.

### 4. Two-step voice verification

1. **Discovery check:** Ask the robot: **"What desktop MCP tools do you currently have?"** (or in Chinese: *"你现在有哪些电脑 MCP 工具？"*) and confirm it recognizes your newly added service and tools.
2. **Execution check:** Give a direct voice command such as **"Use the desktop tool to check the current computer time"** or **"Use the desktop tool to calculate how many days until 2026-12-31"**. Confirm your server logs receive `tools/call` and the robot speaks the returned answer accurately.

## Community stdio MCP bridging and roadmap {#stdio-and-roadmap}

### Bridging community `stdio` MCP servers today

Watcher Desktop currently connects only to **Streamable HTTP** (`http://` / `https://`) endpoints. Pasting a `stdio`-only JSON snippet with `command` / `args` is rejected with a prompt to provide an HTTP or HTTPS URL.

To use an existing community `npx` or `uvx` `stdio` MCP server today, bridge it locally into a Streamable HTTP endpoint and add that local URL to Watcher Desktop:

#### Option A: `supergateway` (Node.js / `npx`)

```bash
npx -y supergateway \
  --stdio "npx -y @modelcontextprotocol/server-everything" \
  --outputTransport streamableHttp \
  --port 8788 \
  --streamableHttpPath /mcp
```

Then add `http://127.0.0.1:8788/mcp` in Watcher Desktop.

#### Option B: `mcp-proxy` (Python / `uvx`)

```bash
uvx mcp-proxy --host 127.0.0.1 --port 8788 --pass-environment -- \
  uvx mcp-server-time --local-timezone UTC
```

Use the exact Streamable HTTP path printed by your installed `mcp-proxy` version (typically `http://127.0.0.1:8788/mcp`), verify it with the `curl` script below, and then add it in Watcher Desktop.

::: warning Security and catalog budget notes for bridged `stdio` servers
- Bind local bridges to `127.0.0.1` only; do not expose local command/filesystem MCP servers to your LAN or the public internet.
- Some community MCP servers export dozens of verbose tools that can exceed ESP32's 64 KiB catalog budget or slow down voice responses. Inspect `tools/list` size before enabling them.
:::

::: info Planned capabilities (not yet shipped)
The following capabilities are **planned** and are **not available in the current release**:

- **Native managed `stdio` MCP:** Watcher Desktop directly managing local `npx` / `uvx` processes, environment variables, and lifecycle without an external bridge process.
- **Local Tool Search meta-gateway:** On-demand local tool search and metadata loading for large toolsets to reduce voice prompt bloat and stay comfortably within the 64 KiB catalog budget.
:::

## Self-test with curl and troubleshooting {#testing-and-troubleshooting}

Before adding an endpoint in Watcher Desktop, verify the full handshake and a tool call locally with `curl`:

### Four-step curl verification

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

### Troubleshooting matrix

| Symptom / error | Likely cause | Fix |
| --- | --- | --- |
| `Unsupported MCP protocol version` | Server omitted `protocolVersion` or returned a version outside `2025-03-26` / `2025-06-18` / `2025-11-25` | Upgrade your MCP SDK to a Streamable HTTP release or negotiate one of the three supported versions |
| `Unsupported MCP response content type` | Response used `text/plain`, `text/html`, or omitted `Content-Type` | Confirm you hit the MCP endpoint and return `application/json` or `text/event-stream` |
| `MCP server returned HTTP 301 / 302 / 307 / 308` | Trailing-slash or HTTP→HTTPS redirect; Watcher Desktop disables redirects | Enter the exact final URL (for example `/mcp/` or `https://...`) or disable server redirects |
| `MCP request timed out` / `MCP response timed out` | Connect exceeded 3 s or total request exceeded 10 s | Check server health and reachability; move slow work to async `submit_task` + `get_task` |
| `MCP server returned HTTP 401 / 403` | Missing, expired, or mismatched Bearer token | Re-check the token in Watcher Desktop (the client sends `Authorization: Bearer <token>` automatically) |
| `Invalid MCP tool definition` or no tools found | A tool lacks a non-empty `name` or object `inputSchema`, or `tools/list` is empty | Inspect `tools/list` with `curl` and ensure at least one valid tool is returned |
| `MCP response is too large` | Upstream message exceeded 512 KB | Summarize, paginate, or trim fields before returning |
| Enabled in Watcher Desktop, but the robot sees no desktop tools | (1) Robot is not paired via Desktop Link or not on the same LAN; (2) Firewall blocks Watcher Desktop LAN proxy ports (`18787`/`18788`); (3) Combined catalog exceeds **128 tools** or **64 KiB (~65 KB)**, a single tool exceeds ~5.8 KB, or a mapped alias hits **64 chars** (over ESP32's 63-char check) | Verify same-LAN Desktop Link pairing and firewall access; disable unused services, shorten service/tool names and descriptions, click **Sync tools**, and wait up to 30 s or re-enter voice chat |
| JSON paste reports `stdio` unsupported | Snippet contains only `command`/`args` with no HTTP `url`/`endpoint` | Bridge the `stdio` server locally with `supergateway` or `mcp-proxy` and add its HTTP URL |

## Related guides {#related}

- [Client and device](client-and-device.md)
- [Device guide](../products/watcherobot/device-guide.md)
- [Troubleshooting](../troubleshooting/index.md)
