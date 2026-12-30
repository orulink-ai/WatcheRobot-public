[English](sdk.md) | 简体中文

# Python SDK 快速开始

**推荐新手先用 [AI Agent + Skill 创建第一个应用](../wiki/guides/guide/create-with-agent.md)**；下方为手动安装与开发参考，并非使用 Skill 的必读前置。

Python SDK 支持 Python **3.10–3.12**（推荐 3.11），推荐通过 PyPI 安装最新正式版。

## 1. 安装 SDK

安装 [Miniconda](https://docs.conda.io/projects/miniconda/en/latest/)，在支持 Conda 的终端执行（Windows 可用 Anaconda PowerShell Prompt）：

```sh
conda create -n watcherobot-sdk python=3.11 pip -y
conda activate watcherobot-sdk
python -m pip install --upgrade pip
python -m pip install watcherobot
watcherobot --version
```

使用 [Releases](https://github.com/orulink-ai/WatcheRobot-public/releases) 中的 `.whl` 安装包时，在同一环境执行 `python -m pip install "下载的完整whl文件路径"`，避免在同一环境中混用不同来源的安装包。如需升级已安装版本，可运行 `python -m pip install --upgrade watcherobot`；由于 Watcher Desktop 使用独立托管的内置运行时，同时使用桌面端时请一并更新 Watcher Desktop。

## 2. 联网并配对

先按[设备使用指南](../wiki/guides/products/watcherobot/device-guide.md#wifi)完成手机扫码配网。电脑与机器人连接同一局域网，在机器人上打开 **Desktop Link**，读取当前六位配对码：

```sh
watcherobot robot pair 123456
watcherobot robot status
```

将 `123456` 换成实际配对码，以状态显示已连接为准。旧固件可能仍将入口命名为 **Python SDK**。

没有使用手机时，可在具备蓝牙的 Windows/macOS 电脑运行 `watcherobot robot setup`，按终端提示完成配网和配对；手机扫码路径不要求电脑有蓝牙。

## 3. 创建并运行 Application

```sh
watcherobot app init hello_robot
cd hello_robot
watcherobot app check .
watcherobot app run
```

基础模板只建立应用生命周期，不会自动让机器人运动。打开生成的 `app.py`，在 `ApplicationContext.from_environment()` 上下文中使用 `app.robot`；桌面消息使用 `app.desktop`。同步设备调用放到 `asyncio.to_thread(...)` 中，避免阻塞异步通道。

**使用 `watcherobot app run` 启动，不要直接执行 `python app.py`。** Daemon 负责设备连接和应用生命周期，Application 负责业务。`app check` 用于在本地校验工程结构与配置，启动后请结合机器人实际反馈确认运行效果。

## 4. 继续开发

- [机器人原子能力](../wiki/guides/products/watcherobot/capabilities.md)：摄像头、音频、动作、灯光、表情和输入。
- [快速创建语音对话](../wiki/guides/products/watcherobot/voice.md)：内置 voice 模板连接 ASR、LLM 和 TTS。
- [SDK 与 Application 的关系](../wiki/guides/sdk/index.md)。
- [应用与固件广场上传指南](../wiki/guides/guide/marketplace.md)：将编写好的软件应用打包、发布并提交审核。
- [Python SDK 源码与完整参考](https://github.com/orulink-ai/WatcheRobot_python_sdk)。
- 需要自定义 MCP 或设备端固件开发，见[开发方式总览](../wiki/guides/guide/develop.md)。

遇到问题，先记录 `watcherobot --version`、`watcherobot daemon status` 和 `watcherobot robot status`。不要反复启动不同版本的 Daemon；停止或切换运行时会影响正在运行的应用。
