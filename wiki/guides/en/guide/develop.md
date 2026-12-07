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

<p class="dev-path-badge">Extend built-in AI Chat</p>
</div>

Plug local scripts, files, or private APIs directly into WatcheRobot's **built-in embedded AI Chat mode**, so talking naturally to the robot invokes your tools on demand.

<div class="dev-path-meta">

**Best for** Developers with existing scripts, workflows, or private APIs who want to invoke them inside built-in AI Chat

**Highlights** Configured in Watcher Desktop → AI Tools via native stdio, HTTP, or 5 built-in presets—no separate desktop app needed

**Firmware impact** None—no stock firmware reflashing or cloud skill edits required

</div>
<div class="dev-path-actions">

[Custom MCP developer guide](custom-mcp.md)

[Set up Wi-Fi & pairing first](getting-started.md)

</div>
</div>
<div class="dev-path-card">
<div class="dev-path-head">

### 3. C SDK {#path-c-sdk}

<p class="dev-path-badge">Hardware & embedded</p>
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

## Audience & Path Comparison {#comparison}

| Dimension | 1. Python SDK (Recommended) | 2. Custom MCP integration | 3. C SDK |
| --- | --- | --- | --- |
| **Audience** | Beginners, makers, and Python developers building standalone interactive desktop apps | Developers with existing scripts, AI workflows, or private APIs extending built-in AI Chat | Embedded engineers familiar with ESP32-S3, ESP-IDF, and C/C++ |
| **AI Skill Support** | Supported (copy one prompt to let an AI agent generate and check code) | Supported (copy one prompt to build custom servers and config snippets) | Manual workflow (standard ESP-IDF build and flash process) |
| **Prerequisites** | Robot on Wi-Fi and paired via Desktop Link; Windows / macOS (Python 3.10–3.12) | Robot bound to your account via phone QR Wi-Fi provisioning, same-region Watcher Desktop signed into the same WatcheRobot account on the same LAN with the robot online (auto-connects with no Desktop Link pairing needed; Node.js or uv for community presets) | USB cable, matching ESP-IDF toolchain, and backed-up recovery images |
| **Where It Runs** | Standalone Python app on your computer (controls robot via Watcher Desktop) | Local subprocess or LAN server (bridged by Watcher Desktop into built-in AI Chat mode) | Directly on the robot's ESP32-S3 hardware |
| **Best Suited For** | Standalone desktop apps, custom-model voice flows, vision + motion choreography | Triggering local files/notes, web fetch, GitHub, or private APIs by talking in AI Chat mode | Replacing stock firmware, low-level display, audio, or motion control |
| **Not Suited For** | Standalone on-device firmware running with no computer | Custom standalone device firmware completely independent of built-in AI Chat | Quick computer-side prototypes with zero embedded setup |
| **Firmware Impact & Risk** | None (runs against official stock firmware) | None (no firmware or cloud skill changes) | Replaces stock app and partition table; verify compatibility and back up first |
| **Store & Sharing** | Publish to [App & Firmware Store](marketplace.md) (with optional firmware linkage) | Import into Watcher Desktop; share via npm / PyPI or hosted HTTP endpoints | Package as a full archive for [App & Firmware Store](marketplace.md) (USB flash only) |

## Visual Step-by-Step Guide {#visual-guide}

<div class="dev-visual-flows">
<div class="dev-flow-row is-recommended">
<div class="dev-flow-head">

1. Python SDK (Recommended)

[Start with AI Skill →](create-with-agent.md)
</div>
<div class="dev-flow-steps">
<div class="dev-flow-step">

**01** Connect & pair

Put the robot on Wi-Fi and pair via Desktop Link on the same LAN.
</div>
<div class="dev-flow-step">

**02** Generate with AI Skill

Copy the prompt for AI-assisted coding and local checks, or use manual SDK docs.
</div>
<div class="dev-flow-step">

**03** Verify & publish

Test motion, audio, and photos in a clear area, then submit to the Store if desired.
</div>
</div>
</div>
<div class="dev-flow-row">
<div class="dev-flow-head">

2. Custom MCP integration

[Open Custom MCP guide →](custom-mcp.md)
</div>
<div class="dev-flow-steps">
<div class="dev-flow-step">

**01** Sign in & open AI Tools

After phone QR Wi-Fi provisioning binds the robot to your account, sign into the same WatcheRobot account in same-region Watcher Desktop on the same LAN while online (no Desktop Link pairing needed), then open AI Tools.
</div>
<div class="dev-flow-step">

**02** Enable presets or build

Turn on the 5 built-in presets, or use the MCP Skill to write a custom server.
</div>
<div class="dev-flow-step">

**03** Sync & test in AI Chat

Click Sync tools until synced to the cloud, then talk to the robot in AI Chat mode to verify.
</div>
</div>
</div>
<div class="dev-flow-row">
<div class="dev-flow-head">

3. C SDK (Embedded Hardware)

[Open Embedded C SDK docs →](../../../../docs/embedded-sdk.md)
</div>
<div class="dev-flow-steps">
<div class="dev-flow-step">

**01** Set up & back up

Install the required ESP-IDF, verify hardware compatibility, and save recovery images.
</div>
<div class="dev-flow-step">

**02** Start with display sample

Build and flash the non-moving display example from the standalone repo root first.
</div>
<div class="dev-flow-step">

**03** Flash & publish

Verify hardware checks in a clear area, then package a full archive for the Store.
</div>
</div>
</div>
</div>

## Further reading and safety {#further-reading}

- **Deeper Python SDK docs:** Architecture and lifecycle in [SDK and Applications](../sdk/index.md); device interfaces and limits in [Robot capabilities](../products/watcherobot/capabilities.md); customizable ASR → LLM → TTS voice flow in [Create a voice conversation](../products/watcherobot/voice.md).
- **Publishing to the Store:** To package and submit desktop apps, ESP32-S3 firmware, or linked app + firmware updates, see the [App & Firmware Store Publishing Guide](marketplace.md).
- **Hardware & flashing tutorials:** For physical assembly or firmware flashing, see the [DIY Build Guide](reproduction.md) and [Flashing and First Use](../../../../docs/flashing.md) (or browse **Hardware & Tutorials** in the sidebar for PCB, assembly, SD card, and sticker guides).

::: warning Physical motion safety
Whichever path drives the body servos, current servos **do not report physical position feedback**. A successful command, ACK, or timeout does not prove arrival or a physical stop. Clear the full travel range before testing motion and observe the hardware directly.
:::
