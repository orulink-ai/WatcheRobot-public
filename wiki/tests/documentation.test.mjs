import assert from 'node:assert/strict';
import { readFile, readdir, access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { generate } from '../content.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildSidebar } from '../navigation.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = path => readFile(resolve(root, path), 'utf8');

test('product navigation groups user tasks and only links to available release content', () => {
  const catalog = [
    {lang:'zh', route:'/', title:'WatcheRobot'},
    {lang:'zh', route:'/products/watcherobot/device-guide', title:'设备使用指南'},
    {lang:'zh', route:'/docs/sdk', title:'SDK 安装与运行'},
    {lang:'en', route:'/en/', title:'WatcheRobot'},
  ];
  const sidebar = buildSidebar(catalog, 'zh');
  assert.equal(sidebar[0].text, 'WatcheRobot');
  const links = JSON.stringify(sidebar);
  assert.match(links, /设备使用指南/);
  assert.match(links, /Python SDK/);
  assert.doesNotMatch(links, /\/en\/|community/);
  assert.deepEqual(buildSidebar([], 'zh'), []);
});

test('C SDK is separate from Python and HIL maintenance stays hidden', () => {
  const visible = ['/docs/embedded-sdk'];
  const historical = ['/firmware/sdk/', '/firmware/sdk/docs/getting-started', '/firmware/sdk/docs/hardware-check'];
  for (const lang of ['zh', 'en']) {
    const prefix = lang === 'zh' ? '' : '/en';
    const catalog = [...visible, ...historical, '/guide/hardware-in-the-loop', '/docs/sdk', '/hardware/'].map((route, index) => ({
      lang,
      route: prefix + route,
      title: `Hidden preview ${index}`,
    }));
    const sidebar = buildSidebar(catalog, lang);
    const links = JSON.stringify(sidebar);
    for (const route of visible) assert.ok(links.includes(prefix + route));
    for (const route of historical) assert.ok(!links.includes(prefix + route));
    assert.match(links, /App & Firmware Dev|应用与固件开发/);
    const devGroup = sidebar[0].items.find(g => g.text === (lang === 'zh' ? '应用与固件开发' : 'App & Firmware Dev'));
    const pythonGroup = devGroup.items.find(i => i.text === 'Python SDK');
    assert.ok(pythonGroup);
    assert.ok(!pythonGroup.items.some(i => i.link.includes('embedded-sdk')));
    assert.ok(devGroup.items.some(i => i.link === prefix + '/docs/embedded-sdk' && !i.items));
    assert.match(links, /Python SDK/);
    assert.match(links, /Hardware & Tutorials|硬件与教程/);
    assert.doesNotMatch(links, /hardware-in-the-loop/);
  }
});

test('resource indexes and support rules use a single sidebar entry in each language', () => {
  const hardwareLink = '/guide/reproduction';
  const hardwareItems = ['/docs/pcb-fabrication', '/guide/assembly', '/guide/stickers', '/docs/flashing', '/docs/sd-card-assets', '/hardware/'];
  const removed = ['/hardware/pcb/spares', '/firmware/', '/docs/versions', '/docs/compatibility', '/CONTRIBUTING', '/SECURITY', '/docs/governance', '/docs/release-process', '/skills/watche-release-flash/', '/skills/watche-sd-card-write/', '/troubleshooting/', '/guide/client-and-device', '/guide/firmware-version-management'];
  for (const lang of ['zh', 'en']) {
    const prefix = lang === 'zh' ? '' : '/en';
    const catalog = [hardwareLink, ...hardwareItems, ...removed, '/products/watcherobot/community', '/products/watcherobot/faq', '/products/watcherobot/joby-support'].map(route => ({lang, route:prefix + route, title:route}));
    const groups = buildSidebar(catalog, lang)[0].items;
    const hw = groups.find(g => g.text === (lang === 'zh' ? '硬件与教程' : 'Hardware & Tutorials'));
    assert.equal(hw.link, prefix + hardwareLink);
    assert.deepEqual(hw.items.map(i => i.link), hardwareItems.map(r => prefix + r));
    const support = groups.find(g => g.text === (lang === 'zh' ? '支持与贡献' : 'Support and contribution'));
    assert.equal(support.link, prefix + '/products/watcherobot/community');
    assert.deepEqual(support.items.map(i => i.link), [prefix + '/products/watcherobot/faq', prefix + '/products/watcherobot/joby-support']);
  }
});

test('App & Firmware Dev unifies Python SDK, Custom MCP, and C SDK under clickable parent /guide/develop while keeping User guides clean', async () => {
  const userGuideItems = ['/guide/getting-started', '/guide/downloads', '/products/watcherobot/device-guide', '/docs/action-test'];
  const tutorialItems = ['/docs/pcb-fabrication', '/guide/assembly', '/guide/stickers', '/docs/flashing', '/docs/sd-card-assets', '/hardware/'];
  const pythonItems = ['/guide/create-with-agent', '/docs/sdk', '/products/watcherobot/capabilities', '/products/watcherobot/voice'];
  const allRoutes = ['/', ...userGuideItems, '/guide/reproduction', ...tutorialItems, '/guide/develop', '/sdk/', ...pythonItems, '/guide/custom-mcp', '/docs/embedded-sdk', '/guide/marketplace', '/products/watcherobot/community', '/products/watcherobot/faq', '/products/watcherobot/joby-support'];

  for (const lang of ['zh', 'en']) {
    const prefix = lang === 'zh' ? '' : '/en';
    const catalog = allRoutes.map(route => ({
      lang,
      route: prefix + route,
      title: route,
    }));
    const sidebar = buildSidebar(catalog, lang);
    const groups = sidebar[0].items;
    assert.deepEqual(
      groups.map(g => g.text),
      lang === 'zh'
        ? ['使用指南', '硬件与教程', '应用与固件开发', '支持与贡献']
        : ['User guides', 'Hardware & Tutorials', 'App & Firmware Dev', 'Support and contribution'],
    );
    assert.equal(sidebar[0].link, prefix + '/');
    assert.equal(groups[0].link, undefined);
    assert.equal(groups[0].collapsed, true);
    assert.deepEqual(groups[0].items.map(i => i.link), userGuideItems.map(r => prefix + r));
    assert.equal(groups[1].link, prefix + '/guide/reproduction');
    assert.equal(groups[1].collapsed, true);
    assert.deepEqual(groups[1].items.map(i => i.link), tutorialItems.map(r => prefix + r));

    const devGroup = groups[2];
    assert.equal(devGroup.link, prefix + '/guide/develop');
    assert.equal(devGroup.collapsed, true);
    assert.equal(devGroup.items.length, 4);
    assert.equal(devGroup.items[0].text, 'Python SDK');
    assert.equal(devGroup.items[0].link, prefix + '/sdk/');
    assert.equal(devGroup.items[0].collapsed, true);
    assert.deepEqual(devGroup.items[0].items.map(i => i.link), pythonItems.map(r => prefix + r));
    assert.equal(devGroup.items[1].link, prefix + '/guide/custom-mcp');
    assert.equal(devGroup.items[1].items, undefined);
    assert.equal(devGroup.items[2].link, prefix + '/docs/embedded-sdk');
    assert.equal(devGroup.items[2].items, undefined);
    assert.equal(devGroup.items[3].link, prefix + '/guide/marketplace');
    assert.equal(devGroup.items[3].items, undefined);

    assert.equal(groups[3].link, prefix + '/products/watcherobot/community');
    assert.equal(groups[3].collapsed, true);
    assert.deepEqual(groups[3].items.map(i => i.link), [prefix + '/products/watcherobot/faq', prefix + '/products/watcherobot/joby-support']);

    // Older snapshots without /guide/develop, /sdk/, or /guide/custom-mcp must omit missing parent links and empty items.
    const legacy = buildSidebar([{lang, route: prefix + '/docs/sdk', title: 'SDK'}], lang)[0].items;
    assert.equal(legacy.length, 1);
    assert.equal(legacy[0].link, undefined);
    assert.deepEqual(legacy[0].items.map(sub => ({text: sub.text, link: sub.link})), [{text: 'Python SDK', link: undefined}]);
  }

  const config = await read('wiki/.vitepress/config.mts');
  for (const route of ['/guide/getting-started', '/guide/reproduction', '/guide/develop', '/hardware/']) {
    assert.ok(config.includes(`'${route}'`), route);
    assert.ok(config.includes(`'/en${route}'`), `/en${route}`);
  }

  for (const [path, heading, sdkTarget, anchors, audienceText] of [
    ['wiki/guides/guide/develop.md', '# 开发方式总览', 'sdk_zh.md', ['paths', 'path-python-sdk', 'path-custom-mcp', 'path-c-sdk', 'comparison', 'visual-guide', 'further-reading'], '不适合什么'],
    ['wiki/guides/en/guide/develop.md', '# Development Overview', 'sdk.md', ['paths', 'path-python-sdk', 'path-custom-mcp', 'path-c-sdk', 'comparison', 'visual-guide', 'further-reading'], 'Not Suited For'],
  ]) {
    const hub = await read(path);
    assert.match(hub, new RegExp(`^${heading}$`, 'm'));
    assert.deepEqual([...hub.matchAll(/^##+ .+\{#([^}]+)\}/gm)].map(m => m[1]), anchors, path);
    assert.ok(hub.includes(audienceText), `${path} missing ${audienceText}`);
    assert.match(hub, /create-with-agent\.md/);
    assert.ok(hub.includes(sdkTarget), `${path} missing ${sdkTarget}`);
    assert.match(hub, /custom-mcp\.md/);
    assert.match(hub, /embedded-sdk(?:_zh)?\.md/);
    assert.match(hub, /marketplace\.md/);
    const comparison = hub.split('{#comparison}')[1]?.split('\n## ')[0] ?? '';
    assert.match(comparison, /Desktop Link/, `${path} #comparison missing Desktop Link`);
    assert.match(comparison, /在线|online/i, `${path} #comparison missing online check`);
    const visualGuide = hub.split('{#visual-guide}')[1]?.split('\n## ')[0] ?? '';
    assert.match(visualGuide, /Desktop Link/, `${path} #visual-guide missing Desktop Link`);
    assert.match(visualGuide, /在线|online/i, `${path} #visual-guide missing online check`);
    const customMcpFlow = visualGuide.split('custom-mcp.md')[1]?.split('3. C SDK')[0] ?? '';
    assert.match(customMcpFlow, /同一.*账号|same.*account/i, `${path} #visual-guide Custom MCP missing same-account check`);
    assert.match(customMcpFlow, /局域网|LAN/i, `${path} #visual-guide Custom MCP missing LAN check`);
    assert.match(customMcpFlow, /无需.*Desktop Link|no Desktop Link/i, `${path} #visual-guide Custom MCP must state no Desktop Link pairing needed`);
  }
});

test('marketplace guide is bilingual, Skill-led, and packages the store-publish Skill', async () => {
  const expectedAnchors = ['prepare', 'ai-upload', 'rules', 'manual-reference'];
  for (const [path, switcher, heading, emailPattern, publishScopePattern, uiPattern] of [
    ['wiki/guides/guide/marketplace.md', '[English](../en/guide/marketplace.md) | 简体中文', '# 应用与固件广场上传指南', /PR.*邮箱|邮箱通知/, /公开.*(?:PR|审核|收录)/, /自动打开|自行打开/],
    ['wiki/guides/en/guide/marketplace.md', 'English | [简体中文](../../guide/marketplace.md)', '# App & Firmware Store Publishing Guide', /email/i, /public.*(?:review|catalog|listed)/i, /open its own|automatically/i],
  ]) {
    const content = await read(path);
    assert.match(content, /^---\r?\npageClass: agent-onboarding\r?\n---/, path);
    assert.ok(content.includes(switcher), path);
    assert.match(content, new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    assert.deepEqual([...content.matchAll(/^## .+\{#([^}]+)\}/gm)].map(m => m[1]), expectedAnchors, path);
    assert.doesNotMatch(content, /同一个托管账号|same hosting account|same account and hosting provider/i, path);
    assert.match(content, /<MarketplacePrompt/);
    assert.match(content, /\/downloads\/watche-store-publish\.zip/);
    assert.match(content, /\/downloads\/watche-store-publish\/SKILL\.md/);
    assert.match(content, /gitee\.com/);
    assert.match(content, /huggingface\.co/);
    assert.match(content, /supported_host_platforms/);
    assert.match(content, /requires_firmware/);
    assert.match(content, /esp32s3/);
    assert.match(content, /mode == "full"/);
    const rules = content.split('{#rules}')[1]?.split('\n## ')[0] ?? '';
    for (const reqToken of ['{#software-rules}', '{#firmware-rules}', '{#linked-rules}', '{#asset-rules}', 'Windows', 'macOS', 'ESP32-S3', '1,000', '100 MB', 'icon.svg', 'README.md']) {
      assert.ok(rules.includes(reqToken), `${path} #rules missing ${reqToken}`);
    }
    const softwareRules = rules.split('{#software-rules}')[1]?.split('\n### ')[0] ?? '';
    assert.match(softwareRules, uiPattern, path);
    assert.match(rules, emailPattern, path);
    assert.match(rules, publishScopePattern, path);
  }
  const component = await read('wiki/.vitepress/theme/MarketplacePrompt.vue');
  assert.match(component, /window\.location\.origin/);
  assert.match(component, /navigator\.clipboard\.writeText/);
  assert.match(component, /document\.execCommand\('copy'\)/);
  assert.match(component, /v-model="note"/);
  assert.match(component, /<details class="customize">/);
  assert.match(component, /:disabled="!prompt"/);
  await access(resolve(root, 'wiki/downloads/watche-store-publish/SKILL.md'));
  for (const ref of ['software-app', 'firmware-app', 'linked-updates', 'troubleshooting']) {
    await access(resolve(root, `wiki/downloads/watche-store-publish/references/${ref}.md`));
  }
});

test('software downloads page is bilingual with verified CN/Global app & desktop download links and no QR code', async () => {
  for (const [path, switcher, heading] of [
    ['wiki/guides/guide/downloads.md', '[English](../en/guide/downloads.md) | 简体中文', '# 软件下载'],
    ['wiki/guides/en/guide/downloads.md', 'English | [简体中文](../../guide/downloads.md)', '# Software Downloads'],
  ]) {
    const content = await read(path);
    assert.match(content, /^---\r?\npageClass: agent-onboarding\r?\n---/, path);
    assert.ok(content.includes(switcher), path);
    assert.match(content, new RegExp(`^${heading}$`, 'm'));
    assert.match(content, /<SoftwareDownload/);
    assert.deepEqual([...content.matchAll(/^## .+\{#([^}]+)\}/gm)].map(m => m[1]), ['notes'], path);
  }
  const component = await read('wiki/.vitepress/theme/SoftwareDownload.vue');
  for (const urlPart of [
    '../../.generated/downloads.json',
    '../../downloads-sync.mjs',
    'https://apps.apple.com/cn/app/watcherobot/id6793041548',
    'https://apps.apple.com/app/id6845309974',
    'com.watcherrobotapp.global',
  ]) {
    assert.ok(component.includes(urlPart), `SoftwareDownload.vue missing ${urlPart}`);
  }
  assert.doesNotMatch(component, /XFCFsm5M|testflight/i);
  assert.doesNotMatch(component, /qr\.ts|qr-svg|扫码安装|Scan to install/);
  assert.doesNotMatch(component, /class="version-pill"/);

  const syncModule = await read('wiki/downloads-sync.mjs');
  for (const feedUrl of [
    'https://download.orulink.cn/WatcherRobot/android-ota/stable/cn/android-update.json',
    'https://download.orulink.cn/WatcherRobot/desktop/cn/windows-exe-ota/stable/latest.json',
    'https://download.orulink.cn/WatcherRobot/desktop/cn/macos-dmg-ota/stable/appcast.xml',
    'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/ota-global-stable/latest.json',
    'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/ota-global-stable/appcast.xml',
    'https://api.github.com/repos/orulink-ai/watcher-desktop-releases/releases?per_page=10',
  ]) {
    assert.ok(syncModule.includes(feedUrl), `downloads-sync.mjs missing ${feedUrl}`);
  }

  const { FALLBACK_DOWNLOADS } = await import('../downloads-sync.mjs');
  assert.deepEqual(
    Object.keys(FALLBACK_DOWNLOADS).sort(),
    ['cnAndroid', 'cnDesktopMacos', 'cnDesktopWindows', 'globalDesktopMacos', 'globalDesktopWindows'],
  );
  for (const [name, entry] of Object.entries(FALLBACK_DOWNLOADS)) {
    assert.match(entry.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, `${name} version (${entry.version}) must be valid SemVer`);
    assert.ok(entry.url.includes(entry.version), `${name} URL (${entry.url}) must contain version ${entry.version}`);
    const expectedPrefix = name.startsWith('cn')
      ? 'https://download.orulink.cn/'
      : 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/';
    assert.ok(entry.url.startsWith(expectedPrefix), `${name} URL (${entry.url}) must start with ${expectedPrefix}`);
  }
});

test('assembly tutorial is bilingual, linked from hardware entry points, and uses published media', async () => {
  const pages = [
    ['wiki/guides/guide/assembly.md', '/guide/assembly', '整机拼装教程'],
    ['wiki/guides/en/guide/assembly.md', '/en/guide/assembly', 'Whole-robot assembly tutorial'],
  ];
  for (const [path, route, title] of pages) {
    const content = await read(path);
    assert.match(content, new RegExp(`^# ${title}`, 'm'));
    for (const media of ['01_parts_reveal_preview_full_cover.gif', '02_electronics_reveal_full_cover.gif', '03_screws_reveal_full_cover.gif']) {
      assert.match(content, new RegExp(`/media/docs/assembly/${media.replace('.', '\\.')}`));
    }
    assert.doesNotMatch(content, /(?:parts|electronics|fasteners)-overview\.mp4/);
    assert.match(content, /https:\/\/wiki\.orulink\.ai\/media-assets\/assembly\/watcherobot-assembly-tutorial-720p-7cd0f58e\.mp4/);
    assert.doesNotMatch(content, /github\.com\/orulink-ai\/WatcheRobot-public\/releases\/download\/wiki-media-assembly/);
    const sections = [...content.matchAll(/^## .+\{#([^}]+)\}/gm)].map(match => match[1]);
    assert.deepEqual(sections, ['parts', 'video']);
    assert.doesNotMatch(content, /\{#steps\}|\{#check\}/);
    const lang = route.startsWith('/en/') ? 'en' : 'zh';
    const catalog = [{lang, route, title}];
    assert.match(JSON.stringify(buildSidebar(catalog, lang)), /assembly/);
  }
  for (const path of ['wiki/guides/guide/reproduction.md', 'wiki/guides/en/guide/reproduction.md', 'hardware/pcb/spares_zh.md', 'hardware/pcb/spares.md']) {
    const content = await read(path);
    assert.match(content, /assembly\.md/);
    assert.doesNotMatch(content, /文字步骤|text steps/);
  }
});

test('Wi-Fi band limitations are prominent in bilingual specs and provisioning entry points', async () => {
  for (const [prefix, suffix] of [['', '_zh'], ['en/', '']]) {
    const device = await read(`wiki/guides/${prefix}products/watcherobot/device-guide.md`);
    const specs = device.split('{#network-specs}')[1].split('\n## ')[0];
    assert.match(specs, /\*\*[^\n]*2\.4 GHz[^\n]*5 GHz[^\n]*\*\*/);
    const provisioning = device.split('{#wifi}')[1].split('\n## ')[0];
    assert.match(provisioning, /::: warning/);
    assert.ok(provisioning.indexOf('2.4 GHz') < provisioning.indexOf('### 1.'));
    for (const path of [`wiki/guides/${prefix}guide/getting-started.md`, `wiki/guides/${prefix}troubleshooting/index.md`, `README${suffix}.md`]) {
      const content = await read(path);
      assert.match(content, /2\.4 GHz/);
      assert.match(content, /5 GHz/);
    }
  }
});

test('both community pages offer Discord without removing the existing WeChat QR code', async () => {
  for (const prefix of ['', 'en/']) {
    const content = await read(`wiki/guides/${prefix}products/watcherobot/community.md`);
    const join = content.split('{#join}')[1].split('\n## ')[0];
    assert.match(join, /\[.*Discord.*\]\(https:\/\/discord\.gg\/VJWGxPDGm\)/);
    assert.match(join, /community-wechat\.jpg/);
  }
});

test('community channels use matching responsive cards in both languages', async () => {
  for (const prefix of ['', 'en/']) {
    const content = await read(`wiki/guides/${prefix}products/watcherobot/community.md`);
    const join = content.split('{#join}')[1].split('\n## ')[0];
    assert.match(join, /class="community-channels"/);
    assert.equal([...join.matchAll(/class="community-channel"/g)].length, 2);
  }
  const css = await read('wiki/.vitepress/theme/custom.css');
  assert.match(css, /\.community-channels\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(css, /@media\s*\(max-width:\s*640px\)\s*\{\s*\.community-channels\s*\{\s*grid-template-columns:\s*1fr/s);
});

test('new guides have bilingual counterparts and locally owned image assets', async () => {
  for (const name of ['device-guide', 'capabilities', 'community', 'voice', 'faq']) {
    const zhPath = `wiki/guides/products/watcherobot/${name}.md`;
    const enPath = `wiki/guides/en/products/watcherobot/${name}.md`;
    const zh = await read(zhPath);
    const en = await read(enPath);
    assert.ok(zh.startsWith('[English]'), zhPath);
    assert.ok(en.startsWith('English |'), enPath);
    const headings = text => [...text.matchAll(/^##+ .+\{#([^}]+)\}/gm)].map(m => m[1]);
    assert.deepEqual(headings(zh), headings(en), name);
    const images = text => [...text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map(m => m[1]);
    assert.deepEqual(images(zh).map(p => p.split('/').pop()), images(en).map(p => p.split('/').pop()), name);
    for (const [path, content] of [[zhPath, zh], [enPath, en]]) {
      for (const image of images(content)) {
        assert.ok(!image.startsWith('http'), image);
        await access(resolve(root, dirname(path), image));
      }
    }
  }
});

test('entry points use maintained guides, not the old manual or empty inventory', async () => {
  for (const path of ['README_zh.md', 'README.md']) {
    const content = await read(path);
    assert.doesNotMatch(content, /## (目录结构|Repository structure|Repository Structure|Directory structure)/);
    assert.doesNotMatch(content, /device-network-setup\.pdf|WatcheRobot-user-manual-20260724\.pdf/);
    assert.match(content, /device-guide\.md/);
  }
  for (const path of ['hardware/pcb/spares_zh.md', 'hardware/pcb/spares.md']) {
    const content = await read(path);
    assert.doesNotMatch(content, /待填写|TBD|To be filled/i);
    assert.match(content, /BOM_Assembly/);
  }
});

test('quick start is for assembled robots and DIY instructions have a separate guide', async () => {
  for (const [file, title, prefix] of [['README_zh.md', '快速开始', ''], ['README.md', 'Quick Start', 'en/']]) {
    const content = await read(file);
    const quick = content.split(`## ${title}\n`)[1].split('\n## ')[0];
    assert.doesNotMatch(quick, /git clone|ST-LINK|conda create/);
    assert.match(quick, /Desktop Link/);
    assert.ok(content.includes(`wiki/guides/${prefix}guide/reproduction.md`));
    const guide = await read(`wiki/guides/${prefix}guide/reproduction.md`);
    assert.doesNotMatch(guide, /已装配的 Watcher 头部和机器人身体|Assembled Watcher head and robot body/);
    const stages = [...guide.matchAll(/^## .+\{#([^}]+)\}/gm)].map(match => match[1]);
    assert.deepEqual(stages, ['parts', 'printing', 'pcb', 'assembly', 'firmware', 'verify']);
    assert.ok(guide.indexOf('makerworld.com.cn') < guide.indexOf('{#firmware}'));
    assert.ok(guide.indexOf('oshwhub.com') < guide.indexOf('{#firmware}'));
    assert.match(guide, /BOM_Assembly/);
    assert.match(guide, /PNhqwdCVEiqizvkelq9c2q7Qnth/);
    assert.match(guide, /pcb-fabrication(?:_zh)?\.md/);
    assert.match(guide, /flashing(?:_zh)?\.md#full/);
    assert.match(guide, /getting-started\.md/);
  }
});

test('home introduces the product before setup and capabilities start with a plain-language list', async () => {
  for (const [home, capability, intro] of [
    ['README_zh.md', 'wiki/guides/products/watcherobot/capabilities.md', '## 产品介绍'],
    ['README.md', 'wiki/guides/en/products/watcherobot/capabilities.md', '## Product introduction'],
  ]) {
    const content = await read(home);
    assert.ok(content.includes(intro));
    assert.ok(content.indexOf(intro) < content.indexOf(home === 'README.md' ? '## Quick Start' : '## 快速开始'));
    assert.match(content.split(intro)[1].split('\n## ')[0], /capabilities\.md/);
    const guide = await read(capability);
    const overview = guide.split('{#overview}')[1]?.split('\n## ')[0];
    assert.ok(overview, capability);
    assert.ok([...overview.matchAll(/^- /gm)].length >= 10);
    for (const anchor of ['motion', 'display', 'audio', 'vision', 'inputs', 'composed']) {
      assert.ok(overview.includes(`](#${anchor})`), anchor);
    }
    assert.ok(guide.indexOf('{#overview}') < guide.indexOf('robot.motion.move_to()'));
    assert.match(guide, /robot\.inputs\.wait/);
    assert.match(guide, /robot\.capabilities/);
  }
});

test('home puts the product image first and capability overview leads straight to APIs', async () => {
  for (const [home, capability, intro] of [
    ['README_zh.md', 'wiki/guides/products/watcherobot/capabilities.md', '## 产品介绍'],
    ['README.md', 'wiki/guides/en/products/watcherobot/capabilities.md', '## Product introduction'],
  ]) {
    const content = await read(home);
    const afterTitle = content.split('# WatcheRobot\n')[1].trimStart();
    assert.ok(afterTitle.startsWith('!['), home);
    assert.ok(content.indexOf('watcher-robot-render.png') < content.indexOf(intro));
    assert.doesNotMatch(content, /wiki\.orulink\.ai|wiki\/README|## 项目预览|## Project Preview|## 项目文档|## Project Documentation/);
    const guide = await read(capability);
    const overview = guide.split('{#overview}')[1].split('\n## ')[0];
    assert.doesNotMatch(overview, /cc0a319|7699527|2026-10-15|Application 接入|Before developing|Checked on|先看机器人|Start with what/);
    assert.ok(overview.trim().endsWith('](#composed)'));
  }
});

test('Wiki brand uses the original ORULINK logo, tab favicons, and links to the official website', async () => {
  const config = await read('wiki/.vitepress/config.mts');
  assert.match(config, /siteTitle:\s*false/);
  assert.match(config, /logo:\s*\{\s*src:\s*'\/media\/docs\/images\/brand\/orulink-logo\.png',\s*alt:\s*'ORULINK'/);
  assert.match(config, /logoLink:\s*\{\s*link:\s*websiteUrl,\s*target:\s*'_self'/);
  assert.match(config, /process\.env\.WIKI_WEBSITE_URL\s*\?\?\s*'https:\/\/orulink\.ai\/'/);
  for (const href of [
    '/favicon.ico',
    '/media/docs/images/brand/orulink-favicon-32.png',
    '/media/docs/images/brand/orulink-favicon.svg',
    '/media/docs/images/brand/orulink-apple-touch-icon.png',
  ]) {
    assert.ok(config.includes(href), `config.mts missing favicon link ${href}`);
  }
  // Legacy ICO/PNG must precede SVG so Chromium prefers the crisp vector SVG.
  assert.ok(config.indexOf('/favicon.ico') < config.indexOf('/media/docs/images/brand/orulink-favicon.svg'));
  assert.ok(config.indexOf('/media/docs/images/brand/orulink-favicon-32.png') < config.indexOf('/media/docs/images/brand/orulink-favicon.svg'));
  const logo = await readFile(resolve(root, 'docs/images/brand/orulink-logo.png'));
  assert.deepEqual([...logo.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const faviconSvg = await read('docs/images/brand/orulink-favicon.svg');
  assert.match(faviconSvg, /^<svg\b[^>]*viewBox="0 0 64 64"/);
  for (const pngFile of ['docs/images/brand/orulink-favicon-32.png', 'docs/images/brand/orulink-apple-touch-icon.png']) {
    const buf = await readFile(resolve(root, pngFile));
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], pngFile);
  }
  const faviconIco = await readFile(resolve(root, 'docs/images/brand/favicon.ico'));
  assert.deepEqual([...faviconIco.subarray(0, 6)], [0, 0, 1, 0, 1, 0]);
  const css = await read('wiki/.vitepress/theme/custom.css');
  assert.doesNotMatch(css, /\.VPNavBarTitle \.title::before/);
  assert.match(css, /\.dark \.VPNavBarTitle \.logo\s*\{[^}]*invert\(1\)/s);
});

test('Wiki visual theme shares the website monochrome palette and local MiSans typography', async () => {
  const css = await read('wiki/.vitepress/theme/custom.css');
  for (const level of [1, 2, 3]) {
    assert.match(css, new RegExp(`\\.vp-doc h${level} \\{[^}]*font-weight: 400;`));
  }
  assert.match(css, /font-synthesis: none/);
  assert.match(css, /--vp-c-bg:\s*#050505/);
  assert.match(css, /--wr-radius-md:\s*3px/);
  assert.match(css, /--vp-font-family-base:\s*"MiSans"/);
  assert.doesNotMatch(css, /#a1d42a|#567c00|#86b51b|#0d1725|#b7e550/i);
  const config = await read('wiki/.vitepress/config.mts');
  assert.match(config, /appearance:\s*'dark'/);
  assert.match(config, /\/media\/docs\/fonts\/brand\.css/);
  const fonts = await read('docs/fonts/brand.css');
  assert.match(fonts, /MiSans-Regular\.min\.css/);
  await access(resolve(root, 'docs/fonts/misans/LICENSE.txt'));
});

test('Skill-led app onboarding provides the full download and bilingual entry points', async () => {
  for (const locale of ['', 'en/']) {
    const text = await read(`wiki/guides/${locale}guide/create-with-agent.md`);
    assert.match(text, /<SkillPrompt/);
    assert.match(text, /\/downloads\/watche-robot-app\.zip/);
    assert.match(text, /\/downloads\/watche-robot-app\/SKILL\.md/);
    assert.match(text, /Python 3\.10/);
  }
  const nav = await read('wiki/navigation.mjs');
  assert.match(nav, /'Python SDK',\s*'Python SDK',\s*'\/sdk\/',\s*\[\s*'\/guide\/create-with-agent',\s*'\/docs\/sdk'/);
  const component = await read('wiki/.vitepress/theme/SkillPrompt.vue');
  assert.match(component, /window\.location\.origin/);
  assert.match(component, /navigator\.clipboard\.writeText/);
  assert.match(component, /document\.execCommand\('copy'\)/);
  assert.doesNotMatch(component, /v-if="manual"|手动复制提示词/);
  assert.match(component, /v-model="requirement"/);
  assert.match(component, /immediate: true/);
  assert.match(component, /<details class="customize">/);
  assert.match(component, /:disabled="!prompt"/);
  assert.doesNotMatch(component, /\[填写我的需求\]/);
  await access(resolve(root, 'wiki/package_skill.py'));
  await access(resolve(root, 'wiki/downloads/watche-robot-app/scripts/workflow.py'));
});

test('Python application entry pages recommend Skill onboarding in both languages', async () => {
  const pages = ['README_zh.md', 'README.md', 'docs/sdk_zh.md', 'docs/sdk.md',
    ...['', 'en/'].flatMap(lang => ['guide/getting-started.md', 'sdk/index.md', 'products/watcherobot/voice.md', 'products/watcherobot/capabilities.md'].map(path => `wiki/guides/${lang}${path}`))];
  for (const path of pages) {
    const content = await read(path);
    assert.match(content, /\]\([^)]*create-with-agent\.md\)/, path);
    assert.match(content, /推荐|[Rr]ecommended/, path);
  }
});

test('SDK instructions activate the environment first and use managed Applications', async () => {
  for (const path of ['docs/sdk_zh.md', 'docs/sdk.md']) {
    const content = await read(path);
    assert.ok(content.indexOf('conda activate') < content.indexOf('pip install'));
    assert.match(content, /Desktop Link/);
    assert.match(content, /watcherobot app run/);
    assert.doesNotMatch(content, /python my_robot\.py/);
  }
});

test('C SDK entry points use standalone source and current first-run instructions', async () => {
  for (const suffix of ['', '_zh']) {
    const guide = await read(`docs/embedded-sdk${suffix}.md`);
    assert.match(guide, /https:\/\/github\.com\/orulink-ai\/WatcheRobot_c_sdk/);
    assert.match(guide, /hello_display/);
    assert.match(guide, /examples\/hardware_check\/README/);
    assert.match(guide, /ACK\/DONE/);
    assert.doesNotMatch(guide, /\]\(\.\.\/firmware\/sdk\//);
    assert.doesNotMatch(guide, /开发预览|Development Preview|development preview|C SDK \(Preview\)|C SDK preview/);
    const home = await read(`README${suffix}.md`);
    assert.match(home, /https:\/\/github\.com\/orulink-ai\/WatcheRobot_c_sdk/);
    assert.doesNotMatch(home, /开发预览|Development Preview|development preview|C SDK \(Preview\)|C SDK preview/);
  }
  for (const path of ['wiki/guides/guide/develop.md', 'wiki/guides/en/guide/develop.md']) {
    const dev = await read(path);
    assert.doesNotMatch(dev, /开发预览|Development Preview|development preview|C SDK \(Preview\)|C SDK preview/, path);
  }
});

test('JOBY Support web flasher page is bilingual, linked from Support and contribution, and scoped to Global JOBY + STM32', async () => {
  const expectedAnchors = ['ports', 'stm32', 'faq'];
  for (const [path, switcher, heading] of [
    ['wiki/guides/products/watcherobot/joby-support.md', '[English](../../en/products/watcherobot/joby-support.md) | 简体中文', '# JOBY 支持'],
    ['wiki/guides/en/products/watcherobot/joby-support.md', 'English | [简体中文](../../../products/watcherobot/joby-support.md)', '# JOBY Support'],
  ]) {
    const content = await read(path);
    assert.match(content, /^---\r?\npageClass: agent-onboarding\r?\n---/, path);
    assert.ok(content.includes(switcher), path);
    assert.match(content, new RegExp(`^${heading}$`, 'm'));
    assert.match(content, /<JobyFlasher/);
    assert.deepEqual([...content.matchAll(/^## .+\{#([^}]+)\}/gm)].map(m => m[1]), expectedAnchors, path);
    assert.doesNotMatch(content, /最小.*COM|COM.*最小|lowest COM/i, `${path} must not contradict flashing_zh.md on COM ordering`);
    assert.match(content, /SERIAL-B/, `${path} should reference SERIAL-B`);
  }
  for (const prefix of ['', 'en/']) {
    const community = await read(`wiki/guides/${prefix}products/watcherobot/community.md`);
    assert.match(community, /joby-support\.md/, `${prefix}community.md should link to joby-support.md`);
  }
  const flasher = await read('wiki/.vitepress/theme/JobyFlasher.vue');
  assert.doesNotMatch(flasher, /本地固件包|Local Files|type="file"/);
  assert.doesNotMatch(flasher, /仅更新底盘 STM32|Update Chassis STM32 Only|stm32_only/);
  assert.doesNotMatch(flasher, /after\(['"]hard_reset['"]\)/);
  assert.doesNotMatch(flasher, /最小.*COM|COM.*最小|lowest COM/i);
  assert.doesNotMatch(flasher, /forgetNonEsp32AuthorizedPorts/);
  assert.doesNotMatch(flasher, /'probing'/);
  assert.match(flasher, /hardResetPort/);
  assert.match(flasher, /inspectConnectedDeviceEdition/);
  assert.match(flasher, /confirmedUnknown/);
  assert.match(flasher, /AbortController/);
  assert.match(flasher, /createBootSyncTracker/);
  assert.match(flasher, /decidePortConnectAction/);
  assert.match(flasher, /forgetRejectedHimaxPorts/);
  assert.match(flasher, /pagehide/);
  assert.match(flasher, /beforeunload/);
  assert.match(flasher, /reopen_failed/);
  assert.match(flasher, /esp32Confirmed/);
  assert.match(flasher, /FLASH_READ_TIMEOUT/);
  assert.match(flasher, /fetchWithTimeout/);
  assert.match(flasher, /serial\.getPorts/);
  assert.match(flasher, /\.forget\(/);

  // Verify flashing guides cross-link to JOBY Support.
  for (const path of ['docs/flashing_zh.md', 'docs/flashing.md']) {
    const guide = await read(path);
    assert.match(guide, /joby-support\.md/, `${path} should cross-link to joby-support.md`);
  }

  // Primary Nginx snippet in wiki/README.md must verify upstream TLS, strip client Cookie/Auth,
  // split joby/stm32 locations, and not reference an undefined proxy_cache zone.
  const readme = await read('wiki/README.md');
  const nginxSection = readme.split('## JOBY 在线烧录同源代理')[1] ?? '';
  const firstNginxBlock = nginxSection.split('```nginx')[1]?.split('```')[0] ?? '';
  assert.match(firstNginxBlock, /location = \/api\/joby-firmware\/releases/);
  assert.match(firstNginxBlock, /proxy_ssl_verify on;/);
  assert.match(firstNginxBlock, /proxy_set_header Cookie "";/);
  assert.match(firstNginxBlock, /proxy_set_header Authorization "";/);
  assert.match(firstNginxBlock, /error_page 301 302 307 308 = @joby_github_redirect;/);
  assert.doesNotMatch(firstNginxBlock, /proxy_cache\s+joby_fw/);
  assert.doesNotMatch(firstNginxBlock, /release-metadata\.json/);
  assert.match(nginxSection, /proxy_cache_key "\$scheme\$proxy_host\$uri";/);
});

test('Q&A page under Support and contribution is bilingual, Markdown-native, and aligned with repository docs', async () => {
  for (const prefix of ['', 'en/']) {
    const community = await read(`wiki/guides/${prefix}products/watcherobot/community.md`);
    assert.match(community, /faq\.md/, `${prefix}community.md should link to faq.md`);
  }

  const zhIds = [];
  const enIds = [];
  for (const [path, switcher, heading, idBucket] of [
    ['wiki/guides/products/watcherobot/faq.md', '[English](../../en/products/watcherobot/faq.md) | 简体中文', '# 常见问题（Q&A）', zhIds],
    ['wiki/guides/en/products/watcherobot/faq.md', 'English | [简体中文](../../../products/watcherobot/faq.md)', '# Frequently Asked Questions (Q&A)', enIds],
  ]) {
    const faq = await read(path);
    assert.ok(faq.startsWith(switcher), path);
    assert.match(faq, new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'), path);
    assert.deepEqual(
      [...faq.matchAll(/^## .+\{#([^}]+)\}/gm)].map(m => m[1]),
      ['getting-started', 'capabilities', 'development', 'open-source'],
      path,
    );
    assert.equal([...faq.matchAll(/<div class="faq-group">/g)].length, 4, path);
    const ids = [...faq.matchAll(/<details id="(q-[a-z0-9-]+)">/g)].map(m => m[1]);
    assert.equal(ids.length, 15, path);
    assert.equal(new Set(ids).size, ids.length, `duplicate details ids in ${path}`);
    idBucket.push(...ids);
    assert.match(faq, /2\.4 GHz/, path);
    assert.match(faq, /5V \/ 2A/, path);
    assert.match(faq, /MCP/, path);
    // Factual alignments: RTC unsupported, firmware binary open / source closed, face tracking occupies gimbal.
    assert.match(faq, /不支持 RTC|RTC.*not currently supported/i, path);
    assert.match(faq, /源代码不开源|source code.*not open-sourced/i, path);
    assert.match(faq, /占用相机与云台|occupies both the camera and gimbal/i, path);
    assert.doesNotMatch(faq, /feishu\.cn|larksuite\.com|3\.cn\/|@[a-z0-9.-]+\.[a-z]{2,}/i, `${path} must remain clean of internal/private info`);
  }
  assert.deepEqual(zhIds, enIds, 'ZH and EN Q&A details IDs must match 1:1');

  // Unified RTC policy across capabilities, voice, and homepage guides.
  for (const path of [
    'wiki/guides/products/watcherobot/capabilities.md',
    'wiki/guides/en/products/watcherobot/capabilities.md',
  ]) {
    const cap = await read(path);
    assert.doesNotMatch(cap, /app\.rtc\.start|rtc\.video\.mjpeg\.v1|rtc\.audio\.full_duplex\.v1/, path);
  }
  for (const path of [
    'wiki/guides/products/watcherobot/voice.md',
    'wiki/guides/en/products/watcherobot/voice.md',
  ]) {
    const voice = await read(path);
    assert.doesNotMatch(voice, /\bRTC\b/, path);
  }
  assert.doesNotMatch(await read('README_zh.md'), /实时音视频/);
  assert.doesNotMatch(await read('README.md'), /real-time audio\/video/i);

  const css = await read('wiki/.vitepress/theme/custom.css');
  assert.match(css, /\.vp-doc \.faq-group\s*\{/);
  assert.match(css, /\.vp-doc \.faq-group details\[open\] > summary::before/);
  assert.match(css, /@media \(forced-colors: active\)/);
  const themeEntry = await read('wiki/.vitepress/theme/index.ts');
  assert.match(themeEntry, /wrDetailsEnhance/);
  assert.match(themeEntry, /beforeprint/);
  assert.match(themeEntry, /afterprint/);
});

test('public Wiki guides avoid internal audit disclaimers, dated snapshots, and stale pinned-SDK commits', async () => {
  async function collectMarkdown(dir, prefix = dir) {
    const entries = await readdir(resolve(root, dir), { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      const rel = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        files.push(...await collectMarkdown(rel, rel));
      } else if (entry.name.endsWith('.md')) {
        files.push(rel);
      }
    }
    return files.sort();
  }

  const publicDocs = [
    'README.md',
    'README_zh.md',
    'SECURITY.md',
    'SECURITY_zh.md',
    'CONTRIBUTING.md',
    'CONTRIBUTING_zh.md',
    ...await collectMarkdown('docs'),
    ...await collectMarkdown('hardware'),
    ...await collectMarkdown('wiki/guides'),
  ];
  assert.ok(publicDocs.length >= 60, `expected >= 60 public docs, scanned ${publicDocs.length}`);

  const forbidden = /2026-10-15|截至\s*2026-|As checked on 2026-|cc0a31993b4fe1a607e75ad920ad013e5ddc934a|76995278515af30ea482dba92cd62233595018f4|WatcheRobot_python_sdk(?:\.git@|\/(?:tree|blob)\/)[0-9a-f]{40}|本轮\s*Python\s*文档核对|本次核查|静态核对|未代你调用|上述基线|实机安全验收|实机验收|真机验收|串口验收|checked against 0\.1\.12|targets SDK \*\*0\.1\.12\*\*|static checks, not comprehensive physical validation|performed on your behalf|hardware safety acceptance|The baseline does not guarantee|the baseline's unsupported|TestFlight/i;
  for (const page of publicDocs) {
    const content = await read(page);
    assert.doesNotMatch(content, forbidden, `${page} still contains internal-audit, TestFlight, or stale-snapshot phrasing`);
  }
  for (const flashing of ['docs/flashing_zh.md', 'docs/flashing.md']) {
    const content = await read(flashing);
    assert.match(content, /downloads\.md/, `${flashing} should link to Software Downloads`);
  }
  const securityEn = await read('SECURITY.md');
  assert.doesNotMatch(securityEn, /participant machine|private event support channel/i);
  const securityZh = await read('SECURITY_zh.md');
  assert.doesNotMatch(securityZh, /已有的私有支持渠道/);
  const skillPrompt = await read('wiki/.vitepress/theme/SkillPrompt.vue');
  assert.doesNotMatch(skillPrompt, /实机验收/);
  const jobyFlasher = await read('wiki/.vitepress/theme/JobyFlasher.vue');
  assert.doesNotMatch(jobyFlasher, /nginx|CORS|同源转发|非干净版|干净版|\(dirty\)/i);

  const storeDocs = [
    ...await collectMarkdown('wiki/downloads/watche-store-publish'),
    'wiki/guides/guide/marketplace.md',
    'wiki/guides/en/guide/marketplace.md',
  ];
  for (const storeDoc of storeDocs) {
    const content = await read(storeDoc);
    assert.doesNotMatch(content, /3\.12\.\d+|uv\s+0\.\d+\.\d+|TestFlight/i, `${storeDoc} should not pin patch versions of managed runtimes`);
  }
  const config = await read('wiki/.vitepress/config.mts');
  assert.match(config, /srcExclude\s*:\s*\[[^\]]*['"]public\/\*\*['"]/);
  for (const hilPath of [
    'wiki/guides/guide/hardware-in-the-loop.md',
    'wiki/guides/en/guide/hardware-in-the-loop.md',
  ]) {
    await assert.rejects(access(resolve(root, hilPath)), { code: 'ENOENT' }, `${hilPath} should not be published in public Wiki guides`);
  }
});

test('generated pages keep internal page and asset links resolvable in both languages', async () => {
  const output = await mkdtemp(resolve(tmpdir(), 'watche-doc-links-'));
  try {
    const catalog = await generate(root, output, 'main');
    await access(resolve(output, 'public/favicon.ico'));
    const routes = new Set(catalog.map(page => page.route));
    for (const page of catalog) {
      const file = resolve(output, '.' + page.route + (page.route.endsWith('/') ? 'index.md' : '.md'));
      const content = (await readFile(file, 'utf8')).replace(/```[\s\S]*?```/g, '');
      assert.ok(!page.source.startsWith('firmware/'), 'removed firmware pages must be redirects, not articles');
      const targets = [...content.matchAll(/\]\((\/[^\s)]+)\)|(?:src|href)="(\/[^"\s]+)"/g)]
        .map(match => (match[1] ?? match[2]).split(/[?#]/)[0]);
      for (const target of targets) {
        if (target.startsWith('/media/') || target.startsWith('/downloads/')) await access(resolve(output, 'public', '.' + decodeURI(target)));
        else assert.ok(routes.has(target), `${page.route} -> ${target}`);
      }
    }
  } finally {
    await rm(output, {recursive:true, force:true});
  }
});
