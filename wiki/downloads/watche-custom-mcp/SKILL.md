---
name: watche-custom-mcp
description: 根据用户需求，开发、调试并验证适配 WatcheRobot 的自定义 MCP 服务（支持 Python stdio、Node.js stdio 与 Streamable HTTP），并输出可直接导入 Watcher Desktop 的 mcp.json 或分享方案。
---

# WatcheRobot 自定义 MCP 开发

目标：帮助用户把本地脚本、内部接口或外部服务封装为符合 WatcheRobot 与 Watcher Desktop 规范的 **MCP（Model Context Protocol）** 工具，接入 WatcheRobot 设备端内置的 **AI 对话模式**——用户直接在 AI 对话模式里与机器人自然对话即可触发这些工具（无需独立编写桌面应用或重刷固件）。

## 按这五步执行

1. **确认目标、传输方式与运行环境。**
   - 确认工具要封装什么能力（本地文件/笔记、命令行脚本、内网接口或第三方 API）。
   - 确认偏好的传输方式与语言：
     - **本地脚本（推荐）**：Python `stdio`（零依赖标准库）或 Node.js `stdio`（≥ 18），由 Watcher Desktop 按需懒启动并自动回收。
     - **常驻后台 / 团队共享**：Python `FastMCP` 或 TypeScript `@modelcontextprotocol/sdk`（`StreamableHTTPServerTransport`）。
2. **只读取本次需要的参考文件。**
   - 代码起步模板：读 [服务模板](references/server-templates.md)
   - 协议版本、载荷上限与安全黑名单：读 [协议与限制](references/protocol-and-limits.md)
   - 导入 Watcher Desktop、分享给他人与排障：读 [桌面接入与分享](references/desktop-and-sharing.md)
3. **编写精简、健壮的 MCP 工具。**
   - 工具名使用简短英文 `snake_case`（如 `get_status`、`search_notes`），避免与内置能力（`feishu`、`netease`、`obsidian`、`codex`）重名；保持服务名英文 slug 与工具名合计 **≤ 43 字符**（映射别名 ≤ 63 字符），以同时兼容国内版（JoyInside）与海外版（Xiaozhi）固件并保持混合模式置顶直出资格。
   - 在 `description` 中写明适用场景、返回值与参数默认值（桌面端会剥离 `inputSchema` 中的 `default`）；参数尽量保持扁平基础类型。
   - **`stdio` 严禁向 `stdout` 打印任何非 JSON 文本**（所有日志必须写到 `stderr`）。
   - 单次返回远小于 **64 KiB**（1–3 句精炼文本或轻量 JSON）；超过 5 秒的慢任务拆分为异步 `submit_task` + `get_task`。
4. **交付前完成本地协议自检。**
   - `stdio` 服务：通过管道依次发送 `initialize`、`notifications/initialized`、`tools/list`、`tools/call`，确认 `stdout` 仅输出合法紧凑 JSON。
   - Streamable HTTP 服务：使用 `curl` 依次验证 `2xx` 响应（禁止 `301`/`302`/`307`/`308` 重定向）、`Content-Type`（`application/json` 或 `text/event-stream`）与 10 秒内返回结果。
5. **交付配置与分享指南。**
   - 输出可直接粘贴到 **Watcher Desktop → AI 工具 → 添加 MCP** 的 `mcp.json`（或 Streamable HTTP URL + Bearer Token 说明），并提醒用户通过手机端 **WatcheRobot App** 扫码配网时已自动完成账号绑定，确保**同区域的 Watcher Desktop 与手机扫码登录同一 WatcheRobot 账号、电脑与机器人处于同一局域网并保持在线**即可自动建立局域网加密连接（**无需切到 Desktop Link 模式或输入六位配对码**）；随后依次点击**验证并添加**、**同步工具**直到状态变为**已同步到云端**（机器人空闲时会自动刷新，或重新进入 **AI 对话模式**即可生效），在 **AI 对话模式**中直接向机器人提问验证调用。
   - 若用户需要分享给其他人，说明可打包发布为 npm（`npx`）/ PyPI（`uvx`）包、部署带鉴权的远程 Streamable HTTP 端点，或提供带 `mcp.json` 模板的 Git 仓库（注意：WatcheRobot 应用与固件广场目前仅收录桌面 Python 应用与固件包，不收录 MCP）。

## 安全边界

- 执行高风险本地命令、修改敏感目录或对外网开放 HTTP 端口前，**必须先征得用户同意**。
- 不将 Bearer Token 或密钥明文写入 `mcp.json` 示例或源码日志；引导用户通过 Watcher Desktop 界面保存凭据（自动托管至 OS Keychain / Credential Manager）。
