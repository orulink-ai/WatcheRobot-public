[English](../../en/products/watcherobot/faq.md) | 简体中文

# 常见问题（Q&A）

汇集 WatcheRobot 配网与软件下载、语音与硬件能力边界、二次开发及开源资料中最常见的问题解答。

## 上手、配网与软件下载 {#getting-started}

<div class="faq-group">
<details id="q-wifi-band">
<summary>为什么连不上 Wi-Fi？支持 5 GHz Wi-Fi 吗？</summary>

WatcheRobot 目前**仅支持 2.4 GHz 频段 Wi-Fi，不支持 5 GHz**。若连接失败，请确认路由器已开启 2.4 GHz；使用双频合一网络配网失败时，建议暂时分开 2.4 GHz 与 5 GHz 名称后再试。

相关文档：[设备使用指南 · 连接 Wi-Fi](device-guide.md#wifi)、[故障排查](../../troubleshooting/index.md)。

</details>
<details id="q-app-download">
<summary>手机 App 和电脑端在哪里下载？</summary>

请前往[软件下载](../../guide/downloads.md)获取对应地区的最新版手机 App 与桌面端（Watcher Desktop）：

- **中国大陆**：iOS 在中国大陆区 App Store 搜索 `WatcheRobot`；Android 在[软件下载页](../../guide/downloads.md)直接获取官方安装包。
- **海外地区**：iOS 在海外地区 App Store 搜索 `WatcheRobot`；Android 在 Google Play 搜索 `WatcheRobot`（目前支持美国和日本地区，下载前请确认商店账号所属地区）。

相关文档：[快速开始](../../guide/getting-started.md)、[设备使用指南](device-guide.md)。

</details>
<details id="q-power-adapter">
<summary>包装里带充电头吗？需要什么规格的电源？</summary>

当前在售版本标配 USB-C 数据线，**不随箱附带电源适配器（插头）**。日常使用支持 **5V / 2A** 输出的普通手机充电器或对应地区插头规格的电源适配器即可，具体配件以包装清单为准。

</details>
<details id="q-standalone-regions">
<summary>内置 AI 对话联网后能脱离电脑独立运行吗？哪些地区可用？</summary>

**可以**。完成 2.4 GHz Wi-Fi 配网后，机器人内置的 AI 对话模式无需连接电脑即可独立运行。

- **中国大陆版**：面向中国大陆网络环境提供官方服务。
- **海外版**：随正式发售地区逐步开放，欧洲地区暂不支持官方云端功能；海外版 JOBY 联名款在线固件更新请前往 [JOBY 支持](joby-support.md)。

</details>
<details id="q-audio-lag">
<summary>语音对话时出现卡顿或延迟怎么办？</summary>

语音交互卡顿或延迟通常与当前 Wi-Fi 信号质量、路由器负载或跨地区访问云端服务有关。建议优先确认 2.4 GHz 网络连接稳定；若排查后仍反复异常，可结合[故障排查](../../troubleshooting/index.md)整理版本信息并在[社区](community.md#join)反馈。

</details>
</div>

## 语音、视觉与硬件边界 {#capabilities}

<div class="faq-group">
<details id="q-voice-interrupt">
<summary>AI 对话时支持随时语音打断吗？</summary>

当前内置 AI 对话模式**暂不支持通过语音直接打断**（非全双工语音）。如果需要中止机器人正在播报的内容，**轻触机器人屏幕**即可立即打断。

相关文档：[设备使用指南 · 基本操作](device-guide.md#controls)。

</details>
<details id="q-camera-video">
<summary>机器人能实时识别摄像头画面或获取实时视频流吗？支持 RTC 吗？</summary>

使用官方固件配合 [Python SDK](../../../../docs/sdk_zh.md) 时，可以通过摄像头**实时拍照并获取图像**来进行视觉识别，但**目前不支持 RTC，也不支持直接拉取通用连续实时视频流**。如果你的场景需要自定义实时视频流，需要基于 [C SDK](../../../../docs/embedded-sdk_zh.md) 自行编写设备端固件实现。

</details>
<details id="q-concurrency">
<summary>摄像头、麦克风、扬声器、人脸追踪、表情和头部动作能同时运行吗？</summary>

这些能力均受支持，但受限于嵌入式设备的算力、内存与硬件资源，存在明确的互斥边界：

- **普通音频播放与麦克风采集不可同时开启**；
- **设备端人脸跟随会占用相机与云台**，启用人脸跟随期间请勿同时下发其他云台舵机动作指令抢占控制权。

相关文档：[机器人原子能力](capabilities.md)。

</details>
<details id="q-external-hardware">
<summary>可以直接外接高清摄像头、麦克风阵列或传感器吗？有扩展接口吗？</summary>

**不支持**。当前机器人没有预留 pinout、扩展 I/O 或 Grove 传感器接口，也不支持直接接入外置摄像头或专业麦克风阵列，设备端固定使用内置摄像头与内置麦克风。

</details>
<details id="q-baby-monitor">
<summary>适合作为婴幼儿看护设备使用吗？</summary>

官方功能**不提供婴幼儿看护服务**，请勿将其替代专业安全监护设备使用。具备开发能力的用户如有定制化观察需求，可基于开放 SDK 自行开发辅助应用。

</details>
</div>

## 二次开发、大模型与 MCP {#development}

<div class="faq-group">
<details id="q-custom-llm">
<summary>可以在内置 AI 对话中接入自己的大模型吗？</summary>

内置 AI 对话模式**不支持直接替换或接入自定义大模型**。如需接入自己的大模型或海外模型，可通过 [Python SDK](../../../../docs/sdk_zh.md) 开发自定义语音对话应用，或使用 [C SDK](../../../../docs/embedded-sdk_zh.md) 开发设备端固件（具体模型与语言能力取决于所选模型服务、网络环境、账号及接口权限）。

相关文档：[开发方式总览](../../guide/develop.md)、[Python SDK 指南](../../../../docs/sdk_zh.md)。

</details>
<details id="q-proactive-control">
<summary>能否通过编程实现主动观察、主动发起对话，以及自定义控制表情、灯光和动作？</summary>

**可以**。借助 [Python SDK](../../../../docs/sdk_zh.md)，应用能够订阅底层设备事件，并主动下发指令控制表情、灯光、语音播报和头部舵机动作，从而实现长时间待机、主动观察与主动发起对话。

相关文档：[机器人原子能力](capabilities.md)、[语音交互开发](voice.md)。

</details>
<details id="q-mac-pi-wifi-dev">
<summary>支持苹果 M 系列 Mac 和树莓派吗？开发时需要一直插着 USB 数据线吗？</summary>

支持 Apple Silicon（M 系列）Mac、Windows 电脑以及树莓派进行二次开发，且开发控制通过 **Wi-Fi 局域网**通信，无需一直连接 USB 数据线：

- **Mac / Windows**：安装桌面端与 Python SDK，在同一局域网内无线连接控制。
- **树莓派**：配置好兼容的 Python 运行环境即可通过局域网连接机器人。
- **脱离主机独立运行自研程序**：如需让自研程序直接运行在机器人本地，请基于 [C SDK](../../../../docs/embedded-sdk_zh.md) 开发设备端固件。

相关文档：[AI 辅助开发应用](../../guide/create-with-agent.md)、[C SDK 嵌入式开发](../../../../docs/embedded-sdk_zh.md)。

</details>
<details id="q-mcp-computer">
<summary>自定义 MCP 工具是否必须依赖电脑？电脑关机后还能用吗？</summary>

**当前必须依赖同一局域网内运行着 Watcher Desktop 的电脑**。一旦电脑关机或退出桌面端，自定义 MCP 工具会停止服务，暂时无法继续调用。

相关文档：[自定义 MCP 指南](../../guide/custom-mcp.md)。

</details>
</div>

## 开源资料与原理图 {#open-source}

<div class="faq-group">
<details id="q-open-source-schematics">
<summary>开源范围包括哪些？硬件原理图在哪里查看？</summary>

公开资料与源码范围如下：

- **公开发布的资料与工具**：本仓库及发布页公开提供 **ESP32 / STM32 官方固件包（二进制安装包）**、开源 **3D 打印结构模型**、**底盘 STM32 原理图与 PCB 生产文件**，以及开源的 **Python SDK 与 C SDK**。
- **固件源代码边界**：官方 ESP32-S3 与 STM32 固件的**源代码不开源**。
- **头部核心板原理图**：头部 ESP32-S3 与 Himax 侧的原理图请参考 Seeed Studio SenseCAP Watcher 官方开源仓库。

相关文档：[硬件与资料索引](../../../../hardware/README_zh.md)、[整机复刻指南](../../guide/reproduction.md)。

</details>
</div>

---

如果遇到具体的报错、断连或固件恢复问题，请查看[故障排查](../../troubleshooting/index.md)；仍未解决可前往[支持与贡献](community.md#join)加入微信群、Discord 或提交 GitHub Issue。
