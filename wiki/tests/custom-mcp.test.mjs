import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildSidebar } from '../navigation.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = path => readFile(resolve(root, path), 'utf8');

test('custom MCP developer guide is bilingual, covers shipped HTTP + native stdio + curated presets + hybrid Tool Search, and preserves public hygiene', async () => {
  const expectedSections = [
    'overview',
    'desktop-setup',
    'curated-presets',
    'quickstart',
    'best-practices',
    'publish-and-share',
    'tool-search-routing',
    'protocol-contract',
    'http-bridging',
    'testing-and-troubleshooting',
    'related',
  ];

  for (const lang of ['zh', 'en']) {
    const path = `wiki/guides/${lang === 'en' ? 'en/' : ''}guide/custom-mcp.md`;
    const text = await read(path);

    assert.match(text, /^---\r?\npageClass: agent-onboarding\r?\n---/, path);
    if (lang === 'zh') {
      assert.ok(text.includes('[English](../en/guide/custom-mcp.md) | 简体中文'), path);
    } else {
      assert.ok(text.includes('English | [简体中文](../../guide/custom-mcp.md)'), path);
    }

    assert.deepEqual([...text.matchAll(/^## .+\{#([^}]+)\}/gm)].map(m => m[1]), expectedSections, path);
    assert.match(text, /<McpPrompt/);
    assert.match(text, /\/downloads\/watche-custom-mcp\.zip/);
    assert.match(text, /\/downloads\/watche-custom-mcp\/SKILL\.md/);
    assert.ok(text.includes(lang === 'zh' ? 'AI 对话' : 'AI Chat'), `${path} missing AI conversation mode explanation`);
    const setupPrereq = (text.split('{#desktop-setup}')[1]?.split('\n## ')[0] ?? '').split(/\n### (?:第 1 步|Step 1|1\.)/)[0];
    assert.match(setupPrereq, /扫码配网.*绑定|账号绑定|QR.*bind|binds.*account/i, `${path} #desktop-setup prereq missing QR provisioning account binding`);
    assert.match(setupPrereq, /同区域|same-region/i, `${path} #desktop-setup prereq missing same-region check`);
    assert.match(setupPrereq, /同一.*账号|same.*account/i, `${path} #desktop-setup prereq missing same-account check`);
    assert.match(setupPrereq, /局域网|LAN/i, `${path} #desktop-setup prereq missing LAN check`);
    assert.match(setupPrereq, /在线|online/i, `${path} #desktop-setup prereq missing online device check`);
    assert.match(setupPrereq, /无需.*Desktop Link|without.*Desktop Link|no Desktop Link/i, `${path} #desktop-setup prereq must state Desktop Link is not required`);
    assert.doesNotMatch(setupPrereq, /已通过 Desktop Link 配对|完成 Desktop Link 配对|paired via Desktop Link|Desktop Link pairing complete/i, `${path} #desktop-setup prereq must not require Desktop Link pairing`);

    for (const token of [
      // Protocol versions (HTTP + stdio)
      '2024-11-05',
      '2025-03-26',
      '2025-06-18',
      '2025-11-25',
      'notifications/initialized',
      'tools/list',
      'tools/call',
      'Mcp-Session-Id',
      'Authorization: Bearer',
      // Budgets & limits
      '512 KB',
      '64 KiB',
      '48 KiB',
      'desktop_mcp_',
      // Native stdio & security guardrails
      'mcp.json',
      'mcpServers',
      'stderr',
      'SHA-256',
      'LD_',
      'DYLD_',
      'BASH_FUNC_',
      'NODE_OPTIONS',
      'PYTHONPATH',
      '300',
      '45',
      '12',
      '2,048',
      // Curated community stdio presets & preflight
      'Filesystem',
      'Fetch',
      'Memory',
      'Time',
      'GitHub',
      'npx',
      'uvx',
      // Hybrid Tool Search meta-gateway
      'Tool Search',
      'desktop_mcp_search_tools',
      'desktop_mcp_invoke_tool',
      // Starter SDKs & optional HTTP bridge
      'FastMCP',
      'StreamableHTTPServerTransport',
      'supergateway',
      'mcp-proxy',
    ]) {
      assert.ok(text.includes(token), `${path} missing ${token}`);
    }

    // Native stdio and Hybrid Tool Search are shipped capabilities — never describe them as planned/unsupported.
    assert.doesNotMatch(
      text,
      /规划中能力|当前版本尚未提供|当前仅直接连接|不支持本机\s*`?stdio`?|Planned capabilities|not yet shipped|not available in the current release|currently connects only to/i,
      `${path} still contains stale planned/unsupported language`,
    );

    // Curated presets section must document all 5 presets, the 22-tool combined default, 20-tool direct threshold, and Hybrid routing (without stale 25 direct budget).
    const presetsSection = text.split('{#curated-presets}')[1].split('\n## ')[0];
    for (const preset of ['Filesystem', 'Fetch', 'Memory', 'Time', 'GitHub']) {
      assert.ok(presetsSection.includes(preset), `${path} curated-presets missing ${preset}`);
    }
    assert.match(presetsSection, /22/, `${path} curated-presets missing 22-tool combined default`);
    assert.match(presetsSection, /20/, `${path} curated-presets missing 20-tool direct threshold`);
    assert.match(presetsSection, /混合|Hybrid/i, `${path} curated-presets missing Hybrid routing explanation`);
    assert.doesNotMatch(presetsSection, /\b25\b/, `${path} curated-presets must not contain stale 25 direct budget`);
    assert.doesNotMatch(text, /25 个.*直出|25-tool.*direct/i, `${path} must not contain stale 25-tool direct budget claim`);

    // Hybrid routing section must document thresholds (20 tools / 48 KiB / 12 pinned / 64 KiB).
    const routingSection = text.split('{#tool-search-routing}')[1].split('\n## ')[0];
    assert.match(routingSection, /20/, path);
    assert.match(routingSection, /48 KiB/, path);
    assert.match(routingSection, /12/, path);
    assert.match(routingSection, /desktop_mcp_search_tools/, path);
    assert.match(routingSection, /desktop_mcp_invoke_tool/, path);

    // Protocol contract must distinguish China (JoyInside) standalone-page delivery (64 KiB) vs Overseas (Xiaozhi) 5,984 / 63 checks.
    const protocolSection = text.split('{#protocol-contract}')[1]?.split('\n## ')[0] ?? '';
    assert.match(protocolSection, /JoyInside/, `${path} #protocol-contract missing JoyInside`);
    assert.match(protocolSection, /单独成页|standalone page/i, `${path} #protocol-contract missing standalone page delivery for JoyInside`);
    assert.match(protocolSection, /64 KiB/, `${path} #protocol-contract missing 64 KiB limit`);
    assert.match(protocolSection, /小智|Xiaozhi/i, `${path} #protocol-contract missing Xiaozhi / Overseas firmware check`);
    assert.match(protocolSection, /5,984/, `${path} #protocol-contract missing 5,984-byte tool limit`);
    assert.match(protocolSection, /63/, `${path} #protocol-contract missing 63-char alias limit`);
    assert.doesNotMatch(
      text,
      /任一工具超限会导致机器人拒收目录|Exceeding this causes ESP32 to drop the catalog/i,
      `${path} still contains blanket ESP32 drop-catalog claim`,
    );

    // HTTP template security hardening & safe bridge flags.
    assert.match(text, /\btimingSafeEqual\b/, `${path} HTTP template missing timingSafeEqual`);
    assert.match(text, /\bALLOWED_HOSTS\b/, `${path} HTTP template missing ALLOWED_HOSTS DNS rebinding guard`);
    assert.match(text, /\bMCP_BEARER_TOKEN\b/, `${path} HTTP template missing MCP_BEARER_TOKEN`);
    assert.match(text, /!IS_LOOPBACK\s*&&\s*!API_TOKEN/, `${path} HTTP template missing !IS_LOOPBACK && !API_TOKEN guard`);
    assert.doesNotMatch(text, /--pass-environment/, `${path} must not contain --pass-environment`);

    // Public-repo hygiene: zero internal repo names, internal files, private links, product IDs, local paths, or ports.
    assert.doesNotMatch(
      text,
      /feishu\.cn|D:\\|C:\\|local-mcp\.json|local-mcp\.jsonl|PR #|WatcheRobot_client|WatcheRobot-Workspace|WatcheRobot_esp32|dev_log|12336|12656|\bCOM\d+\b|192\.168\./,
      `${path} contains disallowed internal/private reference`,
    );

    const developGuide = await read(`wiki/guides/${lang === 'en' ? 'en/' : ''}guide/develop.md`);
    assert.match(developGuide, /custom-mcp\.md/, lang);
  }
  const component = await read('wiki/.vitepress/theme/McpPrompt.vue');
  assert.match(component, /window\.location\.origin/);
  assert.match(component, /navigator\.clipboard\.writeText/);
  assert.match(component, /document\.execCommand\('copy'\)/);
  assert.match(component, /v-model="requirement"/);
  assert.match(component, /<details class="customize">/);
  assert.match(component, /:disabled="!prompt"/);
  await access(resolve(root, 'wiki/downloads/watche-custom-mcp/SKILL.md'));
  for (const ref of ['server-templates', 'protocol-and-limits', 'desktop-and-sharing']) {
    await access(resolve(root, `wiki/downloads/watche-custom-mcp/references/${ref}.md`));
  }
});

test('custom MCP guide sits directly under App & Firmware Dev, separate from User guides', () => {
  for (const lang of ['zh', 'en']) {
    const prefix = lang === 'en' ? '/en' : '';
    const catalog = ['/guide/getting-started', '/guide/develop', '/guide/custom-mcp', '/docs/sdk'].map(route => ({
      lang,
      route: prefix + route,
      title: route,
    }));
    const groups = buildSidebar(catalog, lang)[0].items;
    const guides = groups.find(g => g.text === (lang === 'zh' ? '使用指南' : 'User guides'));
    assert.deepEqual(
      guides.items.map(i => i.link),
      [prefix + '/guide/getting-started'],
    );
    const dev = groups.find(g => g.text === (lang === 'zh' ? '应用与固件开发' : 'App & Firmware Dev'));
    assert.equal(dev.link, prefix + '/guide/develop');
    assert.ok(dev.items.some(i => i.link === prefix + '/guide/custom-mcp' && !i.items));
  }
});
