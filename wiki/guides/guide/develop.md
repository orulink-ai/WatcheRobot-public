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

<p class="dev-path-badge">扩展内置 AI 对话能力</p>
</div>

将电脑上的脚本、本地文件或私有接口接入 WatcheRobot **内置的嵌入式 AI 对话模式**，让你在和机器人对话时直接触发这些外部工具。

<div class="dev-path-meta">

**适合人群** 已有脚本、工作流或内部服务，想直接通过机器人内置 AI 对话调用它们的开发者

**核心能力** 通过 Watcher Desktop 的 AI 工具页接入原生 stdio、HTTP 或 5 个社区预设，无需重写整套应用

**固件影响** 无需重刷固件，也无需单独开发电脑端桌面应用

</div>
<div class="dev-path-actions">

[自定义 MCP 开发与接入](custom-mcp.md)

[先完成开机配网与配对](getting-started.md)

</div>
</div>
<div class="dev-path-card">
<div class="dev-path-head">

### 3. C SDK {#path-c-sdk}

<p class="dev-path-badge">硬件与嵌入式</p>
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

## 适配人群与路线对照表 {#comparison}

| 对比维度 | 1. Python SDK（推荐新手） | 2. 自定义 MCP 接入 | 3. C SDK |
| --- | --- | --- | --- |
| **适配人群** | 新手小白、创客及希望快速做出独立桌面互动应用的 Python 开发者 | 已有脚本、AI 工作流或内部接口，想直接扩展机器人内置 AI 对话能力的开发者 | 熟悉 ESP32-S3、ESP-IDF 与 C/C++，希望深入底层硬件开发的嵌入式开发者 |
| **是否支持 AI Skill 辅助** | 支持（复制一句提示词即可由 AI 协助生成并检查代码） | 支持（复制一句提示词即可生成自定义服务与配置） | 不涉及（按官方 ESP-IDF 手动编译与烧录流程开发） |
| **前置准备** | 机器人已配网并完成 Desktop Link 配对；Windows / macOS 电脑（Python 3.10–3.12） | 手机 App 扫码配网完成账号绑定后，同区域 Watcher Desktop 与手机登录同一 WatcheRobot 账号、处在同一局域网并保持在线即可自动连接（无需 Desktop Link 配对；用社区预设需安装 Node.js 或 uv） | USB 数据线、ESP-IDF 开发环境，以及提前备份好的官方恢复镜像 |
| **运行位置** | 电脑端独立 Python 应用（通过 Watcher Desktop 控制机器人） | 电脑端本地进程或内网服务（经 Watcher Desktop 接入机器人内置 AI 对话模式） | 机器人端 ESP32-S3 设备芯片直接运行 |
| **适合做什么** | 独立桌面互动应用、自选模型的定制语音对话、视觉与舵机动作编排 | 让机器人在内置 AI 对话模式里直接读写本地文件、查网页、搜 GitHub 或调用私有 API | 替换设备端出厂应用、深度定制屏幕渲染、音频管线或底层运动控制 |
| **不适合什么** | 完全脱离电脑独立运行的设备端固件 | 在设备端独立运行、完全不依赖官方内置 AI 对话的定制固件 | 零嵌入式基础的快速桌面原型验证 |
| **固件影响与风险** | 无影响（直接运行在官方出厂固件上） | 无影响（不改写固件或云端技能） | 会替换原设备端应用与分区表，烧录前必须核对硬件兼容性并备份镜像 |
| **上架与分享** | 可发布到[应用与固件广场](marketplace.md)，支持声明关联固件 | 导入 Watcher Desktop 使用；可打包发布为 npm / PyPI 或远程 HTTP 端点分享给他人 | 打成完整安装包后上架[应用与固件广场](marketplace.md)，社区固件仅支持 USB 线刷 |

## 可视化上手步骤指引 {#visual-guide}

<div class="dev-visual-flows">
<div class="dev-flow-row is-recommended">
<div class="dev-flow-head">

1. Python SDK（推荐新手）

[立即用 AI Skill 开始 →](create-with-agent.md)
</div>
<div class="dev-flow-steps">
<div class="dev-flow-step">

**01** 配网与电脑配对

完成开机配网与 Desktop Link 配对，保持电脑与机器人在同一局域网。
</div>
<div class="dev-flow-step">

**02** AI Skill 生成代码

复制提示词交给 AI 生成应用并运行本地检查，也可参考手动 SDK 文档。
</div>
<div class="dev-flow-step">

**03** 真机验收与上架

在安全空间测试动作、声音与拍照效果，满意后可提交到广场。
</div>
</div>
</div>
<div class="dev-flow-row">
<div class="dev-flow-head">

2. 自定义 MCP 接入

[进入自定义 MCP 指南 →](custom-mcp.md)
</div>
<div class="dev-flow-steps">
<div class="dev-flow-step">

**01** 登录同账号并打开 AI 工具页

手机扫码配网绑定账号后，在同区域 Watcher Desktop 登录同一 WatcheRobot 账号并与在线机器人同局域网自动连接（无需 Desktop Link 配对），进入 AI 工具界面。
</div>
<div class="dev-flow-step">

**02** 启用预设或 AI 开发

一键启用 5 个社区预设，或用 MCP Skill 生成自定义服务与配置。
</div>
<div class="dev-flow-step">

**03** 同步并在 AI 对话验证

点击同步工具待状态变为已同步到云端，在机器人 AI 对话模式直接说话验证调用。
</div>
</div>
</div>
<div class="dev-flow-row">
<div class="dev-flow-head">

3. C SDK（嵌入式硬件）

[查看嵌入式 C SDK 文档 →](../../../docs/embedded-sdk_zh.md)
</div>
<div class="dev-flow-steps">
<div class="dev-flow-step">

**01** 搭建环境并备份镜像

安装对应版本 ESP-IDF，核对硬件兼容性并准备好官方恢复镜像。
</div>
<div class="dev-flow-step">

**02** 从显示示例起步

在独立仓库根目录编译不含身体运动的显示示例，先验证烧录链路。
</div>
<div class="dev-flow-step">

**03** 串口验收或打包上架

清场观察真机运动与硬件体检，完成后可打成完整包发布到广场。
</div>
</div>
</div>
</div>

## 进阶资料与安全提醒 {#further-reading}

- **Python SDK 进阶文档**：理解三层架构与生命周期见 [SDK 与 Application](../sdk/index.md)；查阅设备接口与限制见[机器人原子能力](../products/watcherobot/capabilities.md)；搭建或改造语音对话应用见[快速创建语音对话](../products/watcherobot/voice.md)。
- **上架应用与固件广场**：准备将桌面应用、ESP32-S3 固件或两者联动版本发布到应用与固件广场时，请看[应用与固件广场上传指南](marketplace.md)。
- **硬件制作与刷机教程**：组装物理整机、刷写官方固件或写入资源请见[复现指引](reproduction.md)与[烧录指南](../../../docs/flashing_zh.md)（也可直接从左侧「硬件与教程」进入整机拼装、PCB、SD 卡与贴纸指南）。

::: warning 实机运动安全提示
无论使用哪种方式驱动身体舵机，当前舵机均**没有物理位置反馈**：命令成功、ACK 或超时都不代表已到位或已停止。测试动作前请清空周围行程空间，并在现场观察实际运动效果。
:::
