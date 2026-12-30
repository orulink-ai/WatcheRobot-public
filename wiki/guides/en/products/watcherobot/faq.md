English | [简体中文](../../../products/watcherobot/faq.md)

# Frequently Asked Questions (Q&A)

Answers to common questions about WatcheRobot Wi-Fi setup and downloads, voice and hardware limits, SDK & MCP development, and open-source resources.

## Getting Started, Wi-Fi & Downloads {#getting-started}

<div class="faq-group">
<details id="q-wifi-band">
<summary>Why can't my robot connect to Wi-Fi? Does it support 5 GHz Wi-Fi?</summary>

WatcheRobot currently supports **2.4 GHz Wi-Fi only (not 5 GHz)**. If setup fails, verify that 2.4 GHz is enabled on your router; on dual-band routers sharing one SSID, temporarily separate the 2.4 GHz and 5 GHz network names and retry.

See also: [Device Guide · Wi-Fi Setup](device-guide.md#wifi), [Troubleshooting](../../troubleshooting/index.md).

</details>
<details id="q-app-download">
<summary>Where do I download the mobile app and desktop client?</summary>

Visit [Software Downloads](../../guide/downloads.md) for the latest mobile app and Watcher Desktop packages for your region:

- **Mainland China**: Search `WatcheRobot` on the China Mainland App Store for iOS, or download the Android APK from [Software Downloads](../../guide/downloads.md).
- **Overseas (Global)**: Search `WatcheRobot` on your regional App Store for iOS, or search `WatcheRobot` on Google Play for Android (currently supported in the United States and Japan—check your store account region first).

See also: [Getting Started](../../guide/getting-started.md), [Device Guide](device-guide.md).

</details>
<details id="q-power-adapter">
<summary>Is a power adapter included in the box? What power supply should I use?</summary>

Retail packages include a USB-C cable and **do not include a wall power adapter (plug)**. Any standard **5V / 2A** USB power adapter or smartphone charger matching your regional outlet works—refer to your packing list for exact box contents.

</details>
<details id="q-standalone-regions">
<summary>Can the built-in AI Chat run standalone without a computer? Which regions are supported?</summary>

**Yes.** Once connected to 2.4 GHz Wi-Fi, the built-in AI Chat runs completely standalone without a Mac or PC.

- **Mainland China edition**: Provides official cloud services for Mainland China network environments.
- **Overseas (Global) edition**: Rolls out with supported launch regions; official cloud features are not currently supported in Europe. For Global JOBY firmware updates, visit [JOBY Support](joby-support.md).

</details>
<details id="q-audio-lag">
<summary>What if voice responses feel laggy or stutter?</summary>

Voice latency or stuttering is usually caused by local Wi-Fi signal quality, router congestion, or cross-region routing to cloud services. Confirm your 2.4 GHz connection is stable first; if the issue persists, collect your client and firmware versions via [Troubleshooting](../../troubleshooting/index.md) and ask in the [community](community.md#join).

</details>
</div>

## Voice, Vision & Hardware Limits {#capabilities}

<div class="faq-group">
<details id="q-voice-interrupt">
<summary>Can I interrupt AI Chat anytime with my voice?</summary>

The built-in AI Chat mode **does not currently support voice barge-in** (half-duplex audio). To stop an ongoing response immediately, **tap the robot's screen**.

See also: [Device Guide · Controls](device-guide.md#controls).

</details>
<details id="q-camera-video">
<summary>Can the robot analyze live camera video in real time? Is RTC supported?</summary>

With the official firmware and the [Python SDK](../../../../../docs/sdk.md), your app can **capture real-time still photos** from the camera for vision tasks, but **RTC and general continuous live video streaming are not currently supported**. If your scenario requires custom live video streaming, build custom device firmware using the [C SDK](../../../../../docs/embedded-sdk.md).

</details>
<details id="q-concurrency">
<summary>Can the camera, microphone, speaker, face tracking, expressions, and head motion run together?</summary>

All of these capabilities are supported within embedded hardware resource boundaries:

- **Standard audio playback and microphone recording cannot run simultaneously**;
- **On-device face tracking occupies both the camera and gimbal**, so do not send competing gimbal/head-motion commands while face tracking is active.

See also: [Robot Capabilities](capabilities.md).

</details>
<details id="q-external-hardware">
<summary>Can I attach an external HD camera, microphone array, or sensors? Are there expansion ports?</summary>

**No.** WatcheRobot does not currently support external hardware attachments and does not expose pinout, expansion I/O, or Grove ports. The robot uses its built-in camera and microphone.

</details>
<details id="q-baby-monitor">
<summary>Is WatcheRobot suitable as a baby or infant monitor?</summary>

Official features **do not provide infant-monitoring services**, and the robot should not be relied upon as a safety monitor. Developers with custom observation needs can build auxiliary tools using the open SDKs.

</details>
</div>

## Development, Custom Models & MCP {#development}

<div class="faq-group">
<details id="q-custom-llm">
<summary>Can I connect my own LLM inside the built-in AI Chat mode?</summary>

The built-in AI Chat mode **does not support swapping in custom LLMs directly**. To integrate your own LLM (including third-party cloud models, subject to your network, credentials, and regional availability), build a voice app with the [Python SDK](../../../../../docs/sdk.md) or custom firmware with the [C SDK](../../../../../docs/embedded-sdk.md).

See also: [Development Overview](../../guide/develop.md), [Python SDK Guide](../../../../../docs/sdk.md).

</details>
<details id="q-proactive-control">
<summary>Can I program proactive observation, proactive speech, and custom expressions, lights, or head motion?</summary>

**Yes.** Using the [Python SDK](../../../../../docs/sdk.md), your application can subscribe to low-level device events and proactively send commands for expressions, lights, speech playback, and head movements—enabling long-running standby, observation, and proactive conversation workflows.

See also: [Robot Capabilities](capabilities.md), [Voice Interaction](voice.md).

</details>
<details id="q-mac-pi-wifi-dev">
<summary>Are Apple Silicon (M-series) Macs and Raspberry Pi supported? Must USB stay plugged in?</summary>

Apple Silicon (M-series) Macs, Windows PCs, and Raspberry Pi boards are supported over **local Wi-Fi (LAN)**, so no permanent USB cable is required during runtime:

- **Mac / Windows**: Connect wirelessly over your local network using Watcher Desktop and the Python SDK.
- **Raspberry Pi**: Any Raspberry Pi with a compatible Python environment can connect over LAN.
- **Standalone custom apps on the robot**: To run your own program directly on the robot without a host computer, develop device firmware with the [C SDK](../../../../../docs/embedded-sdk.md).

See also: [Create with AI Agent](../../guide/create-with-agent.md), [C SDK Embedded Dev](../../../../../docs/embedded-sdk.md).

</details>
<details id="q-mcp-computer">
<summary>Do custom MCP tools require a running computer? Do they work if the computer shuts down?</summary>

**Yes, custom MCP tools currently rely on Watcher Desktop running on a computer on the same LAN.** If the computer shuts down or Watcher Desktop exits, custom MCP tools stop serving until the desktop client is running again.

See also: [Custom MCP Guide](../../guide/custom-mcp.md).

</details>
</div>

## Open-Source Scope & Schematics {#open-source}

<div class="faq-group">
<details id="q-open-source-schematics">
<summary>What is open-sourced, and where can I find the hardware schematics?</summary>

Openly published packages and source boundaries are:

- **Publicly available packages & open resources**: This repository and its releases publish **official ESP32 / STM32 binary firmware packages**, open-source **3D-printable structural models**, **chassis STM32 schematics and PCB fabrication files**, and the open-source **Python SDK & C SDK**.
- **Firmware source code**: Source code for the official ESP32-S3 and STM32 firmware is **not open-sourced**.
- **Head board schematics**: For the head ESP32-S3 and Himax schematics, refer to the official Seeed Studio SenseCAP Watcher open-source repository.

See also: [Hardware & Asset Index](../../../../../hardware/README.md), [DIY Reproduction Guide](../../guide/reproduction.md).

</details>
</div>

---

For step-by-step error recovery, see [Troubleshooting](../../troubleshooting/index.md). If your question is still unanswered, reach out via [Support and contribution](community.md#join) on WeChat, Discord, or GitHub Issues.
