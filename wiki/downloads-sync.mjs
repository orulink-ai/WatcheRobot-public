const CN_HOST_PREFIX = 'https://download.orulink.cn/';
const GLOBAL_RELEASE_PREFIX = 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/';

export const DOWNLOAD_FEED_URLS = {
  cnAndroid: 'https://download.orulink.cn/WatcherRobot/android-ota/stable/cn/android-update.json',
  cnDesktopWindows: 'https://download.orulink.cn/WatcherRobot/desktop/cn/windows-exe-ota/stable/latest.json',
  cnDesktopMacos: 'https://download.orulink.cn/WatcherRobot/desktop/cn/macos-dmg-ota/stable/appcast.xml',
  globalDesktopWindows: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/ota-global-stable/latest.json',
  globalDesktopMacos: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/ota-global-stable/appcast.xml',
};

export const FALLBACK_DOWNLOADS = {
  cnAndroid: {
    version: '0.4.8',
    url: 'https://download.orulink.cn/WatcherRobot/android-ota/releases/v0.4.8/cn/watcher-android-0.4.8.apk',
  },
  cnDesktopWindows: {
    version: '0.3.6',
    url: 'https://download.orulink.cn/WatcherRobot/desktop/cn/windows-exe-ota/releases/v0.3.6/desktop-cn-v0.3.6-windows-build.20261211.020012/WatcheRobot.Desktop_0.3.6_x64-setup.exe',
  },
  cnDesktopMacos: {
    version: '0.3.6',
    url: 'https://download.orulink.cn/WatcherRobot/desktop/cn/macos-dmg-ota/releases/v0.3.6/desktop-cn-v0.3.6-macos-build.20261211.033519/Watcher.Desktop.CN_0.3.6_aarch64.dmg',
  },
  globalDesktopWindows: {
    version: '0.3.6',
    url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.6/WatcheRobot.Desktop_0.3.6_x64-setup.exe',
  },
  globalDesktopMacos: {
    version: '0.3.6',
    url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.6/Watcher.Desktop.Global_0.3.6_aarch64.dmg',
  },
};

const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function normalizeEntry(version, url, allowedPrefix) {
  const cleanVersion = typeof version === 'string' ? version.trim().replace(/^v/, '') : '';
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  if (!VERSION_PATTERN.test(cleanVersion) || !cleanUrl.startsWith(allowedPrefix)) {
    return null;
  }
  return { version: cleanVersion, url: cleanUrl };
}

/** Parse CN Android OTA JSON (`android-update.json`). */
export function parseAndroidManifest(data, allowedPrefix = CN_HOST_PREFIX) {
  if (!data || typeof data !== 'object') return null;
  const version = data.versionName ?? data.version;
  const url = data.apk?.urls?.[0]?.url ?? data.apkUrl ?? data.downloadUrl ?? data.url;
  return normalizeEntry(version, url, allowedPrefix);
}

/** Parse Tauri Windows updater JSON (`latest.json`). */
export function parseTauriLatestJson(data, allowedPrefix) {
  if (!data || typeof data !== 'object') return null;
  const url = data.platforms?.['windows-x86_64']?.url ?? data.url;
  return normalizeEntry(data.version, url, allowedPrefix);
}

/** Parse Sparkle macOS `appcast.xml` for the newest release item. */
export function parseSparkleAppcastXml(xml, allowedPrefix) {
  if (typeof xml !== 'string') return null;
  const item = xml.match(/<item\b[^>]*>([\s\S]*?)<\/item>/i)?.[1];
  if (!item) return null;
  const version =
    item.match(/<sparkle:shortVersionString>\s*([^<\s]+)\s*<\/sparkle:shortVersionString>/i)?.[1] ??
    item.match(/<title>\s*([^<\s]+)\s*<\/title>/i)?.[1];
  const enclosure = item.match(/<enclosure\b[^>]*>/i)?.[0] ?? '';
  const url = enclosure.match(/\burl=(['"])([^'"]+)\1/i)?.[2];
  return normalizeEntry(version, url, allowedPrefix);
}

const FEED_SPECS = [
  ['cnAndroid', DOWNLOAD_FEED_URLS.cnAndroid, 'json', (data) => parseAndroidManifest(data, CN_HOST_PREFIX)],
  ['cnDesktopWindows', DOWNLOAD_FEED_URLS.cnDesktopWindows, 'json', (data) => parseTauriLatestJson(data, CN_HOST_PREFIX)],
  ['cnDesktopMacos', DOWNLOAD_FEED_URLS.cnDesktopMacos, 'text', (xml) => parseSparkleAppcastXml(xml, CN_HOST_PREFIX)],
  ['globalDesktopWindows', DOWNLOAD_FEED_URLS.globalDesktopWindows, 'json', (data) => parseTauriLatestJson(data, GLOBAL_RELEASE_PREFIX)],
  ['globalDesktopMacos', DOWNLOAD_FEED_URLS.globalDesktopMacos, 'text', (xml) => parseSparkleAppcastXml(xml, GLOBAL_RELEASE_PREFIX)],
];

async function fetchFeed(url, format, fetcher, timeoutMs) {
  const response = await fetcher(url, {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response?.ok) return null;
  return format === 'json' ? response.json() : response.text();
}

/**
 * Resolve the latest verified installer versions and URLs from public stable OTA feeds.
 * Any feed error or unexpected payload safely falls back per-platform to `fallback`.
 */
export async function resolveDownloadsManifest({
  fetcher = fetch,
  fallback = FALLBACK_DOWNLOADS,
  timeoutMs = 8000,
} = {}) {
  const resolved = structuredClone(fallback);
  const results = await Promise.allSettled(
    FEED_SPECS.map(async ([key, url, format, parse]) => {
      const payload = await fetchFeed(url, format, fetcher, timeoutMs);
      const parsed = parse(payload);
      return [key, parsed];
    }),
  );
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const [key, entry] = result.value;
    if (entry) resolved[key] = entry;
  }
  return resolved;
}
