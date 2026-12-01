[English](../en/guide/custom-mcp.md) | 简体中文

# 自定义 MCP 开发与接入指南

通过 Watcher Desktop 的**自定义 MCP**能力，你可以把电脑上的脚本、本地命令行工具、内部接口、知识库或社区 MCP 服务，以标准 **MCP（Model Context Protocol）Streamable HTTP** 或**原生受管 `stdio`（`mcp.json`）**方式直接接入已配对的 WatcheRobot。机器人会在云端语音对话中自动发现并按需调用这些工具，无需修改云端后台技能，也不需要改写 ESP32 固件。

Watcher Desktop 同时内置了 **5 个精选社区 `stdio` MCP 预设**（Filesystem、Fetch、Memory、Time、GitHub，自动检测 `npx`/`uvx` 运行时）以及**高频直出 + 本地 Tool Search 混合路由网关**（工具超过 20 个或目录超过 48 KiB 时自动启用，始终守住 ESP32 64 KiB 传输预算）。

## 概述与工作原理 {#overview}

无论是本地 `stdio` 子进程还是 Streamable HTTP 服务，所有自定义 MCP 请求均经由本地 Watcher Desktop 安全代理与局域网加密链路完成：

```text
本地自定义 MCP 服务（原生受管 stdio 子进程 或 Streamable HTTP）
    ↕  换行分隔 JSON-RPC 2.0 (stdin/stdout) 或 HTTP / HTTPS (JSON-RPC 2.0)
Watcher Desktop（AI 工具管理 + 混合 Tool Search 路由 + 局域网 TLS 代理）
    ↕  局域网加密 RPC（已通过 Desktop Link 配对）
WatcheRobot（ESP32 工具目录代理）
    ↕  云端语音会话
云端语音模型（直接调用高频工具，或按需检索并调用长尾工具）
```

关键机制说明：

- **零云端后台改动**：云端语音对话直接通过机器人的通用桌面工具能力发现并调用你的工具，无需向云端提交技能定义或插件审核。
- **双传输原生支持**：同时支持**原生受管 `stdio`**（直接导入标准 `mcp.json` 或表单填写命令，由桌面端托管子进程生命周期与安全隔离）和 **Streamable HTTP**（连接本机或团队内网常驻服务）。
- **工具名映射与隔离**：Watcher Desktop 会为每个已启用的桌面工具生成 `desktop_mcp_` 前缀的全局唯一别名。内置能力与精选 `stdio` 预设在无命名冲突时使用简洁单实例别名（如 `desktop_mcp_time_get_current_time`）；自定义 HTTP / `stdio` 服务或发生命名冲突/超长时，别名格式为 `desktop_mcp_<provider>_<tool>_<6hex>`（`<provider>` 来自服务名的 ASCII slug，若不含 ASCII 字符则回退为 `custom`；若 `<tool>` 已以 `<provider>_` 开头则不重复拼接；`<6hex>` 为连接 ID 与原工具名的 SHA-256 前 6 位十六进制字符）。
- **描述与 Schema 规范化**：桌面端会在每条工具的 `description` 前自动添加 `[<服务名> / <原工具名>] ` 前缀，并对 `inputSchema` 做兼容性清理（移除 `$schema`、`$id`、`$comment`、`default`、`minLength`、`additionalProperties`、`propertyNames`、`unevaluatedProperties`、`patternProperties`、空 `required: []` 以及 JS 安全整数边界哨兵值 `±9007199254740991`；同时不透传 `outputSchema`、`annotations` 与 `execution`）。
- **凭据本地托管**：无论是 HTTP Bearer Token 还是 `stdio` 环境变量值，Watcher Desktop 均写入操作系统凭据库（Keychain / Credential Manager），绝不以明文保存在本地配置文件中。

## 协议与接入规范 {#protocol-contract}

### Streamable HTTP 契约

接入任何自研 HTTP MCP 服务或远端网关前，请核对以下硬性要求：

| 项目 | 硬性要求 / 上限 | 说明 |
| --- | --- | --- |
| 传输协议与 URL | `http://` 或 `https://`（MCP Streamable HTTP） | 必须含有效主机名；**禁止** URL 内嵌用户名/密码（`user:pass@host`）或 `#fragment` |
| 支持的协议版本 | `2025-03-26`、`2025-06-18`、`2025-11-25` | 桌面端在 `initialize` 中优先请求 `2025-11-25`，后续请求自动附加 `Mcp-Protocol-Version` 头；HTTP 不接受 `2024-11-05` |
| 必选 JSON-RPC 方法 | `initialize`、`notifications/initialized`、`tools/list`、`tools/call` | `tools/list` 支持 `nextCursor` 分页（最多 32 页，禁止重复游标） |
| 可选终止方法 | HTTP `DELETE` | 仅当服务端在 `initialize` 返回 `Mcp-Session-Id` 时，会话结束会发 `DELETE`（2 秒超时，HTTP `405` 安全忽略） |
| 鉴权方式 | 无鉴权，或 `Authorization: Bearer <token>` | 桌面端自动添加 `Bearer ` 前缀并在每个请求中携带 |
| 请求 / 响应 `Content-Type` | 请求发 `application/json`；响应必须是 `application/json` 或 `text/event-stream` | 请求同时带 `Accept: application/json, text/event-stream`；SSE 响应需通过 `data:` 帧返回匹配 `id` 的 JSON-RPC 结果 |
| 连接与请求超时 | 建连 **3 秒** / 单次上游请求 **10 秒** | 不自动重试；桌面端局域网 RPC 总超时 15 秒，ESP32 端单次局域网 RPC 超时 16 秒 |
| HTTP 重定向与本机代理 | **禁用重定向**；回环地址自动绕过系统代理 | `301`/`302`/`307`/`308` 会直接报错；访问 `localhost`、`127.0.0.1`、`[::1]` 时强制 `no_proxy` |
| 单消息体积上限 | **512 KB**（`524,288` 字节） | 请求或响应超过上限会被桌面端直接拒绝 |

### 原生受管 `stdio` 与 `mcp.json` 契约

Watcher Desktop 内置 `stdio` 进程托管器，可直接启动并管理本地 `python`、`node`、`npx`、`uvx` 或独立可执行文件：

| 项目 | 硬性要求 / 托管行为 | 说明 |
| --- | --- | --- |
| 线协议与流分离 | UTF-8 换行分隔 JSON-RPC 2.0（`stdin` / `stdout`） | **`stdout` 严禁输出非 JSON 日志或启动横幅**；所有诊断日志必须写入 `stderr` |
| 支持的协议版本 | `2024-11-05`、`2025-03-26`、`2025-06-18`、`2025-11-25` | 桌面端优先协商 `2025-11-25`，同时向下兼容社区常见的 `2024-11-05` 服务 |
| 必选方法与双向心跳 | `initialize`、`notifications/initialized`、`tools/list`、`tools/call` | 桌面端自动回复服务端发起的 `ping`（返回 `{}`），对未知服务端请求返回 `-32601` |
| `mcp.json` 导入格式 | 支持 `mcpServers`、`servers`、单服务包装对象或直接对象 | 支持 `command`、`args`、`env` 字段，也可在可视化 `stdio` 表单中逐项录入 |
| 进程生命周期 | **按需懒启动** + 温进程复用 + **300 秒**空闲自动回收 | 应用启动与日常目录同步不预起子进程（0 常驻开销）；连续崩溃触发 **1 秒 → 30 秒**指数退避 |
| 超时预算 | 首次探测 **45 秒** / 刷新 **30 秒** / 工具调用 **12 秒** | 45 秒探测超时可容纳首次 `npx`/`uvx` 拉取社区包；工具调用本身仍建议控制在 **10 秒以内** |
| 单消息与 `stderr` 诊断 | 单帧上限 **512 KB**；保留最近 **20 行**脱敏 `stderr` | 环境变量中长度 ≥ 4 的敏感值在 `stderr` 诊断中自动替换为 `[redacted]` |
| 进程树清理 | Windows Job Object / macOS 与 Linux 独立进程组 | 禁用、删除、超时或退出桌面应用时自动清理整棵子进程树，避免残留孤儿进程 |

#### 原生 `stdio` 安全护栏

为了防止本地命令注入或配置被篡改，Watcher Desktop 对所有 `stdio` 连接强制执行以下安全边界：

- **首次运行显式授权**：无论来自精选预设、粘贴 `mcp.json` 还是表单填写，在真正启动任何本地进程之前，桌面端都会弹出安全确认视图，明确展示完整 `command`、`args` 以及传入的环境变量键名，必须经用户勾选确认后才会探测并保存。
- **SHA-256 命令指纹校验**：桌面端对规范化后的 `(command, args, sorted_env_keys)` 计算域分离 **SHA-256** 指纹，并在每次启动子进程前做常量时间校验，防止磁盘配置被外部篡改后静默执行其他命令。
- **OS Keychain 凭据托管**：本地配置文件仅记录排序后的环境变量键名，绝不落盘明文值；真实环境变量键值对写入操作系统凭据库（最多 **32** 项、单值 UTF-8 **≤ 1,024 字节**、凭据总 JSON **≤ 2,048 字节**）。
- **直接派生与危险环境变量黑名单**：桌面端直接解析并派生目标可执行文件，不经过 Shell 拼接；并拒绝注入可能劫持动态链接器、解释器或 Shell 的危险环境变量，包括 `LD_*`、`DYLD_*`、`BASH_FUNC_*` 前缀，以及 `PATH`、`PATHEXT`、`COMSPEC`、`SYSTEMROOT`、`WINDIR`、`IFS`、`ENV`、`BASH_ENV`、`SHELLOPTS`、`BASHOPTS`、`ZDOTDIR`、`PROMPT_COMMAND`、`CDPATH`、`NODE_OPTIONS`、`NODE_REPL_EXTERNAL_MODULE`、`BUN_OPTIONS`、`PYTHONSTARTUP`、`PYTHONPATH`、`PYTHONHOME`、`PYTHONINSPECT`、`PYTHONBREAKPOINT`、`BROWSER`、`PERL5OPT`、`PERL5LIB`、`RUBYOPT`、`RUBYLIB`、`JAVA_TOOL_OPTIONS`、`_JAVA_OPTIONS`、`JDK_JAVA_OPTIONS`、`DOTNET_STARTUP_HOOKS`、`COR_*`/`CORECLR_*` 探针变量、`GIT_SSH_COMMAND`/`GIT_EXEC_PATH`/`GIT_TEMPLATE_DIR`/`GIT_CONFIG_PARAMETERS`、`SSH_ASKPASS`、`SUDO_ASKPASS`。

### 机器人端（ESP32）共享预算

无论是 HTTP 还是 `stdio` 服务，同步到 WatcheRobot 时都共享以下硬件预算：

| 项目 | 硬件 / 语音上限 | 说明 |
| --- | --- | --- |
| 单次局域网 RPC 预算 | **64 KiB**（`65,536` 字节，约 65 KB） | 覆盖发往机器人的整张 `tools/list` 目录响应以及单次 `tools/call` 返回结果 |
| 单条工具规范化体积 | **≤ 5,984 字节**（约 5.8 KB） | 任一工具序列化后超限都会导致机器人拒收目录 |
| 工具总数与语音推荐预算 | 硬件上限 **128 个**；语音直出推荐 **≤ 25 个** | 超过 **20 个工具**或 **48 KiB** 时自动切换为混合 Tool Search 路由（见下文） |
| 别名长度限制 | 桌面端截断上限 **64 字符**；ESP32 校验上限 **63 字符** | 建议保持 `<provider>` 与 `<tool>` 合计 **≤ 43 字符**，避免截断到 64 字符触发 ESP32 拒收 |

::: warning 注意路径精确性与 `tools/list` 格式
1. HTTP 模式下禁止跟随重定向：若服务端把 `/mcp` 重定向到 `/mcp/`，请直接填写 `/mcp/` 或关闭斜杠重定向。
2. `tools/list` 返回的每个工具对象必须包含**非空字符串 `name`** 与**JSON 对象 `inputSchema`**，且至少暴露 1 个合法工具，才能通过 Watcher Desktop 探测并保存。
:::

## 内置精选社区 stdio MCP 预设 {#curated-presets}

无需手写 `mcp.json`，Watcher Desktop 的 **AI 工具**页内置了 **5 个常用社区 `stdio` MCP 预设**，开箱支持运行时预检、向导式参数录入与语音精简工具默认集：

| 预设名称 | 运行时 | 社区包 | 配置要求 | 默认启用语音工具数 | 默认能力定位 |
| --- | --- | --- | --- | --- | --- |
| **Filesystem** | `npx` | `@modelcontextprotocol/server-filesystem` | 必填：允许访问的本地目录 | **6 个** | 只读浏览、搜索与读取文本文件（默认关闭写入/编辑/移动等破坏性操作） |
| **Fetch** | `uvx` | `mcp-server-fetch` | 零配置，一键安装 | **1 个** | 抓取并提取网页正文（`fetch`） |
| **Memory** | `npx` | `@modelcontextprotocol/server-memory` | 零配置，一键安装 | **6 个** | 知识图谱检索、读取与增量记录（默认关闭批量删除实体/关系） |
| **Time** | `uvx` | `mcp-server-time` | 可选：IANA 时区（如 `Asia/Shanghai`） | **2 个** | 查询指定时区当前时间与跨时区换算（`get_current_time`、`convert_time`） |
| **GitHub** | `npx` | `@modelcontextprotocol/server-github` | 必填：个人访问令牌（存入 OS Keychain 的 `GITHUB_PERSONAL_ACCESS_TOKEN`） | **7 个** | 仓库搜索、文件读取、Issue 与 PR 查询/提单（默认关闭推送/合并/建库等高风险动作） |

关键体验与安全保障：

- **自动 `npx` / `uvx` 运行时预检**：打开 AI 工具页时，桌面端仅通过纯文件系统路径解析检测本机 `npx`（Node.js）与 `uvx`（uv）是否就绪（不派生额外子进程、不泄漏本机路径），缺失时给出官方安装入口与**重新检测**按钮。
- **22 工具语音默认预算**：上述 5 个预设全部开启时默认共启用 **22 个**高频语音工具（低于 **25 个**语音推荐预算），兼顾低首字延迟与高选工具准确率；你随时可以在每个预设的详情页按需勾选或取消单个工具。
- **同等安全确认门禁**：点击一键安装或提交向导表单后，仍会强制进入统一的安全授权确认界面展示完整启动命令与环境变量键名，确认后才执行首次探测与保存。

## 高频直出与本地 Tool Search 混合路由 {#tool-search-routing}

当你在电脑上同时启用多个社区或自定义 MCP 服务（例如数十甚至上百个工具）时，全量下发所有工具会拖慢语音首字延迟，甚至超出机器人端 **64 KiB** 目录上限。Watcher Desktop 现已原生内置**混合路由与本地 Tool Search 元网关**，全自动工作、无需额外配置：

| 路由模式 | 自动触发条件 | 下发给机器人的工具形态 | 语音调用方式 |
| --- | --- | --- | --- |
| **直出模式（Direct）** | 已启用工具 **≤ 20 个** **且** 目录总字节 **≤ 48 KiB** | 全部已启用工具直接同步到机器人 | 1 步直调，延迟最低 |
| **混合模式（Hybrid）** | 已启用工具 **> 20 个** **或** 目录总字节 **> 48 KiB** | 最多 **12 个**高频置顶直出工具 + 2 个本地元网关工具（`desktop_mcp_search_tools`、`desktop_mcp_invoke_tool`），总线上目录硬控在 **≤ 48 KiB** 内（远低于 ESP32 **64 KiB** 单页上限） | 高频置顶工具 1 步直调；其余长尾工具 2 步完成（先检索再调用） |

混合模式核心机制：

1. **本地 BM25 检索与双语引导**：当用户提到的电脑服务或能力不在 12 个直出工具中时，模型先调用 `desktop_mcp_search_tools`（支持中英文关键词、服务名或 `*` 浏览，默认返回最多 5 条、上限 8 条精简规范化 Schema），随后立即调用 `desktop_mcp_invoke_tool` 传入精确 `tool_name` 与可选 `arguments` 执行。
2. **同轮模糊候选自愈**：如果模型向 `desktop_mcp_invoke_tool` 传入了拼写误差或未精确匹配的 `tool_name`，桌面端会在错误响应中自动附带最多 **3 个**模糊匹配的已启用候选工具名与简述，帮助模型在同一轮对话中自行纠错重试。
3. **零安全旁路与状态可视化**：`desktop_mcp_search_tools` 与 `desktop_mcp_invoke_tool` 仅能检索并调用当前已启用的服务与工具，完整经过原有 `stdio` SHA-256 指纹校验、OS Keychain 凭据加载、操作确认与脱敏审计日志，并禁止元工具递归调用。Watcher Desktop 的 AI 工具页顶部同步状态栏会实时显示当前处于**直出模式**还是**混合路由模式**（以及置顶数、可检索长尾数与目录字节占用）。

## 快速上手示例 {#quickstart}

### 方式一：Python 零依赖原生 `stdio` 示例（推荐本机脚本）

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

配套 `mcp.json`（直接在 Watcher Desktop 中粘贴导入，将路径替换为你的脚本绝对路径）：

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

### 方式二：TypeScript / Node.js 零依赖原生 `stdio` 示例

本示例可直接由 Node.js（≥ 18）运行，无需额外依赖（也可平滑替换为官方 `@modelcontextprotocol/sdk` 的 `McpServer` + `StdioServerTransport`）。保存为 `watcher_stdio_mcp.mjs`：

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

配套 `mcp.json`：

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

### 方式三：Python Streamable HTTP 示例（官方 `mcp` SDK / `FastMCP`）

如果你需要常驻后台进程、团队内网共享或统一鉴权，推荐使用官方 Python `mcp` SDK（`1.8.0` 及以上版本）的 `FastMCP`：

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

如需开启 Bearer Token 鉴权，可将 `mcp.streamable_http_app()` 挂载到 ASGI 中间件或 Starlette / FastAPI 中，以恒定时间比对 `Authorization: Bearer <token>` 请求头（注意在 `lifespan` 中调用 `mcp.session_manager.run()`，并确保路由不触发 `307` 斜杠重定向）。

### 方式四：TypeScript / Node.js Streamable HTTP 示例（`@modelcontextprotocol/sdk`）

在 Node.js / TypeScript 中，推荐组合 `@modelcontextprotocol/sdk` 的 `McpServer` 与 `StreamableHTTPServerTransport`：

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

TypeScript HTTP 接入要点：

- **无状态与有状态二选一**：若采用 `sessionIdGenerator: undefined`（无状态），按官方 SDK 约定在每个 `POST /mcp` 请求中新建 `transport` 与 `server` 实例；若使用有状态会话，请返回 `Mcp-Session-Id` 并支持 `DELETE /mcp` 清理会话（或返回 `405`）。
- **开启 `enableJsonResponse: true` 或保留默认 SSE**：Watcher Desktop 同时支持 `application/json` 和 `text/event-stream`，开启 `enableJsonResponse: true` 更便于用 `curl` 直接查看返回体。
- **在 `.describe(...)` 中写清默认值**：不要只依赖 Zod `.default(...)`，因为桌面端在转发 `inputSchema` 时会剥离 `default` 字段。

## 面向语音机器人的工具设计最佳实践 {#best-practices}

语音交互与传统 IDE 内的 MCP 调用不同：用户口述输入天然模糊、回答需要口语化朗读，且嵌入式链路存在严格的超时和体积预算。设计工具时请遵循以下 6 条原则：

1. **使用简短英文 `snake_case` 工具名，控制总长度且避开内置名称**
   - 工具名推荐使用简短动词短语（如 `get_status`、`search_tickets`、`trigger_build`），避免驼峰、空格、中文或冗余前缀。
   - 服务名与工具名避免与内置能力重叠：`feishu`、`netease`、`obsidian`、`codex`。
   - **长度红线**：自定义 MCP 映射后的完整别名为 `desktop_mcp_<provider>_<tool>_<6hex>`。为了确保不超过 ESP32 的 **63 字符**校验上限，保持 **`<provider>`（服务名英文 slug）与 `<tool>` 合计不超过 43 字符**（单工具名控制在 24 字符以内最稳妥）。

2. **编写清晰的中文或双语 `description`**
   - 云端模型与本地 BM25 Tool Search 均依赖工具名、`description` 和参数说明来匹配用户意图。
   - 在 `description` 中直接写清：**适用场景/口语触发意图**、**返回值内容**、**每个参数的格式示例与默认值**（由于桌面端会移除 `inputSchema` 里的 `default`，默认值务必写进文字说明）。

3. **保持 `inputSchema` 扁平，且 `stdio` 日志严格输出到 `stderr`**
   - 尽量只使用一层基础类型参数：`string`、`integer`、`number`、`boolean`、`enum`；避免深层嵌套对象、`anyOf`/`oneOf` 联合结构或复杂正则。
   - 开发 `stdio` 服务时，绝不向 `stdout` 写入任何非 JSON 文本，确保所有调试与启动日志都写入 `stderr`。

4. **长耗时操作采用异步 `submit_task` + `get_task` 模式**
   - Watcher Desktop 对单次上游调用设置了硬超时（HTTP **10 秒**、`stdio` **12 秒**）。任何可能超过 5 秒的任务（如代码构建、慢查询、网页抓取、批量整理）都不应阻塞在一次 `tools/call` 中。
   - 拆成两个工具：
     - `submit_<job>`：校验参数后把任务放入后台线程/队列，1–2 秒内立即返回 `{"task_id": "...", "status": "running", "message": "已开始执行..."}`。
     - `get_<job>`：根据 `task_id` 查询当前状态与精炼结果。
   - 这样机器人可以先口头回复“任务已提交”，待用户追问时再调用查询工具播报结果。

5. **返回简短、口语友好的文本或轻量 JSON**
   - 机器人会把返回结果整理为自然语言播报，且受 ESP32 **64 KiB** 单次响应预算约束。
   - 推荐返回 1–3 句精炼结论或少量关键字段的紧凑 JSON（几百字节到数 KB）。
   - **切勿返回** base64 图片/二进制数据、完整网页 HTML、数百行原始日志或大段 Markdown 表格。

6. **按高频/长尾分层，配合单工具开关与混合路由**
   - 单个自定义 MCP 建议聚焦 **3–10 个高频语音工具**；若接入了工具数较多的社区 MCP，优先在 Watcher Desktop 的工具开关面板关闭低频或破坏性工具，将常用总数控制在 **≤ 25 个**以内。
   - 当确需同时启用超过 **20 个**工具时，Watcher Desktop 会自动切换至**混合 Tool Search 路由**，保持高频工具 1 步直出并让长尾工具按需检索执行。

## 在 Watcher Desktop 中添加、刷新与语音验收 {#desktop-setup}

### 前置条件

1. 已按[客户端与设备](./client-and-device.md)完成机器人配网和 **Desktop Link** 配对，确认电脑与机器人在同一局域网下，且 Watcher Desktop 保持运行。
2. 若使用基于 `npx` 或 `uvx` 的社区 `stdio` MCP，确认本机已安装 Node.js 或 `uv`（可在 AI 工具页直接查看运行时预检状态）；若使用 Streamable HTTP 服务，确认该服务已启动并监听对应地址。

### 1. 添加 MCP 服务（三种方式）

打开 Watcher Desktop，进入 **AI 工具**（AI Tools）页面：

- **方式 A — 安装精选社区 `stdio` 预设**：在发现列表点击 **Filesystem**、**Fetch**、**Memory**、**Time** 或 **GitHub**，按需填写引导项（如允许目录或令牌），在安全确认弹窗核对启动命令与环境变量键名并勾选确认即可完成安装。
- **方式 B — 添加自定义 `stdio` MCP（粘贴 `mcp.json` 或表单）**：点击 **添加 MCP**，既可直接粘贴标准 `mcpServers` / `servers` `stdio` JSON 配置，也可在表单中切换至 **`stdio` 本地命令**模式逐项填写**名称**、**命令**、**参数**与**环境变量**。点击继续后在安全确认弹窗核对完整命令并勾选确认，桌面端即执行探测并将环境变量安全存入 OS Keychain。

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

- **方式 C — 添加自定义 Streamable HTTP MCP**：点击 **添加 MCP**，通过表单填写**名称**、**MCP 地址**（例如 `http://127.0.0.1:8787/mcp`）及可选 **Bearer Token**，或粘贴 HTTP 格式 `mcpServers` JSON：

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

### 2. 探测工具与单工具开关

点击**验证并添加**（Verify & add）后，Watcher Desktop 会立即执行 `initialize` → `notifications/initialized` → `tools/list` 探测：

- 首次运行 `npx`/`uvx` 社区包时，探测最长等待 **45 秒**以完成首次拉包；探测成功且至少返回 1 个合法工具后，服务会自动保存并启用。
- 如果命令不存在、环境变量命中安全黑名单、HTTP 触发重定向、协议版本不兼容或返回空工具列表，弹窗会直接给出明确错误原因，不会保存无效配置。
- 保存后可进入服务详情页，按需逐个开启或关闭具体工具，或在 `stdio` 诊断区查看最近脱敏 `stderr` 日志。

### 3. 修改工具后的刷新与同步

当你修改了自定义 MCP 服务的工具列表（新增、删除、改描述或改参数）后：

1. 在 Watcher Desktop 的**AI 工具**页点击**同步工具**（Sync tools）或该服务条目上的刷新按钮，桌面端会重新探测并更新本地工具目录快照与版本号。
2. 观察页面顶部的**机器人工具同步**与**路由状态**提示：
   - **等待连接**：机器人当前未处于局域网同步会话中。
   - **待云端确认**：机器人正在拉取并上报新目录。
   - **已同步**：云端会话已确认收到最新工具目录（当启用工具 > 20 个或 > 48 KiB 时，会同步显示混合路由的直出数与可检索长尾数）。
3. 已配对且处于语音对话中的机器人通常会在 **30 秒内**自动同步新工具目录；如果希望立刻生效，直接**退出并重新进入语音对话**即可。

### 4. 语音两步验收

同步完成后，建议按以下两步做端到端语音验收：

1. **工具发现验收**：对机器人说“**你现在有哪些电脑 MCP 工具？**”，确认机器人能报出刚添加的服务与工具名称。
2. **实际调用验收**：发出明确指令，例如“**用电脑工具查一下现在几点**”或“**用电脑工具算一下距离 2026-12-31 还有多少天**”，确认本地服务日志收到 `tools/call` 请求（或在混合模式下先触发 `desktop_mcp_search_tools` 再调用目标工具），且机器人准确口头播报结果。

## 可选：将 stdio 桥接为远端 HTTP {#http-bridging}

::: tip 本机使用无需外部桥接
Watcher Desktop 已原生托管本地 `stdio` MCP 进程与 `mcp.json`，**在本机使用 `npx` / `uvx` / Python / Node.js `stdio` MCP 时，不需要再手动启动 `supergateway` 或 `mcp-proxy`**。
:::

仅当你希望把某台独立服务器或容器里的 `stdio` MCP 暴露成 Streamable HTTP 端点供多台客户端复用时，才需要使用开源桥接工具：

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
uvx mcp-proxy --host 127.0.0.1 --port 8788 --pass-environment -- \
  uvx mcp-server-time --local-timezone Asia/Shanghai
```

::: warning 桥接服务的网络安全提醒
若确实需要对外暴露 HTTP 桥接端口，请务必前置反向代理并开启 HTTPS 与 Bearer Token 鉴权；本机调试请限制绑定 `127.0.0.1`，切勿裸露具备本地命令或文件系统访问能力的 MCP 服务。
:::

## 自测方法与常见排障 {#testing-and-troubleshooting}

### 1. 原生 `stdio` 本地快速自测

在接入 Watcher Desktop 前，可直接通过管道向 `stdio` 服务依次发送 4 条 JSON-RPC 2.0 帧，确认 `stdout` 仅输出合法 JSON 且无日志污染：

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"stdio-check","version":"1.0.0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_local_time","arguments":{}}}' \
  | python -u /path/to/watcher_stdio_mcp.py
```

通过标准：

- `stdout` 仅输出 3 行紧凑 JSON（分别对应 `id` 为 `1`、`2`、`3`），所有诊断输出均位于 `stderr`。
- `initialize` 返回的 `result.protocolVersion` 属于 `2024-11-05`、`2025-03-26`、`2025-06-18` 或 `2025-11-25`。
- `tools/list` 返回非空数组，每条工具都包含非空 `name` 与对象 `inputSchema`，且单个工具规范化后 ≤ `5,984` 字节。
- `tools/call` 在 **10 秒内**返回带匹配 `id` 的对象 `result`，且返回体积远小于 **64 KiB**。

### 2. Streamable HTTP 四步 `curl` 自测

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

### 3. 常见排障表

| 现象 / 报错信息 | 常见原因 | 排查与解决方法 |
| --- | --- | --- |
| `Unsupported MCP protocol version` / `stdio_unsupported_protocol` | 服务端 `initialize` 返回的 `protocolVersion` 不在允许范围内（HTTP 仅接受 `2025-03-26` / `2025-06-18` / `2025-11-25`；`stdio` 额外支持 `2024-11-05`） | 升级 MCP SDK 或在 `initialize` 中显式协商受支持版本 |
| `stdio_command_not_found` | 指定的 `command`（如 `npx`、`uvx`、`python`、`node`）不在系统或桌面合并 `PATH` 中 | 安装对应运行时并重启 Watcher Desktop，或填写可执行文件绝对路径 |
| `stdio_forbidden_env_key` | 环境变量包含被安全策略拦截的键（如 `PATH`、`NODE_OPTIONS`、`PYTHONPATH`、`LD_*`、`DYLD_*`、`BASH_FUNC_*`） | 移除受限变量，改用命令行参数或业务专用环境变量名 |
| `stdio_consent_required` / `stdio_command_unapproved` | 尚未勾选首次运行安全确认，或本地保存的命令/参数/环境变量键名与 SHA-256 指纹不一致 | 在安全确认弹窗中核对后重新授权，或删除后重新添加该连接 |
| `stdio_crash_backoff` / `stdio_handshake_failed` | 子进程启动后立即崩溃，或向 `stdout` 打印了大量非 JSON 日志导致握手失败 | 在详情页查看最近脱敏 `stderr` 诊断；确保脚本将所有日志写入 `stderr` 而非 `stdout` |
| `Unsupported MCP response content type` | HTTP 服务端返回了 `text/plain`、`text/html` 或缺少 `Content-Type` | 确认命中正确的 MCP 路由，且响应头为 `application/json` 或 `text/event-stream` |
| `MCP server returned HTTP 301 / 302 / 307 / 308` | 路径末尾斜杠差异或 HTTP→HTTPS 跳转触发了重定向；Watcher Desktop 禁用重定向 | 直接填写最终精确 URL（如补全或去掉末尾 `/`、直接使用 `https://`），或关闭服务端自动重定向 |
| `MCP request timed out` / `MCP response timed out` / `stdio_probe_timeout` | HTTP 建连 > 3 秒或单次请求 > 10 秒；`stdio` 首次探测 > 45 秒或单次调用 > 12 秒 | 检查服务可达性或首次拉包网络；长耗时操作改为 `submit_task` + `get_task` 异步模式 |
| `MCP server returned HTTP 401 / 403` | Token 缺失、过期或鉴权头格式不匹配 | 核对 Bearer Token（桌面端会自动加 `Authorization: Bearer <token>`，无需重复写 `Bearer `） |
| `Invalid MCP tool definition` 或 `mcp_no_tools` | 工具缺少非空 `name`、`inputSchema` 不是 JSON 对象，或 `tools/list` 返回空数组 | 用本地自测命令检查 `tools/list` 原始 JSON，确保至少返回 1 个合法工具 |
| `MCP response is too large` | 桌面端 ↔ 上游单消息超过 **512 KB**，或返回给机器人的调用结果超过 **64 KiB** | 裁剪返回内容，改为精炼口语摘要、分页或仅保留关键字段 |
| 桌面端已启用，但机器人语音里看不到或找不到工具 | ① 未完成 Desktop Link 配对或防火墙拦截局域网代理端口（`18787`/`18788`）；② 单工具 > `5,984` 字节或映射后别名达到 **64 字符**（超过 ESP32 的 63 字符校验）；③ 启用工具 > 20 个已自动切入混合路由，长尾工具需通过服务名或关键词触发检索 | 确认同网段配对与防火墙放行、缩短过长的服务名/工具名与描述；在混合模式下可在口语中直接说出服务名或功能关键词（桌面端会通过 `desktop_mcp_search_tools` 自动检索并调用），或点击**同步工具**后等待 30 秒 / 重进语音对话 |

## 相关文档 {#related}

- [客户端与设备](./client-and-device.md)
- [设备使用指南](../products/watcherobot/device-guide.md)
- [故障排查](../troubleshooting/index.md)
