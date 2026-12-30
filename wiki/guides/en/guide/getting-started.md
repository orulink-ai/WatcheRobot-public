English | [简体中文](../../guide/getting-started.md)

# Getting started

This page is for users with a working, assembled robot. Start with power and networking; source downloads and reflashing are not prerequisites. To build your own robot, follow the [DIY build guide](reproduction.md).

## 1. Power on and install a client

Use stable power and a safe, level surface. Get the mobile app (WatcheRobot App) and computer client (Watcher Desktop) from [Software Downloads](downloads.md), choosing the edition and installer for your region and OS (see the [device guide](../products/watcherobot/device-guide.md) for hardware controls).

## 2. Configure Wi-Fi with a QR code

::: warning 2.4 GHz Wi-Fi only
**5 GHz Wi-Fi is not supported.** Enable and select your router's 2.4 GHz network before provisioning. If both bands share a name and provisioning fails, temporarily use separate names and retry with 2.4 GHz.
:::

First boot without saved credentials opens provisioning automatically. Alternatively open **Settings → Wi-Fi**. In the phone app, select **Scan QR code**, scan the robot, choose Wi-Fi, and enter the password. Wait for app success and Connected/IP on the robot.

See the [illustrated Wi-Fi guide](../products/watcherobot/device-guide.md#wifi). The phone needs Bluetooth and camera permissions; computer Bluetooth is not required. Do not repeatedly use Disconnect on a working network: it clears saved Wi-Fi.

## 3. Choose a connection

| Goal | Robot mode | Next step |
| --- | --- | --- |
| Computer client | Desktop Link | Same LAN; enter the six-digit robot code when prompted |
| Phone control | Phone Control | Tap Add Device in the app and match the Device ID |
| Develop an application | Desktop Link | Recommended: [create an app with an AI agent and Skill](create-with-agent.md), or use the [manual SDK steps](../../../../docs/sdk.md) |

After pairing, confirm that the robot appears online in your client, then select and launch an application.

## 4. Verify and continue

Check one expression, light effect, and small movement in a safe area using the [first-run check](../../../../docs/action-test.md). On a computer, select and start an installed official or custom Application in the client.

- Update firmware: [flashing](../../../../docs/flashing.md).
- App & firmware dev: choose Python SDK, Custom MCP, or C SDK in the [Development Overview](develop.md).
- Look up interfaces: [capabilities](../products/watcherobot/capabilities.md) and [voice conversations](../products/watcherobot/voice.md).
- Connection issues: [troubleshooting](../troubleshooting/index.md); join the community in [Support and contribution](../products/watcherobot/community.md).
