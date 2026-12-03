English | [简体中文](../../guide/develop.md)

# Development Overview

WatcheRobot supports **three independent App & Firmware Dev paths**. Pick the route that matches your goal and background instead of hunting across scattered pages.

::: tip Building your first app?
Once your robot is on Wi-Fi and paired via **Desktop Link**, **start with Path 1 (Python SDK + AI Agent + Skill)** to generate and test an app in minutes. Haven't set up the robot yet? Follow [Getting started](getting-started.md) first.
:::

## Three development paths {#paths}

<div class="dev-paths">
<div class="dev-path-card is-recommended">
<div class="dev-path-head">

### 1. Python SDK {#path-python-sdk}

<p class="dev-path-badge">Recommended for beginners / Fast app building</p>
</div>

Write or AI-generate computer-side Python Applications that control the display, audio, camera, lights, and servos through Watcher Desktop.

<div class="dev-path-meta">

**Best for** Beginners or developers building desktop interactive apps, vision workflows, or custom voice chat quickly

**Highlights** Copy one prompt for AI-assisted coding and local checks, or program against the Python SDK directly

**Firmware impact** None—runs against the official stock firmware

</div>
<div class="dev-path-actions">

[Start with AI Agent + Skill](create-with-agent.md)

[Manual Python SDK docs](../../../../docs/sdk.md)

</div>
</div>
<div class="dev-path-card">
<div class="dev-path-head">

### 2. Custom MCP integration {#path-custom-mcp}

<p class="dev-path-badge">AI toolchains & external capabilities</p>
</div>

Connect local scripts, CLI tools, internal APIs, or community MCP servers directly to WatcheRobot over **Model Context Protocol (MCP)** so the robot's AI runtime discovers and invokes them on demand.

<div class="dev-path-meta">

**Best for** Developers with existing AI workflows, agent tools, or private services who want to extend WatcheRobot with external tools

**Highlights** Native managed `stdio` (`mcp.json`), Streamable HTTP / SSE, 5 curated presets, and Hybrid Tool Search routing

**Firmware impact** None—no firmware edits or cloud backend skill changes required

</div>
<div class="dev-path-actions">

[Custom MCP developer guide](custom-mcp.md)

[Set up Wi-Fi & pairing first](getting-started.md)

</div>
</div>
<div class="dev-path-card">
<div class="dev-path-head">

### 3. C SDK (Preview) {#path-c-sdk}

<p class="dev-path-badge">Preview / Hardware & embedded</p>
</div>

Develop C/C++ device-side firmware directly on WatcheRobot's ESP32-S3 with ESP-IDF for standalone peripheral and scheduling control.

<div class="dev-path-meta">

**Best for** Embedded developers comfortable with ESP32-S3, ESP-IDF, C/C++, and hardware bring-up

**Highlights** Standalone [WatcheRobot_c_sdk](https://github.com/orulink-ai/WatcheRobot_c_sdk) repo with zero computer-side Runtime/Daemon dependency

**Firmware impact** Replaces the stock app and partition table; verify compatibility and back up recovery images first

</div>
<div class="dev-path-actions">

[Embedded C SDK docs](../../../../docs/embedded-sdk.md)

[Hardware build guide](reproduction.md)

</div>
</div>
</div>

## Path comparison {#comparison}

| Dimension | 1. Python SDK (Recommended) | 2. Custom MCP integration | 3. C SDK (Preview) |
| --- | --- | --- | --- |
| **Where code runs** | Computer (Watcher Desktop + SDK Daemon) | Computer or LAN server (proxied via Watcher Desktop) | On-device (ESP32-S3) |
| **Learning curve** | Low (AI Agent + Skill scaffolding available) | Medium (`mcp.json`, JSON-RPC, or existing MCP server) | High (ESP-IDF, C/C++, serial flashing) |
| **Typical use cases** | Standalone interactive apps, custom voice chat, vision + motion choreography | Connect local files, web fetch, databases, or private APIs as robot tools | Replace stock firmware app, customize low-level peripheral loops |
| **Firmware impact** | No reflashing needed | No reflashing needed | Replaces stock app and partition table; back up first |

## Further reading and safety {#further-reading}

- **Deeper Python SDK docs:** Architecture and lifecycle in [SDK and Applications](../sdk/index.md); device interfaces and limits in [Robot capabilities](../products/watcherobot/capabilities.md); customizable ASR → LLM → TTS voice flow in [Create a voice conversation](../products/watcherobot/voice.md).
- **Hardware & flashing tutorials:** For physical assembly or firmware flashing, see the [DIY Build Guide](reproduction.md) and [Flashing and First Use](../../../../docs/flashing.md) (or browse **Hardware & Tutorials** in the sidebar for PCB, assembly, SD card, and sticker guides).

::: warning Physical motion safety
Whichever path drives the body servos, current servos **do not report physical position feedback**. A successful command, ACK, or timeout does not prove arrival or a physical stop. Clear the full travel range before testing motion and observe the hardware directly.
:::
