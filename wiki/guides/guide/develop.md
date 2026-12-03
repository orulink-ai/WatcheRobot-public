[English](../en/guide/develop.md) | 简体中文

# 开发方式总览

WatcheRobot 提供**三条独立的应用与固件开发路线**，按你的开发目标和技术背景任选其一即可，无需在多处文档间反复跳转。

::: tip 第一次为 WatcheRobot 写应用？
只要机器人已完成开机配网与 **Desktop Link** 配对，**推荐直接从「1. Python SDK」的 AI Agent + Skill 起步**；还没配网请先完成[快速开始](getting-started.md)。
:::

## 三条开发方式 {#paths}

<div class="dev-paths">
<div class="dev-path-card is-recommended">
<div class="dev-path-head">

### 1. Python SDK {#path-python-sdk}

<p class="dev-path-badge">推荐新手 / 快速构建应用</p>
</div>

在电脑上编写或让 AI 生成 Python Application，通过 Watcher Desktop 调用屏幕、声音、相机、灯光与舵机。

<div class="dev-path-meta">

**适合人群** 新手小白或想快速做出桌面互动、视觉识别与语音对话应用的开发者

**核心能力** 复制提示词交给 AI 生成代码与本地检查，也支持手动 SDK 编程

**固件影响** 无需重刷固件，直接运行在官方系统上

</div>
<div class="dev-path-actions">

[用 AI Agent + Skill 开始](create-with-agent.md)

[手动 Python SDK 文档](../../../docs/sdk_zh.md)

</div>
</div>
<div class="dev-path-card">
<div class="dev-path-head">

### 2. 自定义 MCP 接入 {#path-custom-mcp}

<p class="dev-path-badge">AI 工具链与外部能力扩展</p>
</div>

通过标准 **MCP（Model Context Protocol）** 把本地脚本、命令行工具、内部接口或社区服务直接接入 WatcheRobot，由机器人 AI 运行时按需发现并调用。

<div class="dev-path-meta">

**适合人群** 已有 AI 工作流、Agent 工具或私有服务，希望扩展机器人外部工具与能力的开发者

**核心能力** 支持原生 `stdio`（`mcp.json`）、Streamable HTTP / SSE、5 个精选预设与混合 Tool Search 路由

**固件影响** 无需改写固件，也无需修改云端后台技能

</div>
<div class="dev-path-actions">

[自定义 MCP 开发与接入](custom-mcp.md)

[先完成开机配网与配对](getting-started.md)

</div>
</div>
<div class="dev-path-card">
<div class="dev-path-head">

### 3. C SDK（开发预览） {#path-c-sdk}

<p class="dev-path-badge">开发预览 / 硬件与嵌入式</p>
</div>

基于 ESP-IDF 在 WatcheRobot 的 ESP32-S3 上直接开发 C/C++ 设备端固件，独立掌控底层外设与实时调度。

<div class="dev-path-meta">

**适合人群** 熟悉 ESP32-S3、ESP-IDF、C/C++ 与硬件底层，需定制设备端固件的开发者

**核心能力** 独立仓库 [WatcheRobot_c_sdk](https://github.com/orulink-ai/WatcheRobot_c_sdk)，不依赖电脑端 Runtime/Daemon

**固件影响** 烧录会替换原应用与分区表，操作前务必确认兼容性并备份恢复镜像

</div>
<div class="dev-path-actions">

[嵌入式 C SDK 文档](../../../docs/embedded-sdk_zh.md)

[硬件复现与环境指引](reproduction.md)

</div>
</div>
</div>

## 路线对比 {#comparison}

| 对比维度 | 1. Python SDK（推荐新手） | 2. 自定义 MCP 接入 | 3. C SDK（开发预览） |
| --- | --- | --- | --- |
| **运行位置** | 电脑端（Watcher Desktop + SDK Daemon） | 电脑 / 内网服务（经 Watcher Desktop 代理） | 机器人设备端（ESP32-S3） |
| **开发门槛** | 低（可用 AI Agent + Skill 辅助生成） | 中（JSON-RPC / `mcp.json` 或现成服务） | 高（ESP-IDF、C/C++ 与串口烧录） |
| **典型场景** | 独立桌面互动 App、定制语音对话、视觉与动作编排 | 给机器人接入本地文件、网页检索、数据库或私有 API 工具 | 替换官方设备端应用、定制底层外设控制 |
| **固件影响** | 无须重刷固件 | 无须重刷固件 | 会替换原应用与分区表，需提前备份 |

## 进阶资料与安全提醒 {#further-reading}

- **Python SDK 进阶文档**：理解三层架构与生命周期见 [SDK 与 Application](../sdk/index.md)；查阅设备接口与限制见[机器人原子能力](../products/watcherobot/capabilities.md)；搭建或改造语音对话应用见[快速创建语音对话](../products/watcherobot/voice.md)。
- **硬件制作与刷机教程**：组装物理整机、刷写官方固件或写入资源请见[复现指引](reproduction.md)与[烧录指南](../../../docs/flashing_zh.md)（也可直接从左侧「硬件与教程」进入整机拼装、PCB、SD 卡与贴纸指南）。

::: warning 实机运动安全提示
无论使用哪种方式驱动身体舵机，当前舵机均**没有物理位置反馈**：命令成功、ACK 或超时都不代表已到位或已停止。测试动作前请清空周围行程空间，并在现场观察实际运动效果。
:::
