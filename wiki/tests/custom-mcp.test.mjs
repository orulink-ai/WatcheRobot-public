import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildSidebar } from '../navigation.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = path => readFile(resolve(root, path), 'utf8');

test('custom MCP developer guide is bilingual, grounded in desktop/ESP32 contracts, and marks planned features clearly', async () => {
  const expectedSections = [
    'overview',
    'protocol-contract',
    'quickstart',
    'best-practices',
    'desktop-setup',
    'stdio-and-roadmap',
    'testing-and-troubleshooting',
    'related',
  ];

  for (const lang of ['zh', 'en']) {
    const path = `wiki/guides/${lang === 'en' ? 'en/' : ''}guide/custom-mcp.md`;
    const text = await read(path);

    if (lang === 'zh') {
      assert.ok(text.startsWith('[English](../en/guide/custom-mcp.md) | 简体中文'), path);
    } else {
      assert.ok(text.startsWith('English | [简体中文](../../guide/custom-mcp.md)'), path);
    }

    assert.deepEqual([...text.matchAll(/^## .+\{#([^}]+)\}/gm)].map(m => m[1]), expectedSections, path);

    for (const token of [
      '2025-03-26',
      '2025-06-18',
      '2025-11-25',
      'notifications/initialized',
      'tools/list',
      'tools/call',
      'Mcp-Session-Id',
      'Authorization: Bearer',
      '512 KB',
      '64 KiB',
      'desktop_mcp_',
      'FastMCP',
      'StreamableHTTPServerTransport',
      'supergateway',
      'mcp-proxy',
      'Tool Search',
    ]) {
      assert.ok(text.includes(token), `${path} missing ${token}`);
    }

    // Planned capabilities must be explicitly disclosed as planned, never shipped.
    const roadmap = text.split('{#stdio-and-roadmap}')[1].split('\n## ')[0];
    assert.match(roadmap, /规划中|Planned/i, path);
    assert.match(roadmap, /stdio/i, path);
    assert.match(roadmap, /Tool Search/, path);

    // No internal/private links or local paths.
    assert.doesNotMatch(text, /feishu\.cn|D:\\|C:\\|local-mcp\.json|PR #/, path);

    const clientGuide = await read(`wiki/guides/${lang === 'en' ? 'en/' : ''}guide/client-and-device.md`);
    assert.match(clientGuide, /custom-mcp\.md/, lang);
  }
});

test('custom MCP guide sits after client-and-device in User guides sidebar', () => {
  for (const lang of ['zh', 'en']) {
    const prefix = lang === 'en' ? '/en' : '';
    const catalog = ['/guide/client-and-device', '/guide/custom-mcp', '/docs/sdk'].map(route => ({
      lang,
      route: prefix + route,
      title: route,
    }));
    const groups = buildSidebar(catalog, lang)[0].items;
    const guides = groups.find(g => g.text === (lang === 'zh' ? '使用指南' : 'User guides'));
    assert.deepEqual(
      guides.items.map(i => i.link),
      [prefix + '/guide/client-and-device', prefix + '/guide/custom-mcp'],
    );
  }
});
