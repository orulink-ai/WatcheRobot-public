const groups = [
  ['使用指南', 'User guides', null, [
    '/guide/getting-started',
    '/guide/downloads',
    '/products/watcherobot/device-guide',
    '/docs/action-test',
  ]],
  ['硬件与教程', 'Hardware & Tutorials', '/guide/reproduction', [
    '/docs/pcb-fabrication',
    '/guide/assembly',
    '/guide/stickers',
    '/docs/flashing',
    '/docs/sd-card-assets',
    '/hardware/',
  ]],
  ['应用与固件开发', 'App & Firmware Dev', '/guide/develop', [
    ['Python SDK', 'Python SDK', '/sdk/', [
      '/guide/create-with-agent',
      '/docs/sdk',
      '/products/watcherobot/capabilities',
      '/products/watcherobot/voice',
    ]],
    '/guide/custom-mcp',
    '/docs/embedded-sdk',
    '/guide/marketplace',
  ]],
  ['支持与贡献', 'Support and contribution', '/products/watcherobot/community', [
    '/products/watcherobot/faq',
    '/troubleshooting/robot-logs',
    '/products/watcherobot/joby-support',
  ]],
];

function buildEntries(entries, pages, lang) {
  return entries.map(entry => {
    if (typeof entry === 'string') {
      const page = pages.get(lang === 'zh' ? entry : '/en' + entry);
      return page ? {text: page.title, link: page.route} : null;
    }
    const [zh, en, link, children] = entry;
    const target = link ? pages.get(lang === 'zh' ? link : '/en' + link) : null;
    const items = buildEntries(children, pages, lang);
    if (!target && !items.length) return null;
    const node = {text: lang === 'zh' ? zh : en};
    if (target) node.link = target.route;
    if (items.length) {
      node.collapsed = true;
      node.items = items;
    }
    return node;
  }).filter(Boolean);
}

// Older release tags may not contain the new guides. Do not publish dead navigation.
export function buildSidebar(catalog, lang) {
  const pages = new Map(catalog.filter(page => page.lang === lang).map(page => [page.route, page]));
  const items = buildEntries(groups, pages, lang);
  const home = pages.get(lang === 'zh' ? '/' : '/en/');
  return items.length ? [{text: 'WatcheRobot', ...(home ? {link: home.route} : {}), items}] : [];
}
