import { defineConfig } from 'vitepress';
import { readFileSync, existsSync } from 'node:fs';
import { buildSidebar } from '../navigation.mjs';
import { jobyFirmwareDevProxyPlugin } from '../joby-dev-proxy.mjs';

const websiteUrl = process.env.WIKI_WEBSITE_URL ?? 'https://orulink.ai/';
const catalog = JSON.parse(readFileSync(new URL('../.generated/catalog.json', import.meta.url), 'utf8'));
export default defineConfig({
  srcDir:'.generated',
  vite:{
    plugins:[jobyFirmwareDevProxyPlugin()],
  },
  title:'WatcheRobot Docs',
  description:'WatcheRobot 官方使用与开发文档',
  base:'/',
  cleanUrls:true,
  sitemap:{hostname:'https://wiki.orulink.ai'},
  appearance:'dark',
  head:[
    ['meta', {name:'theme-color', content:'#050505'}],
    // Older source snapshots may not include the website favicon or font assets.
    // Order legacy ICO/PNG before SVG so Chromium-based browsers prefer the crisp vector SVG.
    ...(existsSync(new URL('../.generated/public/favicon.ico', import.meta.url))
      ? [['link', {rel:'icon', href:'/favicon.ico', sizes:'32x32'}] as [string, Record<string, string>]]
      : []),
    ...(existsSync(new URL('../.generated/public/media/docs/images/brand/orulink-favicon-32.png', import.meta.url))
      ? [['link', {rel:'icon', type:'image/png', sizes:'32x32', href:'/media/docs/images/brand/orulink-favicon-32.png'}] as [string, Record<string, string>]]
      : []),
    ...(existsSync(new URL('../.generated/public/media/docs/images/brand/orulink-favicon.svg', import.meta.url))
      ? [['link', {rel:'icon', type:'image/svg+xml', href:'/media/docs/images/brand/orulink-favicon.svg'}] as [string, Record<string, string>]]
      : []),
    ...(existsSync(new URL('../.generated/public/media/docs/images/brand/orulink-apple-touch-icon.png', import.meta.url))
      ? [['link', {rel:'apple-touch-icon', sizes:'180x180', href:'/media/docs/images/brand/orulink-apple-touch-icon.png'}] as [string, Record<string, string>]]
      : []),
    ...(existsSync(new URL('../.generated/public/media/docs/fonts/brand.css', import.meta.url))
      ? [['link', {rel:'stylesheet', href:'/media/docs/fonts/brand.css'}] as [string, Record<string, string>]]
      : []),
  ],
  locales:{
    root:{label:'简体中文', lang:'zh-CN', title:'WatcheRobot 文档', themeConfig:{
      nav:[
        {text:'快速开始', link:catalog.some(page => page.route === '/guide/getting-started') ? '/guide/getting-started' : '/'},
        {text:'硬件与教程', link:catalog.some(page => page.route === '/guide/reproduction') ? '/guide/reproduction' : '/docs/flashing'},
        {text:'应用与固件开发', link:catalog.some(page => page.route === '/guide/develop') ? '/guide/develop' : '/docs/sdk'},
        {text:'资源与下载', link:'/hardware/'},
      ],
      sidebar:buildSidebar(catalog, 'zh'), outline:{level:[2,3],label:'本页内容'},
      footer:{message:'WatcheRobot 官方文档',copyright:'Copyright © 2026 Orulink AI'},
    }},
    en:{label:'English', lang:'en-US', link:'/en/', themeConfig:{
      nav:[
        {text:'Get started', link:catalog.some(page => page.route === '/en/guide/getting-started') ? '/en/guide/getting-started' : '/en/'},
        {text:'Tutorials & Hardware', link:catalog.some(page => page.route === '/en/guide/reproduction') ? '/en/guide/reproduction' : '/en/docs/flashing'},
        {text:'App & Firmware Dev', link:catalog.some(page => page.route === '/en/guide/develop') ? '/en/guide/develop' : '/en/docs/sdk'},
        {text:'Downloads', link:'/en/hardware/'},
      ],
      sidebar:buildSidebar(catalog, 'en'),
      footer:{message:'WatcheRobot official documentation',copyright:'Copyright © 2026 Orulink AI'},
    }},
  },
  themeConfig:{
    siteTitle:false,
    logo:{src:'/media/docs/images/brand/orulink-logo.png', alt:'ORULINK'},
    logoLink:{link:websiteUrl, target:'_self'},
    search:{provider:'local'},
    socialLinks:[{icon:'github',link:'https://github.com/orulink-ai/WatcheRobot-public'}],
    outline:{level:[2,3]},
    // The revision is also exposed as machine-readable /version.json.
    lastUpdated:false,
  },
});
