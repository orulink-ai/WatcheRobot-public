[English](action-test.md) | 简体中文

# 首次运行检查

完成烧录和 SD 卡准备后再上电，做一次最小检查：

1. 屏幕进入正常界面，没有停留在黑屏或反复重启。
2. 按[设备使用指南](../wiki/guides/products/watcherobot/device-guide.md)选择入口：手机使用 Phone Control，电脑/SDK 先完成配网再打开 Desktop Link。
3. 确认所选客户端已显示为“已连接”状态，而不仅是扫描到设备或保存了配对记录。
4. 分别播放表情和音效，确认屏幕与扬声器；不是每个表情都自带声音。
5. 分别测试一次灯效和一次小幅运动，确认灯光显示与底盘舵机响应均正常。
6. 使用 SDK 时，运行 `watcherobot robot status`，确认能返回设备状态。

任一步失败时，先记录失败步骤和屏幕或脚本提示，再回到[烧录指南](flashing_zh.md)对应章节检查。
