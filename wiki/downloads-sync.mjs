const CN_HOST_PREFIX = 'https://download.orulink.cn/';
const GLOBAL_RELEASE_PREFIX = 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/';

export const GLOBAL_RELEASES_API_URL =
  'https://api.github.com/repos/orulink-ai/watcher-desktop-releases/releases?per_page=10';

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

function versionFromReleaseAsset(release, assetName) {
  const fileMatch = assetName.match(/_(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)_/);
  if (fileMatch) return fileMatch[1];
  const tagMatch = String(release?.tag_name ?? '').match(/v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/);
  return tagMatch?.[1] ?? '';
}

/** Extract the newest published Global Windows & macOS installers from GitHub Releases API JSON. */
export function parseGitHubReleasesForGlobal(releases, allowedPrefix = GLOBAL_RELEASE_PREFIX) {
  if (!Array.isArray(releases)) return {};
  let globalDesktopWindows = null;
  let globalDesktopMacos = null;
  for (const release of releases) {
    if (!release || release.draft || release.prerelease || !Array.isArray(release.assets)) continue;
    for (const asset of release.assets) {
      const name = String(asset?.name ?? '');
      if (!globalDesktopWindows && /\.exe$/i.test(name)) {
        globalDesktopWindows = normalizeEntry(
          versionFromReleaseAsset(release, name),
          asset.browser_download_url,
          allowedPrefix,
        );
      } else if (!globalDesktopMacos && /\.dmg$/i.test(name)) {
        globalDesktopMacos = normalizeEntry(
          versionFromReleaseAsset(release, name),
          asset.browser_download_url,
          allowedPrefix,
        );
      }
    }
    if (globalDesktopWindows && globalDesktopMacos) break;
  }
  const result = {};
  if (globalDesktopWindows) result.globalDesktopWindows = globalDesktopWindows;
  if (globalDesktopMacos) result.globalDesktopMacos = globalDesktopMacos;
  return result;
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
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response?.ok) return null;
  return format === 'json' ? response.json() : response.text();
}

/**
 * Resolve the latest verified installer versions and URLs from public stable OTA feeds (used at build time).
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

/**
 * Refresh live download metadata in the browser for the selected region (`'cn'` or `'global'`).
 * Uses CORS-safe endpoints (`download.orulink.cn` for CN; `api.github.com` for Global) and keeps existing values on failure.
 */
export async function refreshRegionDownloads(
  region,
  { fetcher = fetch, current = FALLBACK_DOWNLOADS, timeoutMs = 4000 } = {},
) {
  const next = { ...current };
  if (region === 'cn') {
    const cnSpecs = FEED_SPECS.slice(0, 3);
    const results = await Promise.allSettled(
      cnSpecs.map(async ([key, url, format, parse]) => [key, parse(await fetchFeed(url, format, fetcher, timeoutMs))]),
    );
    for (const result of results) {
      if (result.status !== 'fulfilled') continue;
      const [key, entry] = result.value;
      if (entry) next[key] = entry;
    }
    return next;
  }
  if (region === 'global') {
    try {
      const releases = await fetchFeed(GLOBAL_RELEASES_API_URL, 'json', fetcher, timeoutMs);
      return { ...next, ...parseGitHubReleasesForGlobal(releases) };
    } catch {
      return next;
    }
  }
  return next;
}
