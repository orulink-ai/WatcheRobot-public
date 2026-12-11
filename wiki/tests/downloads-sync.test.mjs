import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { generate } from '../content.mjs';
import {
  DOWNLOAD_FEED_URLS,
  FALLBACK_DOWNLOADS,
  GLOBAL_RELEASES_API_URL,
  parseAndroidManifest,
  parseGitHubReleasesForGlobal,
  parseSparkleAppcastXml,
  parseTauriLatestJson,
  refreshRegionDownloads,
  resolveDownloadsManifest,
} from '../downloads-sync.mjs';

test('parsers validate host prefixes and extract versions and URLs', () => {
  assert.deepEqual(
    parseAndroidManifest({
      versionName: '0.4.9',
      apk: { urls: [{ url: 'https://download.orulink.cn/WatcherRobot/android-ota/releases/v0.4.9/cn/watcher-android-0.4.9.apk' }] },
    }),
    {
      version: '0.4.9',
      url: 'https://download.orulink.cn/WatcherRobot/android-ota/releases/v0.4.9/cn/watcher-android-0.4.9.apk',
    },
  );
  assert.equal(
    parseAndroidManifest({
      versionName: '0.4.9',
      apk: { urls: [{ url: 'https://evil.example.com/app.apk' }] },
    }),
    null,
  );

  assert.deepEqual(
    parseTauriLatestJson(
      {
        version: 'v0.3.7',
        platforms: {
          'windows-x86_64': {
            url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.7/WatcheRobot.Desktop_0.3.7_x64-setup.exe',
          },
        },
      },
      'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/',
    ),
    {
      version: '0.3.7',
      url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.7/WatcheRobot.Desktop_0.3.7_x64-setup.exe',
    },
  );

  const sampleAppcast = `<?xml version="1.0"?>
    <rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle" version="2.0">
      <channel>
        <item>
          <sparkle:shortVersionString>0.3.7</sparkle:shortVersionString>
          <enclosure length="123" url="https://download.orulink.cn/WatcherRobot/desktop/cn/macos-dmg-ota/releases/v0.3.7/Watcher.Desktop.CN_0.3.7_aarch64.dmg" type="application/octet-stream"/>
        </item>
      </channel>
    </rss>`;
  assert.deepEqual(
    parseSparkleAppcastXml(sampleAppcast, 'https://download.orulink.cn/'),
    {
      version: '0.3.7',
      url: 'https://download.orulink.cn/WatcherRobot/desktop/cn/macos-dmg-ota/releases/v0.3.7/Watcher.Desktop.CN_0.3.7_aarch64.dmg',
    },
  );
  assert.equal(parseSparkleAppcastXml(sampleAppcast, 'https://github.com/orulink-ai/watcher-desktop-releases/'), null);
});

test('resolveDownloadsManifest updates from live feeds and falls back per-platform on failures', async () => {
  const responses = new Map([
    [
      DOWNLOAD_FEED_URLS.cnAndroid,
      {
        ok: true,
        json: async () => ({
          versionName: '0.4.9',
          apk: { urls: [{ url: 'https://download.orulink.cn/WatcherRobot/android-ota/releases/v0.4.9/cn/watcher-android-0.4.9.apk' }] },
        }),
      },
    ],
    [
      DOWNLOAD_FEED_URLS.cnDesktopWindows,
      { ok: false },
    ],
    [
      DOWNLOAD_FEED_URLS.cnDesktopMacos,
      {
        ok: true,
        text: async () => `<rss><channel><item><title>0.3.7</title><enclosure url="https://download.orulink.cn/WatcherRobot/desktop/cn/macos-dmg-ota/releases/v0.3.7/Watcher.Desktop.CN_0.3.7_aarch64.dmg"/></item></channel></rss>`,
      },
    ],
    [
      DOWNLOAD_FEED_URLS.globalDesktopWindows,
      {
        ok: true,
        json: async () => ({
          version: '0.3.7',
          platforms: {
            'windows-x86_64': {
              url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.7/WatcheRobot.Desktop_0.3.7_x64-setup.exe',
            },
          },
        }),
      },
    ],
  ]);

  const fetcher = async (url) => {
    if (url === DOWNLOAD_FEED_URLS.globalDesktopMacos) throw new Error('network timeout');
    return responses.get(url);
  };

  const resolved = await resolveDownloadsManifest({ fetcher, fallback: FALLBACK_DOWNLOADS });
  assert.equal(resolved.cnAndroid.version, '0.4.9');
  assert.equal(resolved.cnDesktopWindows.version, FALLBACK_DOWNLOADS.cnDesktopWindows.version);
  assert.equal(resolved.cnDesktopMacos.version, '0.3.7');
  assert.equal(resolved.globalDesktopWindows.version, '0.3.7');
  assert.equal(resolved.globalDesktopMacos.version, FALLBACK_DOWNLOADS.globalDesktopMacos.version);
});

test('parseGitHubReleasesForGlobal picks newest published exe and dmg across releases', () => {
  const releases = [
    { tag_name: 'ota-global-stable', draft: false, prerelease: false, assets: [{ name: 'latest.json', browser_download_url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/ota-global-stable/latest.json' }] },
    { tag_name: 'desktop-global-v0.3.8', draft: false, prerelease: true, assets: [{ name: 'WatcheRobot.Desktop_0.3.8_x64-setup.exe', browser_download_url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.8/WatcheRobot.Desktop_0.3.8_x64-setup.exe' }] },
    { tag_name: 'desktop-global-v0.3.7', draft: false, prerelease: false, assets: [{ name: 'WatcheRobot.Desktop_0.3.7_x64-setup.exe', browser_download_url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.7/WatcheRobot.Desktop_0.3.7_x64-setup.exe' }] },
    { tag_name: 'desktop-global-v0.3.6', draft: false, prerelease: false, assets: [{ name: 'Watcher.Desktop.Global_0.3.6_aarch64.dmg', browser_download_url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.6/Watcher.Desktop.Global_0.3.6_aarch64.dmg' }] },
  ];
  assert.deepEqual(parseGitHubReleasesForGlobal(releases), {
    globalDesktopWindows: {
      version: '0.3.7',
      url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.7/WatcheRobot.Desktop_0.3.7_x64-setup.exe',
    },
    globalDesktopMacos: {
      version: '0.3.6',
      url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.6/Watcher.Desktop.Global_0.3.6_aarch64.dmg',
    },
  });
});

test('refreshRegionDownloads updates only the requested region and keeps existing values on failure', async () => {
  const fetcher = async (url) => {
    if (url === GLOBAL_RELEASES_API_URL) {
      return {
        ok: true,
        json: async () => [
          {
            tag_name: 'desktop-global-v0.3.7',
            draft: false,
            prerelease: false,
            assets: [
              {
                name: 'WatcheRobot.Desktop_0.3.7_x64-setup.exe',
                browser_download_url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.7/WatcheRobot.Desktop_0.3.7_x64-setup.exe',
              },
            ],
          },
        ],
      };
    }
    if (url === DOWNLOAD_FEED_URLS.cnAndroid) {
      return {
        ok: true,
        json: async () => ({
          versionName: '0.4.9',
          apk: { urls: [{ url: 'https://download.orulink.cn/WatcherRobot/android-ota/releases/v0.4.9/cn/watcher-android-0.4.9.apk' }] },
        }),
      };
    }
    return { ok: false };
  };

  const afterGlobal = await refreshRegionDownloads('global', { fetcher, current: FALLBACK_DOWNLOADS });
  assert.equal(afterGlobal.globalDesktopWindows.version, '0.3.7');
  assert.equal(afterGlobal.globalDesktopMacos.version, FALLBACK_DOWNLOADS.globalDesktopMacos.version);
  assert.equal(afterGlobal.cnAndroid.version, FALLBACK_DOWNLOADS.cnAndroid.version);

  const afterCn = await refreshRegionDownloads('cn', { fetcher, current: afterGlobal });
  assert.equal(afterCn.cnAndroid.version, '0.4.9');
  assert.equal(afterCn.globalDesktopWindows.version, '0.3.7');
});

test('generate writes downloads.json to generated root and public output', async () => {
  const root = await mkdtemp(join(tmpdir(), 'watche-downloads-gen-'));
  const output = join(root, 'out');
  try {
    await mkdir(root, { recursive: true });
    await writeFile(join(root, 'README_zh.md'), '# 项目');
    await writeFile(join(root, 'README.md'), '# Project');
    await generate(root, output, 'v1', { downloads: FALLBACK_DOWNLOADS });
    const internal = JSON.parse(await readFile(join(output, 'downloads.json'), 'utf8'));
    const publicCopy = JSON.parse(await readFile(join(output, 'public/downloads.json'), 'utf8'));
    assert.deepEqual(internal, FALLBACK_DOWNLOADS);
    assert.deepEqual(publicCopy, FALLBACK_DOWNLOADS);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
