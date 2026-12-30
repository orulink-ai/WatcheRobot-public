---
pageClass: agent-onboarding
---

# Create an app with an AI agent

Copy one prompt to your AI and let it help you build your first robot app.

::: tip Before you start
- Windows / macOS and Python 3.10–3.12; ask your AI to help prepare anything missing.
- A tool that can read URLs, edit files and run commands, such as Codex, Claude Code or TRAE; allow project dependency downloads.
- You can generate code without a robot; connect one later to test real effects.
:::

## 01 · Copy to your AI

<SkillPrompt english />

::: details What if the download fails?
[Download the complete Skill ZIP](/downloads/watche-robot-app.zip), extract it and give your AI the local `watche-robot-app` folder. Ask it to read `SKILL.md` and retain all templates, references and scripts.

You may also <a href="/downloads/watche-robot-app/SKILL.md" download>download raw SKILL.md</a>, but that file alone cannot replace the complete bundle. If your AI cannot reach the link, use the local folder. References in the bundle are currently in Chinese; the AI needs to read or translate them.
:::

## 02 · Let your AI deliver

Your AI will tell you where the project is, how to start it and what has not been verified on hardware. Have it complete code and local checks first, then help connect and run the robot after your confirmation.

## 03 · Connect and check the real experience

::: warning Motion safety first
Current servos have no physical position feedback—a command acknowledgment or timeout does not guarantee the robot has reached its target or stopped moving. Clear the full travel range and watch the robot directly.
:::

See the [Python SDK Quick Start](/en/docs/sdk) for connection. Check each feature your app uses:

- **Photos:** inspect an actual photo captured during this test.
- **Audio:** listen to the expected content; errors should be clear.
- **Lights / motion:** observe the intended effect and safe range; an ACK is not a measured position.
- **Repeated triggers:** no conflicting stacked tasks; failures allow explicit retries.
- **Stop:** confirm the app exits cleanly and releases resources (such as camera, audio, or gimbal) without affecting other apps.

## Need more capabilities?

[Capabilities and APIs](/en/products/watcherobot/capabilities) · [Voice applications](/en/products/watcherobot/voice) · [Support and contribution](/en/products/watcherobot/community)

This guide creates computer-side Python apps. For Custom MCP or device firmware paths, see the [Development Overview](/en/guide/develop).
