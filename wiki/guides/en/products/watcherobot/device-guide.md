English | [简体中文](../../../products/watcherobot/device-guide.md)

# Device user guide

Power on, configure Wi-Fi, and connect your robot to a computer or phone. Layouts can vary by firmware and app version.

For the supplied decorative stickers, follow the illustrated [sticker application guide](../../guide/stickers.md).

## Network specifications {#network-specs}

| Item | Support |
| --- | --- |
| Wi-Fi band | **2.4 GHz only; 5 GHz Wi-Fi is not supported** |

Enable the 2.4 GHz network on a dual-band router. Here, 5 GHz refers to the Wi-Fi band, not 5G cellular service.

## Power and basic controls {#controls}

Press and hold the side dial for about **3 seconds** to power the device on or off. From the home screen, swipe left to open the feature menu and rotate the side dial to browse and select a mode; while in the menu or an active mode, swipe right (or swipe inward from the screen edge) to go back or exit.

<div class="device-guide-grid device-guide-controls">
<div class="device-guide-control-card">

![Press and hold the side dial for about 3 seconds](../../../../../docs/images/device/device-guide/power.gif)

**Power on / off**

Press and hold the side dial for about 3 seconds.

</div>
<div class="device-guide-control-card">

![Swipe left from the right side of the home screen to open the menu](../../../../../docs/images/device/device-guide/menu-swipe.gif)

**Swipe left for menu**

Swipe left from the right side of the home screen to open the menu.

</div>
<div class="device-guide-control-card">

![Rotate the side dial to browse and select a mode](../../../../../docs/images/device/device-guide/menu-select.gif)

**Select from menu**

Rotate the side dial to browse and select a mode.

</div>
<div class="device-guide-control-card">

![Swipe right from the menu or a mode screen to go back or exit](../../../../../docs/images/device/device-guide/exit-swipe.gif)

**Swipe right to exit**

Swipe right from the menu or a mode screen to go back or exit.

</div>
</div>

## Install a client {#install-app}

Go to [Software Downloads](../../guide/downloads.md) to get the mobile **WatcheRobot App** (Android APK / iOS App Store / TestFlight) and computer **Watcher Desktop** (Windows `.exe` / macOS `.dmg`) installers. Both **Mainland China** and **Overseas (Global)** editions are available there—their accounts and Store catalogs are separate, so choose the edition for your region before installing. Do not treat firmware ZIPs or SDK wheels as client installers.

## Configure Wi-Fi with a QR code {#wifi}

::: warning Check the Wi-Fi band before provisioning
**The robot connects to 2.4 GHz Wi-Fi only, not 5 GHz Wi-Fi.** Enable your router's 2.4 GHz network and select it for provisioning. If both bands share a name and provisioning fails, temporarily give the bands separate network names and retry with the 2.4 GHz network. Entering a network name manually does not enable 5 GHz support.
:::

### 1. Display the QR code on the robot

On first boot without saved Wi-Fi credentials, the robot opens provisioning automatically. You can also open **Settings → Wi-Fi**. Wait for Bluetooth advertising to be ready before scanning **Scan QR**.

Enable phone Bluetooth and grant the app Bluetooth and camera permissions. Scan **inside the WatcheRobot app**, not WeChat or the system camera. The code identifies the robot and does not contain your Wi-Fi password. A connected robot shows network details instead. Use **Disconnect** only to change networks: it clears the saved Wi-Fi credentials.

### 2. Scan with the phone app

Open the app, tap **Scan QR code**, and scan the code on the robot's screen. Wait while the app searches for the device.

### 3. Select a network and connect

Select your **2.4 GHz Wi-Fi network (5 GHz is not supported)**, or tap **Enter network manually** to enter its name. Enter the Wi-Fi password and wait for **Connected successfully**. Confirm **Connected** and an IP address on the robot. A wrong password or timeout is not success; follow the app error to retry.

Provisioning is separate from phone control. After success notification and Bluetooth release by the app, the robot can return home; a manually opened Wi-Fi information page may stay open.

::: tip
Do not provision again if the robot is already on the correct Wi-Fi. Before connecting a computer, make sure it and the robot are on the same local network.
:::

SDK provisioning is also available; see the local [Python SDK quick start](../../../../../docs/sdk.md). Installing the SDK is not required for phone QR provisioning.

## Connect a computer and SDK {#desktop}

1. Connect the computer and robot to the same local network.
2. Open **Desktop Link** on the robot.
3. Read the six-digit **PAIR CODE** shown on screen.

In Watcher Desktop, enter the code when prompted. For SDK access, first follow the [Python SDK installation instructions](../../../../../docs/sdk.md), then run:

```bash
watcherobot robot pair 123456
```

Replace `123456` with the robot's current code, not the example code above. Run `watcherobot robot status` to confirm the device is connected; saved pairing alone does not mean it is online. See [Getting started](../../guide/getting-started.md) for the full setup flow.

## Connect a phone {#phone}

1. Open **Phone Control** on the robot.
2. Read the **Device ID** on its screen.
3. Open the phone app, tap **Add Device**, select the matching Device ID, and follow the app prompts.

**Scan QR code** configures Wi-Fi; **Add Device** connects phone control mode. They are different actions.

For connection problems, see [Troubleshooting](../../troubleshooting/index.md).

Need a firmware update? Read the [flashing guide](../../../../../docs/flashing.md). Join our [WeChat community](community.md) to discuss usage and development.
