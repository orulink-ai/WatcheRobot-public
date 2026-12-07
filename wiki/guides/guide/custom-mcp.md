---
pageClass: agent-onboarding
---

[English](../en/guide/custom-mcp.md) | 简体中文

# 自定义 MCP 开发与接入指南

WatcheRobot 出厂自带嵌入式的**AI 对话模式（AI Chat）**——设备连上 Wi-Fi 并激活后，你无需连接电脑就能直接与机器人对话。而通过 Watcher Desktop 的**自定义 MCP**能力，你可以把电脑上的脚本、笔记目录、命令行工具、私有接口或社区 **Model Context Protocol（MCP）**服务直接接入这套内置 AI 对话模式：当你在 AI 对话模式里开口提问或下指令时，机器人会自动调用这些外部工具并把结果反馈给你，无需重刷嵌入式固件，也不用自己编写整套电脑端桌面应用。

## 01 · 介绍：自定义 MCP 可以做什么 {#overview}

无论是直接启用现成的社区工具，还是自己写一段本机脚本，自定义 MCP 都能把电脑端或内网的能力直接放进 WatcheRobot 的内置 **AI 对话模式**里：

- **在 AI 对话里直接调用常用工具**：读写本机指定目录的文件与笔记、抓取网页正文、查询时间与跨时区换算、搜索 GitHub 仓库与 Issue。
- **封装个人与团队工作流**：把你的 Python / Node.js 自动化脚本、本地命令行工具、数据库查询或内部 HTTP 接口接进机器人内置 AI 对话；所有凭据都托管在操作系统的安全凭据库中，不以明文落盘。
- **无需改固件、无需写整套应用**：所有请求经由 Watcher Desktop 的本地代理与局域网加密链路转发给设备端的 AI 对话会话，不改官方出厂固件，也不用向云端提交技能审核。

::: details 查看工作原理、工具别名与 Schema 规范化细节

```text
本地自定义 MCP 服务（原生受管 stdio 子进程 或 Streamable HTTP）
    ↕  换行分隔 JSON-RPC 2.0 (stdin/stdout) 或 HTTP / HTTPS (JSON-RPC 2.0)
Watcher Desktop（AI 工具管理 + 混合 Tool Search 路由 + 局域网 TLS 代理）
    ↕  局域网加密 RPC（同区域同账号、同局域网在线自动直连）
WatcheRobot（ESP32 工具目录代理）
    ↕  机器人内置 AI 对话模式（AI Chat）
云端对话模型（直接调用高频工具，或按需检索并调用长尾工具）
```

- **工具名映射与隔离**：所有桌面工具均带 `desktop_mcp_` 前缀；内置能力与精选预设在无冲突时使用简洁单实例别名（如 `desktop_mcp_time_get_current_time`），自定义服务或冲突/超长名称映射为 `desktop_mcp_<provider>_<tool>_<6hex>`（`<provider>` 为服务名 ASCII slug，无 ASCII 字符时回退为 `custom`；若 `<tool>` 已以 `<provider>_` 开头则不重复拼接；`<6hex>` 为连接 ID 与原工具名的 **SHA-256** 前 6 位十六进制字符）。
- **描述与 Schema 规范化**：桌面端会在每条工具的 `description` 前自动添加 `[<服务名> / <原工具名>] ` 前缀，并对 `inputSchema` 做兼容性清理：移除 `$schema`、`$id`、`$comment`、`default`、`minLength`、`additionalProperties`、`propertyNames`、`unevaluatedProperties`、`patternProperties`、空 `required: []` 以及 JS 安全整数边界哨兵值 `±9007199254740991`，同时不透传 `outputSchema`、`annotations` 与 `execution`。

:::

## 02 · 使用：3 步在 Watcher Desktop 中接入 {#desktop-setup}

开始前请先按[快速开始](./getting-started.md)完成机器人开机与 Wi-Fi 配网：通过手机端 **WatcheRobot App** 给机器人扫码配网时会自动完成账号绑定；随后确保**同区域的 Watcher Desktop 与手机扫码登录同一个 WatcheRobot 账号、电脑与机器人处于同一局域网并保持在线**即可自动建立局域网加密连接，**无需将机器人切到 Desktop Link 模式或输入六位配对码**（Desktop Link 仅用于 Python SDK 或独立桌面应用）。若需使用社区预设，请确认电脑已安装 Node.js 或 uv（可在桌面端 **AI 工具**页查看运行时预检状态）。

1. **添加 MCP 服务**：打开 Watcher Desktop 的 **AI 工具**页面，按你的来源任选一种方式：
   - **最快（零代码）**：在发现列表一键安装内置社区预设，按提示填写允许访问的目录或令牌，在安全确认弹窗勾选确认即可。
   - **导入本地命令工具**：点击 **添加 MCP**，通过**粘贴 JSON 导入**粘贴标准 `mcp.json` 配置（或切换到**可视化表单**填写命令、参数与环境变量），确认安全弹窗后环境变量会自动存入系统凭据库。
   - **连接 HTTP 服务**：点击 **添加 MCP**，通过表单填写服务名称、Streamable HTTP 地址与可选的 Bearer Token，或粘贴 HTTP 格式的配置。
2. **验证、筛选并同步到机器人**：点击**验证并添加**后，桌面端会自动探测可用工具（首次通过 `npx` 或 `uvx` 拉取社区包时最长等待 **45 秒**）。添加后可在详情页按需开关单个工具或查看脱敏运行日志，最后点击**同步工具**直到顶部状态栏变为**已同步 / 已同步到云端**（机器人处于空闲状态约几秒内自动刷新连接，也可在设备端退出并重新进入 **AI 对话** 立即生效）。
3. **在 AI 对话模式中验证调用**：直接在机器人的 **AI 对话模式**里开口提问或下指令（例如询问“你现在有哪些电脑 MCP 工具？”或“用电脑工具查一下现在几点”），确认机器人能识别并在对话中实际触发工具调用返回结果。

::: details 查看 stdio 与 HTTP 的 mcp.json 配置示例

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

## 内置精选社区预设 {#curated-presets}

无需手写配置，Watcher Desktop 的 **AI 工具**页内置了 5 个常用的社区 `stdio` 预设，支持自动运行时预检与精简默认工具集：

| 预设名称 | 运行时 | 社区包 | 配置要求 | 默认启用工具数 | 默认能力定位 |
| --- | --- | --- | --- | --- | --- |
| **Filesystem** | `npx` | `@modelcontextprotocol/server-filesystem` | 必填：允许访问的本地目录 | **6 个** | 只读浏览、搜索与读取文本文件（默认关闭写入/编辑/移动等破坏性操作） |
| **Fetch** | `uvx` | `mcp-server-fetch` | 零配置，一键安装 | **1 个** | 抓取并提取网页正文（`fetch`） |
| **Memory** | `npx` | `@modelcontextprotocol/server-memory` | 零配置，一键安装 | **6 个** | 知识图谱检索、读取与增量记录（默认关闭批量删除实体/关系） |
| **Time** | `uvx` | `mcp-server-time` | 可选：IANA 时区（如 `Asia/Shanghai`） | **2 个** | 查询指定时区当前时间与跨时区换算（`get_current_time`、`convert_time`） |
| **GitHub** | `npx` | `@modelcontextprotocol/server-github` | 必填：个人访问令牌（存入 OS Keychain 的 `GITHUB_PERSONAL_ACCESS_TOKEN`） | **7 个** | 仓库搜索、文件读取、Issue 与 PR 查询/提单（默认关闭推送/合并/建库等高风险动作） |

5 个预设全部开启时默认共启用 **22 个**高频工具，已超过 **20 个**工具直出阈值，因此会自动切入**混合 Tool Search 路由**（最多 **12 个**高频置顶工具支持 1 步直调，其余长尾工具通过 `desktop_mcp_search_tools` 与 `desktop_mcp_invoke_tool` 本地检索并调用）。若希望所有已启用工具全部保持 1 步直出，可将同时启用的工具总数控制在 **≤ 20 个**（且目录 **≤ 48 KiB**）；你随时可以在每个预设的详情页按需开关单个工具，点击一键安装后仍会弹出安全确认框展示完整命令与环境变量键名。

## 03 · 开发：用 AI Skill 辅助开发，或手动编写 {#quickstart}

把下面这句提示词复制给你的 AI 编程工具（如 Codex、Claude Code 或 TRAE），它会按 WatcheRobot 规范帮你编写服务、完成本地协议自检，并输出可直接导入的 `mcp.json` 配置：

<McpPrompt />

::: details 下载失败怎么办
[下载自定义 MCP Skill 完整压缩包](/downloads/watche-custom-mcp.zip)，解压后把本地 `watche-custom-mcp` 文件夹交给 AI，让它读取其中的 `SKILL.md` 与 `references` 参考目录。

也可以<a href="/downloads/watche-custom-mcp/SKILL.md" download>查看 SKILL.md</a>，但单个文件不包含完整模板与协议细节，无法替代完整压缩包。
:::

如果你想手动从零编写，本地脚本建议优先使用原生受管 `stdio`（由桌面端按需懒启动，无需管理端口），常驻后台或多人共享则使用 Streamable HTTP。展开下方任意起步模板即可直接运行：

::: details 方式一：Python 零依赖原生 stdio 示例（推荐本机脚本）

本示例仅使用 Python 3 标准库（无需 `pip install`），通过 `stdin`/`stdout` 传输换行分隔 JSON-RPC 2.0，所有日志严格写入 `stderr`。保存为 `watcher_stdio_mcp.py`：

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
    {
        "name": "days_until",
        "description": "计算今天距离指定日期的天数。target_date 为 YYYY-MM-DD 格式；event_name 为事件名，默认“目标日期”。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "target_date": {"type": "string", "description": "目标日期，格式 YYYY-MM-DD"},
                "event_name": {"type": "string", "description": "事件名称，默认“目标日期”"},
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
        text = f"当前电脑时间是 {now.strftime('%Y-%m-%d %H:%M:%S')}（UTC{now.strftime('%z')}）。"
        return {"content": [{"type": "text", "text": text}]}
    if name == "days_until":
        raw_date = str(args.get("target_date", "")).strip()
        event_name = str(args.get("event_name") or "目标日期").strip()
        try:
            target = datetime.strptime(raw_date, "%Y-%m-%d").date()
        except ValueError:
            return {"isError": True, "content": [{"type": "text", "text": "日期格式无效，请提供 YYYY-MM-DD。"}]}
        delta = (target - datetime.now().astimezone().date()).days
        msg = (
            f"距离{event_name}（{raw_date}）还有 {delta} 天。"
            if delta > 0
            else (f"今天就是{event_name}（{raw_date}）。" if delta == 0 else f"{event_name}（{raw_date}）已过去 {-delta} 天。")
        )
        return {"content": [{"type": "text", "text": msg}]}
    return {"isError": True, "content": [{"type": "text", "text": f"未知工具：{name}"}]}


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

::: details 方式二：TypeScript / Node.js 零依赖原生 stdio 示例

可直接由 Node.js（≥ 18）运行，无需额外依赖（也可替换为 `@modelcontextprotocol/sdk` 的 `McpServer` + `StdioServerTransport`）。保存为 `watcher_stdio_mcp.mjs`：

```js
import readline from "node:readline";

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const TOOLS = [
  {
    name: "get_local_time",
    description: "查询电脑当前本地时间。用户问现在几点时调用，无需参数。",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ping_service",
    description: "检查指定本地服务名称的状态。service_name 为服务名，例如 api 或 worker。",
    inputSchema: {
      type: "object",
      properties: { service_name: { type: "string", description: "要检查的服务名，例如 api 或 worker" } },
      required: ["service_name"],
    },
  },
];

// 严禁使用 console.log()；所有调试信息必须输出到 stderr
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
      send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `当前电脑时间是 ${new Date().toLocaleString("zh-CN", { hour12: false })}。` }] } });
    } else if (name === "ping_service") {
      send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `服务 ${args.service_name || "default"} 运行正常。` }] } });
    } else {
      send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: `未知工具：${name}` }] } });
    }
  } else {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
  }
});
```

:::

::: details 方式三：Python Streamable HTTP 示例（官方 mcp SDK / FastMCP）

需要常驻后台、团队内网共享或统一鉴权时，推荐使用官方 Python `mcp` SDK（`1.8.0` 及以上）的 `FastMCP`：

```bash
pip install "mcp>=1.8.0"
```

保存为 `watcher_demo_mcp.py` 并运行 `python watcher_demo_mcp.py`：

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

如需 Bearer Token 鉴权，可将 `mcp.streamable_http_app()` 挂载到 ASGI 中间件或 Starlette / FastAPI 中，以恒定时间比对 `Authorization: Bearer <token>` 请求头（在 `lifespan` 中调用 `mcp.session_manager.run()`，并确保路由不触发 `307` 斜杠重定向）。

:::

::: details 方式四：TypeScript / Node.js Streamable HTTP 示例（@modelcontextprotocol/sdk）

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
  if (!ALLOWED_HOSTS.has(req.header("host") ?? "")) {
    res.status(403).json({ error: "forbidden host" });
    return;
  }
  if (!isAuthorized(req.header("authorization"))) {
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

app.listen(PORT, HOST, () => {
  console.log(`MCP server listening on http://${HOST}:${PORT}/mcp`);
  if (!API_TOKEN) {
    console.warn("WARNING: MCP_BEARER_TOKEN is unset; set it before exposing outside localhost.");
  }
});
```

接入要点：无状态模式（`sessionIdGenerator: undefined`）需在每次 `POST /mcp` 请求新建 `transport` 与 `server`；有状态模式需返回 `Mcp-Session-Id` 并支持 `DELETE /mcp`（或返回 `405`）。开启 `enableJsonResponse: true` 最便于用 `curl` 调试；参数默认值请写入 `.describe(...)`，因为桌面端转发时会剥离 `inputSchema` 中的 `default` 字段。部署在反向代理后或绑定非回环地址时，务必设置 `MCP_BEARER_TOKEN`（非回环绑定未配置时会拒绝启动）并按实际访问域名配置 `MCP_ALLOWED_HOSTS`。

:::

## 工具设计建议 {#best-practices}

机器人通过局域网代理与云端模型调用本地工具，链路存在超时和载荷限制，设计工具时建议注意：

- **工具名简短清晰**：使用简短英文下划线命名（如获取状态、检索笔记），避开与内置能力（feishu、netease、obsidian、codex）重名；保持服务英文名（`<provider>`）与工具名（`<tool>`）合计 **≤ 43 个字符**（映射别名 ≤ 63 字符），以同时兼容国内版（JoyInside）与海外版（Xiaozhi）固件并保持混合模式置顶直出资格。
- **把触发意图和默认值写进描述**：在工具和参数说明里写清什么时候该调用、返回什么内容以及参数格式示例与默认值。
- **参数结构尽量扁平，日志只写错误流**：优先使用单层字符串、整数、布尔或枚举参数；编写本地命令服务时，绝不向标准输出打印普通日志，所有调试输出都要写入 `stderr`。
- **长耗时操作改成异步提交再查询**：单次调用在十秒左右就会超时，构建、慢查询或抓取任务建议先返回一个任务编号，再提供另一个查询进度的工具。
- **返回精炼文本或轻量结构，聚焦高频工具**：单次返回保持精炼且远低于硬件 **64 KiB** 上限，不要返回图片二进制、整页 HTML 或大段原始日志；每个服务聚焦三到十个高频工具，若希望所有已启用工具都走 1 步直出而非混合检索，请将日常启用总数控制在 **≤ 20 个**（且目录 **≤ 48 KiB**）。

## 04 · 上传接入与分享给他人 {#publish-and-share}

自定义 MCP **不需要**像桌面应用或固件那样打包上传到应用商店，目前 [WatcheRobot 应用与固件广场](./marketplace.md) 仅收录桌面 Python 应用与 ESP32-S3 固件，没有单独的 MCP 商店列表或提交命令。日常导入与分享分为两种方式：

- **给自己电脑上的机器人用**：把写好的配置导入 Watcher Desktop 的 **AI 工具**页并同步即可；配置改动后点击刷新和同步工具，登录同一 WatcheRobot 账号且同局域网在线的机器人就会自动拿到最新工具目录（无需 Desktop Link 配对）。
- **分享给团队成员或开源社区**：
  1. **发布到 npm 或 PyPI**：把你的 MCP 打包成标准包，别人只需复制一条基于 `npx` 或 `uvx` 的配置粘贴进 Watcher Desktop 就能直接拉起运行。
  2. **部署共享的 HTTP 端点**：把 Streamable HTTP 服务部署在团队内网或云端服务器，前置 HTTPS 与访问令牌鉴权，将服务地址和令牌发给队友填入 Watcher Desktop。
  3. **开源代码仓库**：在仓库 README 中写明运行环境与一条脱敏后的标准配置片段，切勿把个人令牌或本地绝对路径提交进仓库。

## 05 · 进阶参考：大型工具集与混合 Tool Search 路由 {#tool-search-routing}

当同时启用大量社区或自定义 MCP 工具时，Watcher Desktop 会自动在直出与**混合 Tool Search 路由**之间切换，无需手动配置：

| 路由模式 | 自动触发条件 | 下发给机器人的工具形态 | 工具调用方式 |
| --- | --- | --- | --- |
| **直出模式（Direct）** | 已启用工具 **≤ 20 个** **且** 目录总字节 **≤ 48 KiB** | 全部已启用工具直接同步到机器人 | 1 步直调，延迟最低 |
| **混合模式（Hybrid）** | 已启用工具 **> 20 个** **或** 目录总字节 **> 48 KiB** | 最多 **12 个**高频置顶直出工具 + 2 个本地元网关工具（`desktop_mcp_search_tools`、`desktop_mcp_invoke_tool`），总线上目录硬控在 **≤ 48 KiB** 内（远低于 ESP32 **64 KiB** 上限） | 高频置顶工具 1 步直调；其余长尾工具 2 步完成（先检索再调用） |

- **本地 BM25 检索**：长尾工具由模型先调用 `desktop_mcp_search_tools`（支持中英文关键词、服务名或 `*` 浏览，默认最多返回 5 条、上限 8 条精简 Schema），再用 `desktop_mcp_invoke_tool` 传入精确 `tool_name` 执行。
- **模糊候选自愈与安全闭环**：若 `desktop_mcp_invoke_tool` 传入拼写误差的工具名，桌面端会返回最多 **3 个**模糊候选名供模型同轮自愈；两个元工具均受原有 `stdio` SHA-256 指纹校验、OS Keychain 与审计日志约束，并禁止递归调用。

## 协议与安全规范（参考） {#protocol-contract}

自建网关或遇到连接校验错误时，可展开下方对应传输与硬件规范核对：

::: details Streamable HTTP 协议契约

| 项目 | 硬性要求 / 上限 | 说明 |
| --- | --- | --- |
| 传输协议与 URL | `http://` 或 `https://`（MCP Streamable HTTP） | 必须含有效主机名；**禁止** URL 内嵌 `user:pass@host` 或 `#fragment` |
| 支持的协议版本 | `2025-03-26`、`2025-06-18`、`2025-11-25` | 优先请求 `2025-11-25` 并附带 `Mcp-Protocol-Version` 头；HTTP 不接受 `2024-11-05` |
| 必选 JSON-RPC 方法 | `initialize`、`notifications/initialized`、`tools/list`、`tools/call` | `tools/list` 支持 `nextCursor` 分页（最多 32 页，禁止重复游标） |
| 可选终止方法 | HTTP `DELETE` | 仅当服务端返回 `Mcp-Session-Id` 时，会话结束发送 `DELETE`（2 秒超时，HTTP `405` 安全忽略） |
| 鉴权方式 | 无鉴权，或 `Authorization: Bearer <token>` | 桌面端自动添加 `Bearer ` 前缀 |
| 请求 / 响应 `Content-Type` | 请求发 `application/json`；响应必须是 `application/json` 或 `text/event-stream` | 请求带 `Accept: application/json, text/event-stream`；SSE 需通过 `data:` 帧返回匹配 `id` 的结果 |
| 连接与请求超时 | 建连 **3 秒** / 单次上游请求 **10 秒** | 不自动重试；桌面端局域网 RPC 总超时 15 秒，ESP32 端单次局域网 RPC 超时 16 秒 |
| 重定向与本机代理 | **禁用重定向**；回环地址自动绕过系统代理 | `301`/`302`/`307`/`308` 直接报错；`localhost`、`127.0.0.1`、`[::1]` 强制 `no_proxy` |
| 单消息体积上限 | **512 KB**（`524,288` 字节） | 请求或响应超限会被桌面端直接拒绝 |

:::

::: details 原生受管 stdio 生命周期与安全护栏

| 项目 | 硬性要求 / 托管行为 | 说明 |
| --- | --- | --- |
| 线协议与流分离 | UTF-8 换行分隔 JSON-RPC 2.0（`stdin` / `stdout`） | **`stdout` 严禁输出非 JSON 日志**；所有诊断日志必须写入 `stderr` |
| 支持的协议版本 | `2024-11-05`、`2025-03-26`、`2025-06-18`、`2025-11-25` | 优先协商 `2025-11-25`，向下兼容 `2024-11-05` |
| 必选方法与双向心跳 | `initialize`、`notifications/initialized`、`tools/list`、`tools/call` | 自动回复服务端 `ping`（`{}`），未知请求返回 `-32601` |
| `mcp.json` 导入格式 | `mcpServers`、`servers`、单服务包装对象或直接对象 | 支持 `command`、`args`、`env` |
| 进程生命周期 | **按需懒启动** + 温进程复用 + **300 秒**空闲自动回收 | 启动与日常同步 0 常驻进程；连续崩溃触发 **1 秒 → 30 秒**指数退避 |
| 超时预算 | 首次探测 **45 秒** / 刷新 **30 秒** / 工具调用 **12 秒** | 45 秒探测可容纳首次 `npx`/`uvx` 拉包；工具调用本身建议控制在 **10 秒以内** |
| 单消息与 `stderr` 诊断 | 单帧上限 **512 KB**；保留最近 **20 行**脱敏 `stderr` | 环境变量中长度 ≥ 4 的敏感值在 `stderr` 中自动替换为 `[redacted]` |
| 进程树清理 | Windows Job Object / macOS 与 Linux 独立进程组 | 禁用、删除、超时或退出桌面应用时自动清理整棵子进程树 |

- **首次运行显式授权与 SHA-256 指纹校验**：启动任何本地进程前均需用户在确认弹窗核对完整 `command`、`args` 与环境变量键名；桌面端对规范化 `(command, args, sorted_env_keys)` 计算 **SHA-256** 指纹并在每次启动前校验，防止配置被篡改。
- **OS Keychain 凭据上限**：最多 **32** 项、单值 UTF-8 **≤ 1,024 字节**、凭据总 JSON **≤ 2,048 字节**。
- **直接派生与危险环境变量黑名单**：不经过 Shell 拼接直接派生可执行文件，并拒绝注入 `LD_*`、`DYLD_*`、`BASH_FUNC_*` 前缀以及 `PATH`、`PATHEXT`、`COMSPEC`、`SYSTEMROOT`、`WINDIR`、`IFS`、`ENV`、`BASH_ENV`、`SHELLOPTS`、`BASHOPTS`、`ZDOTDIR`、`PROMPT_COMMAND`、`CDPATH`、`NODE_OPTIONS`、`NODE_REPL_EXTERNAL_MODULE`、`BUN_OPTIONS`、`PYTHONSTARTUP`、`PYTHONPATH`、`PYTHONHOME`、`PYTHONINSPECT`、`PYTHONBREAKPOINT`、`BROWSER`、`PERL5OPT`、`PERL5LIB`、`RUBYOPT`、`RUBYLIB`、`JAVA_TOOL_OPTIONS`、`_JAVA_OPTIONS`、`JDK_JAVA_OPTIONS`、`DOTNET_STARTUP_HOOKS`、`COR_*`/`CORECLR_*`、`GIT_SSH_COMMAND`/`GIT_EXEC_PATH`/`GIT_TEMPLATE_DIR`/`GIT_CONFIG_PARAMETERS`、`SSH_ASKPASS`、`SUDO_ASKPASS`。

:::

::: details 机器人端（ESP32）共享硬件预算与固件版本差异

| 项目 | 硬件 / 同步预算 | 说明（国内版 JoyInside 与海外版 Xiaozhi 差异） |
| --- | --- | --- |
| 单次局域网 RPC 硬上限 | **64 KiB**（`65,536` 字节） | 国内版与海外版固件共享的 `tools/list` 目录响应与单次 `tools/call` 返回上限 |
| 单条工具规范化体积 | **≤ 5,984 字节**（跨区域推荐与混合置顶门槛） | **国内版（JoyInside）**：分页软目标 `6,144` 字节，单条超过 `5,984` 字节时只要整页响应 **≤ 64 KiB** 仍会**单独成页**下发；**海外版（小智 / Xiaozhi / Global）**：强校验 **≤ 5,984 字节**，直出模式下超限条目会导致海外设备端代理在该会话内静默忽略桌面工具目录（不影响机器人内置能力），混合模式下桌面端会跳过超限条目的置顶直出并保留 `desktop_mcp_search_tools` / `desktop_mcp_invoke_tool` 检索调用 |
| 工具总数与直出阈值 | 直出 **≤ 20 个**（且目录 **≤ 48 KiB**）；海外版硬上限 **128 个** | **> 20 个工具**或 **> 48 KiB** 时自动切换为**混合 Tool Search 路由**（最多 **12 个**高频置顶直出工具 + 本地检索与调用） |
| 别名长度限制 | 桌面端截断上限 **64 字符**；海外版（Xiaozhi）校验 **≤ 63 字符** | **国内版（JoyInside）**无 63 字符别名上限；建议保持 `<provider>` + `<tool>` 合计 **≤ 43 字符**（别名 ≤ 63 字符），同时兼容国内与海外固件并保留混合置顶直出资格 |

1. HTTP 模式下禁止跟随重定向：若服务端把 `/mcp` 重定向到 `/mcp/`，请直接填写 `/mcp/` 或关闭斜杠重定向。
2. `tools/list` 返回的每个工具对象必须包含**非空字符串 `name`** 与**JSON 对象 `inputSchema`**，且至少暴露 1 个合法工具。

:::

## 可选：将本地 stdio 桥接为 HTTP {#http-bridging}

::: tip 本机使用无需外部桥接
Watcher Desktop 已原生托管本地 `stdio` MCP 进程与 `mcp.json`，**在本机使用 `npx` / `uvx` / Python / Node.js `stdio` MCP 时，不需要再手动启动 `supergateway` 或 `mcp-proxy`**。
:::

仅当你希望把某台独立服务器或容器里的 `stdio` MCP 暴露成 Streamable HTTP 端点供多台客户端复用时，才可使用开源桥接工具：

- **`supergateway`（Node.js / `npx`）**：

```bash
npx -y supergateway \
  --stdio "npx -y @modelcontextprotocol/server-everything" \
  --outputTransport streamableHttp \
  --port 8788 \
  --streamableHttpPath /mcp
```

- **`mcp-proxy`（Python / `uvx`）**：

```bash
uvx mcp-proxy --host 127.0.0.1 --port 8788 -- \
  uvx mcp-server-time --local-timezone Asia/Shanghai
```

::: warning 桥接服务的网络安全提醒
若对外暴露 HTTP 桥接端口，请前置反向代理并开启 HTTPS 与 Bearer Token 鉴权；本机调试请限制绑定 `127.0.0.1`。不要透传整个 Shell 环境变量，如有需要请仅显式传入必需的单个变量（`-e KEY=VALUE`），也不要在公共 Wi-Fi 或共享局域网暴露未鉴权的桥接端口（如 `supergateway`）。
:::

## 本地调试与排障 {#testing-and-troubleshooting}

::: details 1. 原生 stdio 本地快速自测命令

向 `stdio` 服务依次发送 4 条 JSON-RPC 2.0 帧，确认 `stdout` 仅输出 3 行合法 JSON（对应 `id` 为 `1`、`2`、`3`），所有诊断均输出到 `stderr`：

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"stdio-check","version":"1.0.0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_local_time","arguments":{}}}' \
  | python -u /path/to/watcher_stdio_mcp.py
```

:::

::: details 2. Streamable HTTP 四步 curl 自测命令

确认 HTTP 状态为 `2xx`（非 `301`/`302`/`307`/`308`）、`Content-Type` 为 `application/json` 或 `text/event-stream`，且 `tools/call` 在 10 秒内返回匹配 `id` 的 `result`：

```bash
ENDPOINT="http://127.0.0.1:8787/mcp"
# 如开启鉴权，取消下一行注释并填入实际 Token
# AUTH_HEADER="Authorization: Bearer your-token"
AUTH_HEADER="X-Watcher-Check: 1"

# 1. initialize（加 -i 查看状态码、Content-Type 与可选的 Mcp-Session-Id）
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

### 常见排障表

| 现象 / 报错信息 | 常见原因 | 排查与解决方法 |
| --- | --- | --- |
| `Unsupported MCP protocol version` / `stdio_unsupported_protocol` | 服务端返回的 `protocolVersion` 不在允许范围内（HTTP 仅接受 `2025-03-26` / `2025-06-18` / `2025-11-25`；`stdio` 额外支持 `2024-11-05`） | 升级 MCP SDK 或在 `initialize` 中显式协商受支持版本 |
| `stdio_command_not_found` | `command`（如 `npx`、`uvx`、`python`、`node`）不在系统或桌面 `PATH` 中 | 安装对应运行时并重启 Watcher Desktop，或填写可执行文件绝对路径 |
| `stdio_forbidden_env_key` | 环境变量包含被拦截的安全敏感键（如 `PATH`、`NODE_OPTIONS`、`PYTHONPATH`、`LD_*`、`DYLD_*`、`BASH_FUNC_*`） | 移除受限变量，改用命令行参数或业务专用环境变量名 |
| `stdio_consent_required` / `stdio_command_unapproved` | 尚未勾选首次运行安全确认，或命令/参数/环境变量键名与 SHA-256 指纹不一致 | 在安全确认弹窗核对后重新授权，或删除后重新添加该连接 |
| `stdio_crash_backoff` / `stdio_handshake_failed` | 子进程启动后立即崩溃，或向 `stdout` 打印了非 JSON 日志 | 在详情页查看最近脱敏 `stderr` 诊断；确保所有日志写入 `stderr` |
| `Unsupported MCP response content type` | HTTP 服务端返回了 `text/plain`、`text/html` 或缺少 `Content-Type` | 确认命中正确的 MCP 路由，且响应头为 `application/json` 或 `text/event-stream` |
| `MCP server returned HTTP 301 / 302 / 307 / 308` | 路径末尾斜杠差异或 HTTP→HTTPS 跳转触发了重定向 | 直接填写最终精确 URL（如补全或去掉 `/`），或关闭服务端自动重定向 |
| `MCP request timed out` / `MCP response timed out` / `stdio_probe_timeout` | HTTP 建连 > 3 秒或请求 > 10 秒；`stdio` 探测 > 45 秒或调用 > 12 秒 | 检查服务可达性或首次拉包网络；慢任务改为 `submit_task` + `get_task` 异步模式 |
| `MCP server returned HTTP 401 / 403` | Token 缺失、过期或鉴权头格式不匹配 | 核对 Bearer Token（桌面端会自动加 `Authorization: Bearer <token>`，无需重复写 `Bearer `） |
| `Invalid MCP tool definition` 或 `mcp_no_tools` | 工具缺少非空 `name`、`inputSchema` 不是 JSON 对象，或 `tools/list` 返回空数组 | 用自测命令检查 `tools/list` 原始 JSON，确保至少返回 1 个合法工具 |
| `MCP response is too large` | 桌面端 ↔ 上游单消息超过 **512 KB**，或返回给机器人的结果超过 **64 KiB** | 裁剪返回内容，改为精炼文本摘要或仅保留关键字段 |
| 桌面端已启用，但机器人端看不到或调用不到工具 | ① 同区域 Watcher Desktop 与手机扫码绑定的机器人未登录同一 WatcheRobot 账号、未处同一局域网在线或防火墙拦截局域网 RPC（无需 Desktop Link 配对）；② 海外版（Xiaozhi）固件下，直出模式遇到单工具 > `5,984` 字节或别名 > `63` 字符会静默忽略桌面目录，混合模式下超限项不置顶但仍可通过检索调用（国内版 JoyInside 超 `5,984` 字节只要 ≤ `64 KiB` 会单独成页）；③ 启用工具 > 20 个或目录 > 48 KiB 已自动切入混合路由 | 核对同区域同账号、同局域网在线与防火墙放行（无需进入 Desktop Link）；将 `<provider>` + `<tool>` 控制在 **≤ 43 字符**且单条 **≤ 5,984 字节**以兼容两版固件并参与置顶；在混合模式下可在对话中提及服务名或意图触发 `desktop_mcp_search_tools`，或点击**同步工具**后等待 / 重进 **AI 对话模式** |

## 相关文档 {#related}

- [开发方式总览](./develop.md)
- [应用与固件广场上传指南](./marketplace.md)
- [快速开始](./getting-started.md)
- [设备使用指南](../products/watcherobot/device-guide.md)
- [故障排查](../troubleshooting/index.md)
