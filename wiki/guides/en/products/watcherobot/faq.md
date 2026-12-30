English | [简体中文](../../../products/watcherobot/faq.md)

# Frequently Asked Questions (Q&A)

This page collects the most common questions about everyday WatcheRobot use, hardware capability boundaries, application development, and open-source resources. For step-by-step error recovery, see [Troubleshooting](../../troubleshooting/index.md).

## Getting Started, Wi-Fi & Downloads {#getting-started}

### Why can't my robot connect to Wi-Fi? Does it support 5 GHz Wi-Fi?

WatcheRobot currently supports **2.4 GHz Wi-Fi only (not 5 GHz)**. If Wi-Fi setup fails, verify that 2.4 GHz is enabled on your router; on dual-band routers sharing one SSID, temporarily split the 2.4 GHz and 5 GHz network names and retry. Full provisioning steps are in the [Device Guide](device-guide.md#wifi).

### Where do I download the mobile app and desktop client?

Visit [Software Downloads](../../guide/downloads.md) for the latest mobile and desktop releases:

- **Mainland China**: Search `WatcheRobot` on the China Mainland App Store for iOS, or download the Android package from [Software Downloads](../../guide/downloads.md).
- **Overseas (Global)**: Search `WatcheRobot` on your regional App Store for iOS, or search `WatcheRobot` on Google Play for Android (currently available in the United States and Japan—check your store account region before downloading).

For first-time startup, touch gestures, and pairing, see [Getting Started](../../guide/getting-started.md) and the [Device Guide](device-guide.md).

### Is a power adapter included in the box? What power supply should I use?

Retail packages include a USB-C cable and **do not include a wall power adapter (plug)**. Use any standard **5V / 2A** USB power adapter or smartphone charger matching your regional outlet standard, and refer to the packing list for exact box contents.

### Can the built-in AI Chat run standalone without a computer? Which regions are supported?

**Yes.** Once connected to 2.4 GHz Wi-Fi, the built-in AI Chat mode runs standalone without a Mac or PC.

- **Mainland China edition**: Provides official cloud services for Mainland China network environments.
- **Overseas (Global) edition**: Official services roll out with supported launch regions; official cloud features are not currently supported in Europe. For Overseas JOBY edition firmware updates, visit [JOBY Support](joby-support.md).

### What if voice responses feel laggy or stutter?

Check your 2.4 GHz Wi-Fi signal quality and local network route first—cross-region connections can introduce noticeable latency or stuttering. If the issue persists, gather your firmware/client versions and check [Troubleshooting](../../troubleshooting/index.md) or ask in the [community](community.md#join).

## Voice, Vision & Hardware Capabilities {#capabilities}

### Can I interrupt AI Chat anytime with my voice?

The built-in AI Chat mode **does not currently support voice barge-in**. To interrupt an ongoing response, **tap the robot's screen**.

### Can the robot analyze live camera video in real time?

With the official firmware and the [Python SDK](../../../../../docs/sdk.md), you can **capture real-time still photos** from the camera for vision tasks, but **continuous live video streaming is not supported**. If your application requires a live video stream, build custom device firmware using the [C SDK](../../../../../docs/embedded-sdk.md).

### Can the camera, microphone, speaker, face tracking, expressions, and head motion run at the same time?

All of these capabilities are supported, with embedded hardware resource boundaries:

- **Standard audio playback and microphone recording cannot run simultaneously**;
- **Face tracking and head servo motion can run at the same time**.

See [Robot Capabilities](capabilities.md) for the full capability overview.

### Can I attach an external HD camera, microphone array, or sensors directly to the robot?

**No.** The robot does not expose external expansion I/O or Grove ports and does not support directly attaching external cameras or microphone arrays; it uses its built-in camera and microphone.

### Is WatcheRobot suitable as a baby or infant monitor?

Official features **do not provide infant-monitoring services**, and the robot should not be relied on as a safety monitor. Developers with custom observation needs may build their own auxiliary tools using the open SDKs.

## Development, Custom Models & MCP {#development}

### Can I connect my own LLM inside the built-in AI Chat mode?

The built-in AI Chat mode **does not support swapping in custom LLMs**. To integrate your own LLM (subject to your model service, network access, credentials, and regional compliance), build a custom voice application with the [Python SDK](../../../../../docs/sdk.md) or write custom device firmware with the [C SDK](../../../../../docs/embedded-sdk.md).

### Can I program long standby, proactive observation, and proactive conversation?

**Yes.** Using the [Python SDK](../../../../../docs/sdk.md), your application can subscribe to low-level device events and proactively trigger expressions, lights, speech playback, and head movements. See [Robot Capabilities](capabilities.md) and [Voice Interaction](voice.md).

### Are Apple Silicon (M-series) Macs and Raspberry Pi supported? Does USB have to stay plugged in?

- **Mac / Windows**: Apple Silicon (M-series) Macs and Windows PCs are supported. Python SDK development connects over **local Wi-Fi (LAN)**, so no continuous USB cable is required.
- **Raspberry Pi**: Any Raspberry Pi with a compatible Python environment can also connect and control the robot over LAN.
- **Standalone custom apps on the robot**: To run your own program directly on the robot without a host computer, develop device firmware with the [C SDK](../../../../../docs/embedded-sdk.md).

### Do custom MCP tools require a running computer? Do they keep working if the computer turns off?

**Yes, custom MCP tools currently depend on a computer on the same LAN running Watcher Desktop.** When the computer shuts down or Watcher Desktop exits, custom MCP tools stop serving. See the [Custom MCP Guide](../../guide/custom-mcp.md) for setup details.

## Open-Source Scope & Schematics {#open-source}

### What is open-sourced, and where can I find the hardware schematics?

- **This repository**: Publishes ESP32 and STM32 firmware, open-source 3D-printable structural models, and chassis STM32 schematics and manufacturing files—start from the [Hardware & Asset Index](../../../../../hardware/README.md).
- **Head board schematics**: For the head ESP32-S3 and Himax schematics, refer to the official Seeed Studio SenseCAP Watcher open-source repository.
