[English](../../en/products/watcherobot/device-guide.md) | 简体中文

# 设备使用指南

从开机、扫码配网，到连接电脑和手机。界面细节可能随固件和 App 版本变化。

随附装饰贴纸的使用方法见[贴纸粘贴教程](../../guide/stickers.md)，可按照片逐一对位粘贴。

## 网络技术参数 {#network-specs}

| 项目 | 支持情况 |
| --- | --- |
| Wi-Fi 频段 | **仅支持 2.4 GHz，不支持 5 GHz Wi-Fi** |

双频路由器需要开启 2.4 GHz 网络。这里的 5 GHz 指 Wi-Fi 频段，不是手机的 5G 移动网络。

## 开关机与基本操作 {#controls}

长按设备侧面的旋钮约 **3 秒**即可开机或关机。开机进入主界面后，向左滑动屏幕呼出功能菜单，转动侧面旋钮切换并选择对应模式；在菜单或功能模式界面中，向右滑动屏幕（或从屏幕边缘向内滑动）即可返回主界面或退出当前模式。

<div class="device-guide-grid device-guide-controls">
<div class="device-guide-control-card">

![长按侧面旋钮约 3 秒开机或关机](../../../../docs/images/device/device-guide/power.gif)

**开关机**

长按侧面旋钮约 3 秒开机或关机。

</div>
<div class="device-guide-control-card">

![在主界面从右侧向左滑动屏幕，呼出功能菜单](../../../../docs/images/device/device-guide/menu-swipe.gif)

**左滑出现菜单**

在主界面从右侧向左滑动屏幕，呼出功能菜单。

</div>
<div class="device-guide-control-card">

![转动侧面旋钮切换并选择对应模式](../../../../docs/images/device/device-guide/menu-select.gif)

**菜单选择**

转动侧面旋钮切换并选择对应模式。

</div>
<div class="device-guide-control-card">

![在菜单或模式界面向右滑动屏幕，返回主界面或退出当前模式](../../../../docs/images/device/device-guide/exit-swipe.gif)

**右滑退出**

在菜单或模式界面向右滑动屏幕，返回主界面或退出当前模式。

</div>
</div>

## 安装客户端 {#install-app}

前往[软件下载页](../../guide/downloads.md)获取手机端 **WatcheRobot App**（Android APK / iOS App Store / TestFlight）与电脑端 **Watcher Desktop**（Windows `.exe` / macOS `.dmg`）安装包。页面提供**中国大陆版**与**海外版（Global）**，两版账号与内置应用广场不互通，请按所在地区选择后安装；不要把固件 ZIP 或 SDK wheel 当作客户端安装包。

## 扫码配置 Wi-Fi {#wifi}

::: warning 配网前确认 Wi-Fi 频段
**设备只能连接 2.4 GHz Wi-Fi，无法连接 5 GHz Wi-Fi。** 请先确认路由器已开启 2.4 GHz 网络，并选择该网络配网。如果路由器将两个频段合并为同一个名称且配网失败，可暂时分开网络名称，再选择 2.4 GHz 网络重试；手动输入名称不能让设备连接 5 GHz 网络。
:::

### 1. 在机器人上打开配网二维码

首次启动且没有已保存的 Wi-Fi 时，设备会自动打开配网页。也可进入 **Settings → Wi-Fi**；等待蓝牙广播就绪后显示 **Scan QR** 和二维码。

打开手机蓝牙并允许 App 使用蓝牙和相机。请用 **WatcheRobot App 内扫码**，不是微信或系统相机；二维码仅用于识别目标设备，不包含 Wi-Fi 密码。设备已联网时显示网络信息而非二维码。只有需要更换网络时才点 **Disconnect**：它会清除已保存的 Wi-Fi。

### 2. 用手机 App 扫码

打开 App，点击 **Scan QR code**，扫描机器人屏幕上的二维码，等待搜索设备。

### 3. 选择网络并连接

选择要连接的 **2.4 GHz Wi-Fi（不支持 5 GHz）**；也可以点击 **Enter network manually** 手动输入网络名称。输入 Wi-Fi 密码，等待 App 显示 **Connected successfully**，并确认设备显示 **Connected** 和 IP 地址。错误密码或连接超时不能当作成功；按 App 的错误提示重试。

扫码配网不等于进入手机控制模式。成功通知完成且 App 释放蓝牙后，设备可返回主界面；手动打开的 Wi-Fi 信息页不保证自动退出。

::: tip
机器人已连入正确 Wi-Fi 时，无需重新配网。连接电脑前，请让电脑和机器人处于同一局域网。
:::

SDK 也提供配网方式，见本站 [Python SDK 快速开始](../../../../docs/sdk_zh.md)。手机扫码配网不需要先安装 SDK。

## 连接电脑与 SDK {#desktop}

1. 确认电脑和机器人处于同一局域网。
2. 在机器人上进入 **Desktop Link**。
3. 查看屏幕上的 **PAIR CODE** 六位配对码。

使用 Watcher Desktop 时，按客户端提示输入配对码。使用 SDK 时，先按 [Python SDK 快速开始](../../../../docs/sdk_zh.md)完成安装，再在终端执行：

```bash
watcherobot robot pair 123456
```

将 `123456` 替换为设备当前显示的配对码，不要照抄示例中的号码。再运行 `watcherobot robot status` 确认设备已连接；保存配对关系不等于设备当前在线。完整接入步骤见[快速开始](../../guide/getting-started.md)。

## 连接手机 {#phone}

1. 在机器人上进入 **Phone Control**。
2. 查看设备屏幕上的 **Device ID**。
3. 打开手机 App，点击 **Add Device**，选择与屏幕 Device ID 一致的设备，按 App 提示完成连接。

**Scan QR code** 用于配置 Wi-Fi，**Add Device** 用于连接手机控制模式，两者不是同一个操作。

连接遇到问题时，查看[故障排查](../../troubleshooting/index.md)。

需要更新固件？查看[烧录指南](../../../../docs/flashing_zh.md)。欢迎[加入微信社区](community.md)，交流使用和开发经验。
