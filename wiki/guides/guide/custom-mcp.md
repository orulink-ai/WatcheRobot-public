[English](../en/guide/custom-mcp.md) | 简体中文

# 自定义 MCP 开发与接入指南

通过 Watcher Desktop 的**自定义 MCP**能力，你可以把自己电脑上的脚本、内部接口、知识库或自动化工具以标准 **MCP（Model Context Protocol）Streamable HTTP** 服务的方式暴露给已配对的 WatcheRobot。机器人会直接把这些工具纳入云端语音对话，你不需要修改云端后台技能，也不需要改写 ESP32 固件。

## 概述与工作原理 {#overview}

自定义 MCP 的完整调用链路全部经由本地桌面端安全代理完成：

```text
本地自定义 MCP 服务（Streamable HTTP）
    ↕  HTTP / HTTPS (JSON-RPC 2.0)
Watcher Desktop（AI 工具管理 + 局域网 TLS 代理）
    ↕  局域网加密 RPC（已通过 Desktop Link 配对）
WatcheRobot（ESP32 工具目录代理）
    ↕  云端语音会话
云端语音模型（发现并按需调用桌面 MCP 工具）
```

关键机制说明：

- **零云端后台改动**：云端语音对话直接通过机器人的通用桌面工具能力发现并调用你的工具，无需向云端提交技能定义或插件审核。
- **工具名映射与隔离**：Watcher Desktop 汇总所有已启用工具后，会为每个工具生成 `desktop_mcp_` 前缀的全局唯一别名。对于自定义 HTTP MCP 服务（以及发生命名冲突或超长的情况），别名格式为 `desktop_mcp_<provider>_<tool>_<6hex>`（`<provider>` 来自服务名的 ASCII slug，若不含 ASCII 字符则回退为 `custom`；若 `<tool>` 已以 `<provider>_` 开头则不重复拼接；`<6hex>` 为连接 ID 与原工具名的 SHA-256 前 6 位十六进制字符）。
- **描述与 Schema 规范化**：桌面端会在每条工具的 `description` 前自动添加 `[<服务名> / <原工具名>] ` 前缀，并对 `inputSchema` 做兼容性清理（移除 `$schema`、`$id`、`$comment`、`default`、`minLength`、`additionalProperties`、`propertyNames`、`unevaluatedProperties`、`patternProperties`、空 `required: []` 以及 JS 安全整数边界哨兵值 `±9007199254740991`；同时不透传 `outputSchema`、`annotations` 与 `execution`）。
- **凭据本地托管**：如果配置了 Bearer Token，Watcher Desktop 会将其写入操作系统凭据库（Keyring），不会以明文保存在本地配置文件中。

## 协议与接入规范 {#protocol-contract}

Watcher Desktop 内置的自定义 MCP 上游客户端严格遵循 MCP **Streamable HTTP** 合约。接入任何自研服务或第三方网关前，请核对以下硬性要求：

| 项目 | 硬性要求 / 实测上限 | 说明 |
| --- | --- | --- |
| 传输协议与 URL | `http://` 或 `https://`（MCP Streamable HTTP） | 必须含有效主机名；**禁止** URL 内嵌用户名/密码（`user:pass@host`）或 `#fragment` |
| 支持的协议版本 | `2025-03-26`、`2025-06-18`、`2025-11-25` | 桌面端在 `initialize` 中优先请求 `2025-11-25`，后续请求自动附加 `Mcp-Protocol-Version` 头 |
| 必选 JSON-RPC 方法 | `initialize`、`notifications/initialized`、`tools/list`、`tools/call` | `tools/list` 支持 `nextCursor` 分页（最多 32 页，禁止重复游标） |
| 可选终止方法 | HTTP `DELETE` | 仅当服务端在 `initialize` 返回 `Mcp-Session-Id` 时，会话结束会发 `DELETE`（2 秒超时，HTTP `405` 安全忽略） |
| 鉴权方式 | 无鉴权，或 `Authorization: Bearer <token>` | 桌面端自动添加 `Bearer ` 前缀；每个请求都会携带 |
| 请求 / 响应 `Content-Type` | 请求发 `application/json`；响应必须是 `application/json` 或 `text/event-stream` | 请求同时带 `Accept: application/json, text/event-stream`；SSE 响应需通过 `data:` 帧返回匹配 `id` 的 JSON-RPC 结果 |
| 连接与请求超时 | 建连 **3 秒** / 单次上游请求 **10 秒** | 不自动重试；桌面端局域网 RPC 总超时 15 秒，ESP32 端单次局域网 RPC 超时 16 秒 |
| HTTP 重定向与本机代理 | **禁用重定向**；回环地址自动绕过系统代理 | `301`/`302`/`307`/`308` 会直接报错；访问 `localhost`、`127.0.0.1`、`[::1]` 时强制 `no_proxy` |
| 单消息体积上限（桌面 ↔ 上游） | **512 KB**（`524,288` 字节） | 超过上限的请求或响应会被桌面端直接拒绝 |
| 机器人端总目录 / 单次响应预算 | **64 KiB**（`65,536` 字节，约 65 KB） | 所有已启用桌面 MCP 工具的 `tools/list` 总响应、以及单次 `tools/call` 返回结果均受 ESP32 64 KiB 上限约束 |
| 机器人端工具数量与单工具体积 | 最多 **128 个工具**；单条工具定义 ≤ 约 **5.8 KB** | 单工具序列化后超过 `5,984` 字节或总目录超过 64 KiB 时，ESP32 会拒绝加载目录 |
| 别名长度限制 | 桌面端截断上限 **64 字符**；ESP32 校验上限 **63 字符** | 建议保持服务名与工具名简短，确保映射后别名 ≤ 63 字符（详见下文命名建议） |

::: warning 注意路径精确性与 `tools/list` 格式
1. 因为桌面端禁止跟随 HTTP 重定向，如果服务端把 `/mcp` 重定向到 `/mcp/`，请直接把 `/mcp/` 填进地址栏（或关闭服务端的斜杠重定向）。
2. `tools/list` 返回的每个工具对象必须包含**非空字符串 `name`** 与**JSON 对象 `inputSchema`**，且至少暴露 1 个工具，才能在 Watcher Desktop 中通过探测并保存。
:::

## 快速上手示例 {#quickstart}

### Python 最小可运行示例（官方 `mcp` SDK）

推荐使用官方 Python `mcp` SDK（`1.8.0` 及以上版本内置 Streamable HTTP 支持）中的 `FastMCP`。下面示例包含一个**无参查询工具**和一个**带参数计算工具**，启动后监听本机 `http://127.0.0.1:8787/mcp`：

```bash
pip install "mcp>=1.8.0"
```

保存为 `watcher_demo_mcp.py`：

```python
from datetime import datetime
from mcp.server.fastmcp import FastMCP

# stateless_http=True + json_response=True：无状态 JSON 响应，最易调试且兼容 Watcher Desktop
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
    """查询电脑当前本地时间与时区。用户问现在几点或今天几号时调用。"""
    now = datetime.now().astimezone()
    return f"当前电脑时间是 {now.strftime('%Y-%m-%d %H:%M:%S')}（UTC{now.strftime('%z')}）。"


@mcp.tool()
def days_until(target_date: str, event_name: str = "目标日期") -> str:
    """计算今天距离指定日期的天数。target_date 为 YYYY-MM-DD 格式；event_name 为事件名，默认“目标日期”。"""
    try:
        target = datetime.strptime(target_date.strip(), "%Y-%m-%d").date()
    except ValueError:
        return "日期格式无效，请提供 YYYY-MM-DD 格式的日期。"

    today = datetime.now().astimezone().date()
    delta = (target - today).days
    if delta > 0:
        return f"距离{event_name}（{target_date}）还有 {delta} 天。"
    if delta == 0:
        return f"今天就是{event_name}（{target_date}）。"
    return f"{event_name}（{target_date}）已经过去 {-delta} 天。"


if __name__ == "__main__":
    mcp.run(transport="streamable-http")
```

运行服务：

```bash
python watcher_demo_mcp.py
```

如需开启 Bearer Token 鉴权，可将 `mcp.streamable_http_app()` 挂载到 Starlette / FastAPI 中，并在中间件里校验 `Authorization: Bearer <token>` 请求头（注意在 `lifespan` 中调用 `mcp.session_manager.run()`，并确保路由不触发 `307` 斜杠重定向）。

### TypeScript / Node.js 示例要点（`@modelcontextprotocol/sdk`）

如果使用 Node.js / TypeScript，推荐 `@modelcontextprotocol/sdk` 的 `McpServer` + `StreamableHTTPServerTransport`：

```bash
npm install @modelcontextprotocol/sdk express zod
```

核心接线示例（无状态 Streamable HTTP + 可选 Bearer Token 校验）：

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
    "查询电脑当前本地时间，用户问现在几点时调用。",
    {},
    async () => ({
      content: [{ type: "text", text: `当前电脑时间是 ${new Date().toLocaleString("zh-CN")}。` }],
    }),
  );

  server.tool(
    "ping_service",
    "检查指定本地服务名称的状态。service_name 为服务名，如 api 或 worker。",
    { service_name: z.string().describe("要检查的服务名，例如 api 或 worker") },
    async ({ service_name }) => ({
      content: [{ type: "text", text: `服务 ${service_name} 运行正常。` }],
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

  // 无状态模式：每次请求新建 transport 与 server，避免跨请求状态串扰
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

TypeScript 接入要点：

- **无状态与有状态二选一**：若采用 `sessionIdGenerator: undefined`（无状态），按官方 SDK 约定在每个 `POST /mcp` 请求中新建 `transport` 与 `server` 实例；若使用有状态会话，请返回 `Mcp-Session-Id` 并支持 `DELETE /mcp` 清理会话（或返回 `405`）。
- **开启 `enableJsonResponse: true` 或保留默认 SSE**：Watcher Desktop 同时支持 `application/json` 和 `text/event-stream`，开启 `enableJsonResponse: true` 更便于用 `curl` 直接查看返回体。
- **在 `.describe(...)` 中写清默认值**：不要只依赖 Zod `.default(...)`，因为桌面端在转发 `inputSchema` 时会剥离 `default` 字段。

## 面向语音机器人的工具设计最佳实践 {#best-practices}

语音交互与传统 IDE 内的 MCP 调用不同：用户口述输入天然模糊、回答需要口语化朗读，且嵌入式链路存在严格的超时和体积预算。设计工具时请遵循以下 6 条原则：

1. **使用简短英文 `snake_case` 工具名，控制总长度且避开内置名称**
   - 工具名推荐使用简短动词短语（如 `get_status`、`search_tickets`、`trigger_build`），避免驼峰、空格、中文或冗余前缀。
   - 服务名与工具名避免与 Watcher Desktop 内置能力语义重叠或混淆：`feishu`（飞书）、`netease`（网易云音乐）、`obsidian`（Obsidian）、`codex`（Codex）。
   - **长度红线**：自定义 MCP 映射后的完整别名为 `desktop_mcp_<provider>_<tool>_<6hex>`。扣除固定 19 字符（`desktop_mcp_` 12 字符 + `_` 1 字符 + 6 位哈希）后，为了确保不超过 ESP32 的 **63 字符**校验上限，建议 **`<provider>`（服务名英文 slug）与 `<tool>` 合计不超过 43 字符**（单工具名控制在 24 字符以内最稳妥）。

2. **编写清晰的中文或双语 `description`**
   - 云端模型主要依据工具名、`description` 和参数说明决定是否调用。
   - 在 `description` 中直接写清：**适用场景/口语触发意图**、**返回值内容**、**每个参数的格式示例与默认值**（由于桌面端会移除 `inputSchema` 里的 `default`，默认值务必写进文字说明）。

3. **保持 `inputSchema` 扁平**
   - 尽量只使用一层基础类型参数：`string`、`integer`、`number`、`boolean`、`enum`。
   - 避免深层嵌套对象、`anyOf`/`oneOf` 联合结构或复杂正则；语音转写文本更容易稳定填入扁平参数。

4. **长耗时操作采用异步 `submit_task` + `get_task` 模式**
   - Watcher Desktop 对上游单次请求设置了 **10 秒硬超时**。任何可能超过 5 秒的任务（如代码构建、慢查询、网页抓取、批量整理）都不应阻塞在一次 `tools/call` 中。
   - 拆成两个工具：
     - `submit_<job>`：校验参数后把任务放入后台线程/队列，1–2 秒内立即返回 `{"task_id": "...", "status": "queued", "message": "已开始执行..."}`。
     - `get_<job>`：根据 `task_id` 查询当前状态与精炼结果。
   - 这样机器人可以先口头回复“任务已提交”，待用户追问时再调用查询工具播报结果。

5. **返回简短、口语友好的文本或轻量 JSON**
   - 机器人会把返回结果整理为自然语言播报，且受 ESP32 **64 KiB** 单次响应预算约束。
   - 推荐返回 1–3 句精炼结论或少量关键字段的紧凑 JSON（几百字节到数 KB）。
   - **切勿返回** base64 图片/二进制数据、完整网页 HTML、数百行原始日志或大段 Markdown 表格。

6. **克制工具总数，只暴露高频语音工具**
   - 尽管 ESP32 上限为 **128 个工具 / 64 KiB 目录**，但在语音对话中每增加一个工具都会占用模型上下文、拉长首字延迟并降低选工具准确率。
   - 建议单个自定义 MCP 控制在 **3–10 个高频语音工具**，所有已启用服务合计尽量控制在 **20–30 个以内**；低频运维类接口可以拆到独立服务里，平时在 Watcher Desktop 中按需开关。

## 在 Watcher Desktop 中添加、刷新与语音验收 {#desktop-setup}

### 前置条件

1. 已按[客户端与设备](./client-and-device.md)完成机器人配网和 **Desktop Link** 配对，确认电脑与机器人在同一局域网下，且 Watcher Desktop 保持运行。
2. 你的自定义 MCP 服务已在电脑端启动并监听对应 HTTP/HTTPS 地址。

### 1. 添加自定义 MCP

1. 打开 Watcher Desktop，进入 **AI 工具**（AI Tools）页面，点击 **添加 MCP**（Add MCP）。
2. 选择以下任一录入方式：
   - **可视化表单**：填写**名称**（例如 `Workspace Helper`）、**MCP 地址**（例如 `http://127.0.0.1:8787/mcp`），按需选择**无鉴权**或 **Bearer Token**（输入纯令牌即可，无需手写 `Bearer `）。
   - **粘贴 JSON 导入**：可直接粘贴标准 `mcpServers` 或 `servers` 格式的 HTTP JSON 配置（支持 `url`/`endpoint`/`serverUrl` 以及 `headers.Authorization`、`token`/`bearerToken`/`apiKey`）。识别成功后可直接添加，或点击**回填到表单**检查细节。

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

### 2. 探测工具并保存启用

点击**验证并添加**（Verify & add）。Watcher Desktop 会自动对端点执行 `initialize` → `notifications/initialized` → `tools/list` 探测：

- 探测成功且至少返回 1 个合法工具后，服务会自动保存并处于**已启用**状态。
- 如果地址不可达、版本不兼容、鉴权失败或返回空工具列表，弹窗会直接显示错误原因，不会保存无效配置。

### 3. 修改工具后的刷新与同步

当你修改了自定义 MCP 服务的工具列表（新增、删除、改描述或改参数）后：

1. 在 Watcher Desktop 的**AI 工具**页点击**同步工具**（Sync tools）或该自定义服务条目上的刷新按钮，桌面端会重新探测并更新本地工具目录快照与版本号。
2. 观察页面顶部的**机器人工具同步**（Robot tool sync）状态：
   - **等待连接**：机器人当前未处于局域网同步会话中。
   - **待云端确认**：机器人正在拉取并上报新目录。
   - **已同步**：云端会话已确认收到最新工具目录。
3. 已配对且处于语音对话中的机器人通常会在 **30 秒内**自动同步新工具目录；如果希望立刻生效，直接**退出并重新进入语音对话**即可。

### 4. 语音两步验收

同步完成后，建议按以下两步做端到端语音验收：

1. **工具发现验收**：对机器人说“**你现在有哪些电脑 MCP 工具？**”，确认机器人能报出刚添加的服务与工具名称。
2. **实际调用验收**：发出明确指令，例如“**用电脑工具查一下现在几点**”或“**用电脑工具算一下距离 2026-12-31 还有多少天**”，确认你的本地 MCP 服务日志收到 `tools/call` 请求，且机器人准确口头播报结果。

## 兼容社区 stdio MCP 与后续规划 {#stdio-and-roadmap}

### 当前如何接入社区 `stdio` MCP（桥接方案）

Watcher Desktop 当前仅直接连接 **Streamable HTTP**（`http://` / `https://`）端点。如果粘贴仅包含 `command` / `args` 的 `stdio` JSON 配置，桌面端会明确提示当前不支持本机 `stdio` 命令。

如果你现在就需要接入社区基于 `npx` 或 `uvx` 的 `stdio` MCP 服务，可以使用开源桥接工具在本机将其转为 Streamable HTTP 端点，再接入 Watcher Desktop：

#### 方式 A：使用 `supergateway`（Node.js / `npx`）

```bash
npx -y supergateway \
  --stdio "npx -y @modelcontextprotocol/server-everything" \
  --outputTransport streamableHttp \
  --port 8788 \
  --streamableHttpPath /mcp
```

启动后在 Watcher Desktop 中添加 `http://127.0.0.1:8788/mcp`。

#### 方式 B：使用 `mcp-proxy`（Python / `uvx`）

```bash
uvx mcp-proxy --host 127.0.0.1 --port 8788 --pass-environment -- \
  uvx mcp-server-time --local-timezone Asia/Shanghai
```

启动后以 `mcp-proxy` 终端实际打印的 Streamable HTTP 路径为准（通常为 `http://127.0.0.1:8788/mcp`），先用下文 `curl` 命令验证握手与 `tools/list` 通过，再添加到 Watcher Desktop。

::: warning 桥接第三方 `stdio` MCP 的安全与体积提醒
- 请将桥接监听限制在 `127.0.0.1`，不要暴露到局域网或公网，避免未授权访问本机文件与命令。
- 部分社区 MCP 一次会暴露几十个工具且 Schema 很庞大，容易超出机器人端 64 KiB 总目录预算或拖慢语音响应；接入前请先用 `tools/list` 检查工具数量与总字节数。
:::

::: info 规划中能力（尚未上线）
以下能力目前处于规划阶段，**当前版本尚未提供**：

- **原生受管 `stdio` MCP**：由 Watcher Desktop 直接托管本地 `npx` / `uvx` 命令进程、环境变量与启停生命周期，无需手动运行外部桥接进程。
- **本地 Tool Search 元网关**：面向接入大量工具的场景，通过本地按需检索与动态暴露工具元数据，降低全量目录对上下文和 64 KiB 传输预算的占用。
:::

## 自测脚本（curl）与常见排障 {#testing-and-troubleshooting}

在把服务接入 Watcher Desktop 前，建议先在终端用 `curl` 走一遍完整握手与调用，几秒内即可定位协议问题。

### curl 四步自测

```bash
ENDPOINT="http://127.0.0.1:8787/mcp"
# 如开启鉴权，取消下一行注释并填入实际 Token
# AUTH_HEADER="Authorization: Bearer your-token"
AUTH_HEADER="X-Watcher-Check: 1"

# 1. initialize（加 -i 查看 HTTP 状态码、Content-Type 与可选的 Mcp-Session-Id 响应头）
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

# 如果上一步响应头返回了 Mcp-Session-Id，请先填入下面变量；无状态服务可留空
SESSION_ID=""
SESSION_HEADER="X-No-Session: 1"
[ -n "$SESSION_ID" ] && SESSION_HEADER="Mcp-Session-Id: $SESSION_ID"

# 2. notifications/initialized（应返回 HTTP 2xx，例如 202 或 200）
curl -i -sS -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Mcp-Protocol-Version: 2025-11-25" \
  -H "$SESSION_HEADER" \
  -H "$AUTH_HEADER" \
  -d '{"jsonrpc": "2.0", "method": "notifications/initialized"}'

# 3. tools/list（确认每个工具都有非空 name 与对象类型 inputSchema）
curl -sS -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Mcp-Protocol-Version: 2025-11-25" \
  -H "$SESSION_HEADER" \
  -H "$AUTH_HEADER" \
  -d '{"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}'

# 4. tools/call（验证无参或有参调用能在 10 秒内返回 result）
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

通过标准：

- HTTP 状态码为 `2xx`（不能是 `301`/`302`/`307`/`308`）。
- 响应 `Content-Type` 为 `application/json` 或 `text/event-stream`。
- `initialize` 返回的 `result.protocolVersion` 属于 `2025-03-26`、`2025-06-18` 或 `2025-11-25`。
- `tools/list` 返回的 `result.tools` 非空，且每条记录都有非空 `name` 与对象 `inputSchema`。
- `tools/call` 在 10 秒内返回带 `"jsonrpc": "2.0"`、匹配 `id` 与对象 `result` 的响应。

### 常见排障表

| 现象 / 报错信息 | 常见原因 | 排查与解决方法 |
| --- | --- | --- |
| `Unsupported MCP protocol version` | 服务端 `initialize` 未返回 `protocolVersion`，或返回了不在 `2025-03-26` / `2025-06-18` / `2025-11-25` 中的旧版本 | 升级 MCP SDK 到支持 Streamable HTTP 的版本，或显式协商上述 3 个版本之一 |
| `Unsupported MCP response content type` | 服务端返回了 `text/plain`、`text/html` 或缺少 `Content-Type` | 确认命中了正确的 MCP 路由，且响应头为 `application/json` 或 `text/event-stream` |
| `MCP server returned HTTP 301 / 302 / 307 / 308` | 路径末尾斜杠差异或 HTTP→HTTPS 跳转触发了重定向；Watcher Desktop 禁用重定向 | 直接填写最终精确 URL（如补全或去掉末尾 `/`、直接使用 `https://`），或关闭服务端的自动重定向 |
| `MCP request timed out` / `MCP response timed out` | TCP 建连超过 3 秒，或单次请求耗时超过 10 秒 | 检查服务是否卡死、监听地址是否正确；长耗时操作改为 `submit_task` + `get_task` 异步模式 |
| `MCP server returned HTTP 401 / 403` | Token 缺失、过期或鉴权头格式不匹配 | 核对 Bearer Token（桌面端会自动加 `Authorization: Bearer <token>`，无需重复写 `Bearer `） |
| `Invalid MCP tool definition` 或提示未发现工具 | 工具缺少非空 `name`、`inputSchema` 不是 JSON 对象，或 `tools/list` 返回空数组 | 用 `curl` 检查 `tools/list` 原始 JSON，确保至少返回 1 个符合规范的工具 |
| `MCP response is too large` | 桌面端 ↔ 上游单消息超过 512 KB | 裁剪返回内容，改为摘要、分页或仅返回必要字段 |
| 桌面端已启用，但机器人语音里看不到任何桌面工具 | ① 未通过 Desktop Link 配对或不在同一局域网；② 本机防火墙拦截了桌面代理端口（`18787`/`18788`）；③ 工具总数 > 128、单工具 > ~5.8 KB、所有启用服务的 `tools/list` 合计超过 **64 KiB（~65 KB）**，或某条工具映射后的别名达到 **64 字符**（超过 ESP32 的 63 字符校验） | 确认机器人与电脑同网段且已配对、放行 Watcher Desktop 局域网访问；减少同时启用的工具、缩短服务名/工具名与描述，点击**同步工具**后等待 30 秒或重新进入语音对话 |
| 粘贴 JSON 提示不支持 `stdio` | JSON 中只配置了 `command`/`args`，没有 `url`/`endpoint` | 使用 `supergateway` 或 `mcp-proxy` 桥接为本地 Streamable HTTP 地址后再添加 |

## 相关文档 {#related}

- [客户端与设备](./client-and-device.md)
- [设备使用指南](../products/watcherobot/device-guide.md)
- [故障排查](../troubleshooting/index.md)
