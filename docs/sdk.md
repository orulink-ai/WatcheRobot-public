English | [简体中文](sdk_zh.md)

# Python SDK Quick Start

**Recommended: [create your first app with an AI agent and Skill](../wiki/guides/en/guide/create-with-agent.md)**. The steps below are a manual setup reference, not a prerequisite for the Skill route.

The Python SDK supports Python **3.10–3.12** (3.11 recommended). Install the latest official release from PyPI.

## 1. Install the SDK

Install [Miniconda](https://docs.conda.io/projects/miniconda/en/latest/) and open a Conda-enabled terminal (Anaconda PowerShell Prompt on Windows):

```sh
conda create -n watcherobot-sdk python=3.11 pip -y
conda activate watcherobot-sdk
python -m pip install --upgrade pip
python -m pip install watcherobot
watcherobot --version
```

For a `.whl` package from [Releases](https://github.com/orulink-ai/WatcheRobot-public/releases), run `python -m pip install "full-path-to-downloaded.whl"` in the same environment instead, and avoid mixing installations from different sources. To upgrade an existing installation, run `python -m pip install --upgrade watcherobot`. Because Watcher Desktop manages its own bundled runtime, update Watcher Desktop separately when upgrading.

## 2. Connect and pair

Follow the [device guide](../wiki/guides/en/products/watcherobot/device-guide.md#wifi) for phone QR provisioning. Connect the computer and robot to the same LAN, open **Desktop Link**, and read its current six-digit code:

```sh
watcherobot robot pair 123456
watcherobot robot status
```

Replace `123456` with the actual code and confirm a connected state. Older firmware may call this mode **Python SDK**.

Without a phone, run `watcherobot robot setup` on a Bluetooth-capable Windows/macOS computer and follow its prompts. Phone QR provisioning does not require computer Bluetooth.

## 3. Create and run an Application

```sh
watcherobot app init hello_robot
cd hello_robot
watcherobot app check .
watcherobot app run
```

The base template starts the application lifecycle; it does not move the robot automatically. Edit generated `app.py` and use `app.robot` inside `ApplicationContext.from_environment()`. Use `app.desktop` for desktop messages. Run synchronous device calls in `asyncio.to_thread(...)` to avoid blocking asynchronous channels.

**Start with `watcherobot app run`, not `python app.py`.** The Daemon owns connections and application lifecycle; the Application owns business logic. `app check` validates local project structure and configuration; confirm the actual behavior on your robot after launching.

## 4. Continue developing

- [Robot capabilities](../wiki/guides/en/products/watcherobot/capabilities.md): camera, audio, motion, lights, expressions, and inputs.
- [Create a voice conversation](../wiki/guides/en/products/watcherobot/voice.md): the built-in ASR, LLM, and TTS template.
- [SDK and Application architecture](../wiki/guides/en/sdk/index.md).
- [App & Firmware Store Publishing Guide](../wiki/guides/en/guide/marketplace.md): package, publish, and submit your app for Store review.
- [Python SDK source and full reference](https://github.com/orulink-ai/WatcheRobot_python_sdk).
- For Custom MCP or device firmware paths, see the [Development Overview](../wiki/guides/en/guide/develop.md).

For problems, record `watcherobot --version`, `watcherobot daemon status`, and `watcherobot robot status`. Do not launch competing Daemon versions; stopping or switching runtimes affects the active application.
