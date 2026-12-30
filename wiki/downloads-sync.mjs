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
    version: '0.4.10',
    url: 'https://download.orulink.cn/WatcherRobot/android-ota/releases/v0.4.10/cn/watcher-android-0.4.10.apk',
  },
  cnDesktopWindows: {
    version: '0.3.9',
    url: 'https://download.orulink.cn/WatcherRobot/desktop/cn/windows-exe-ota/releases/v0.3.9/desktop-cn-v0.3.9-windows-build.20261226.150311/WatcheRobot.Desktop_0.3.9_x64-setup.exe',
  },
  cnDesktopMacos: {
    version: '0.3.7',
    url: 'https://download.orulink.cn/WatcherRobot/desktop/cn/macos-dmg-ota/releases/v0.3.7/desktop-cn-v0.3.7-macos-build.20261226.174116/Watcher.Desktop.CN_0.3.7_aarch64.dmg',
  },
  globalDesktopWindows: {
    version: '0.3.7',
    url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.7/WatcheRobot.Desktop_0.3.7_x64-setup.exe',
  },
  globalDesktopMacos: {
    version: '0.3.10',
    url: 'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.10/Watcher.Desktop.Global_0.3.10_aarch64.dmg',
  },
};

const SEMVER_SOURCE = '\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?';
const VERSION_PATTERN = new RegExp(`^${SEMVER_SOURCE}$`);
const FILE_VERSION_PATTERN = new RegExp(`_(${SEMVER_SOURCE})_`);
const TAG_VERSION_PATTERN = new RegExp(`v(${SEMVER_SOURCE})$`);

function normalizeEntry(version, url, allowedPrefix) {
  const cleanVersion = typeof version === 'string' ? version.trim().replace(/^v/, '') : '';
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  if (!VERSION_PATTERN.test(cleanVersion) || !cleanUrl.startsWith(allowedPrefix)) {
    return null;
  }
  return { version: cleanVersion, url: cleanUrl };
}

/** Compare two SemVer strings (`a > b` returns positive, `a < b` returns negative). */
export function compareSemver(a, b) {
  const [coreA, preA = ''] = String(a).split('-', 2);
  const [coreB, preB = ''] = String(b).split('-', 2);
  const partsA = coreA.split('.').map(Number);
  const partsB = coreB.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (partsA[i] || 0) - (partsB[i] || 0);
    if (diff !== 0) return diff;
  }
  if (!preA && preB) return 1;
  if (preA && !preB) return -1;
  return preA.localeCompare(preB);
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
  const fileMatch = assetName.match(FILE_VERSION_PATTERN);
  if (fileMatch) return fileMatch[1];
  const tagMatch = String(release?.tag_name ?? '').match(TAG_VERSION_PATTERN);
  return tagMatch?.[1] ?? '';
}

function pickHigherSemver(current, candidate) {
  if (!candidate) return current;
  if (!current || compareSemver(candidate.version, current.version) > 0) return candidate;
  return current;
}

/** Extract the highest-SemVer published Global Windows & macOS installers from GitHub Releases API JSON. */
export function parseGitHubReleasesForGlobal(releases, allowedPrefix = GLOBAL_RELEASE_PREFIX) {
  if (!Array.isArray(releases)) return {};
  let globalDesktopWindows = null;
  let globalDesktopMacos = null;
  for (const release of releases) {
    if (!release || release.draft || release.prerelease || !Array.isArray(release.assets)) continue;
    for (const asset of release.assets) {
      const name = String(asset?.name ?? '');
      if (/\.exe$/i.test(name)) {
        globalDesktopWindows = pickHigherSemver(
          globalDesktopWindows,
          normalizeEntry(versionFromReleaseAsset(release, name), asset.browser_download_url, allowedPrefix),
        );
      } else if (/\.dmg$/i.test(name)) {
        globalDesktopMacos = pickHigherSemver(
          globalDesktopMacos,
          normalizeEntry(versionFromReleaseAsset(release, name), asset.browser_download_url, allowedPrefix),
        );
      }
    }
  }
  const result = {};
  if (globalDesktopWindows) result.globalDesktopWindows = globalDesktopWindows;
  if (globalDesktopMacos) result.globalDesktopMacos = globalDesktopMacos;
  return result;
}

const FEED_SPECS = [
  { key: 'cnAndroid', region: 'cn', url: DOWNLOAD_FEED_URLS.cnAndroid, format: 'json', parse: (data) => parseAndroidManifest(data, CN_HOST_PREFIX) },
  { key: 'cnDesktopWindows', region: 'cn', url: DOWNLOAD_FEED_URLS.cnDesktopWindows, format: 'json', parse: (data) => parseTauriLatestJson(data, CN_HOST_PREFIX) },
  { key: 'cnDesktopMacos', region: 'cn', url: DOWNLOAD_FEED_URLS.cnDesktopMacos, format: 'text', parse: (xml) => parseSparkleAppcastXml(xml, CN_HOST_PREFIX) },
  { key: 'globalDesktopWindows', region: 'global', url: DOWNLOAD_FEED_URLS.globalDesktopWindows, format: 'json', parse: (data) => parseTauriLatestJson(data, GLOBAL_RELEASE_PREFIX) },
  { key: 'globalDesktopMacos', region: 'global', url: DOWNLOAD_FEED_URLS.globalDesktopMacos, format: 'text', parse: (xml) => parseSparkleAppcastXml(xml, GLOBAL_RELEASE_PREFIX) },
];

async function fetchFeed(url, format, fetcher, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(url, { cache: 'no-store', signal: controller.signal });
    if (!response?.ok) return null;
    return format === 'json' ? await response.json() : await response.text();
  } finally {
    clearTimeout(timer);
  }
}

async function collectFeedEntries(specs, fetcher, timeoutMs) {
  const updates = {};
  let successCount = 0;
  const results = await Promise.allSettled(
    specs.map(async (spec) => {
      const payload = await fetchFeed(spec.url, spec.format, fetcher, timeoutMs);
      return [spec.key, spec.parse(payload)];
    }),
  );
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const [key, entry] = result.value;
    if (entry) {
      updates[key] = entry;
      successCount += 1;
    }
  }
  return { updates, successCount };
}

/**
 * Resolve the latest verified installer versions and URLs from public stable OTA feeds (used at build time).
 * Any feed error or unexpected payload safely falls back per-platform to `fallback`.
 */
export async function resolveDownloadsManifest({ fetcher = fetch, fallback = FALLBACK_DOWNLOADS, timeoutMs = 8000 } = {}) {
  const { updates } = await collectFeedEntries(FEED_SPECS, fetcher, timeoutMs);
  return { ...structuredClone(fallback), ...updates };
}

/**
 * Refresh live download metadata in the browser for the selected region (`'cn'` or `'global'`).
 * Returns `{ updates, ok }` containing only that region's resolved entries so concurrent switches never overwrite other regions.
 */
export async function refreshRegionDownloads(region, { fetcher = fetch, timeoutMs = 4000 } = {}) {
  if (region === 'cn') {
    const cnSpecs = FEED_SPECS.filter((spec) => spec.region === 'cn');
    const { updates, successCount } = await collectFeedEntries(cnSpecs, fetcher, timeoutMs);
    return { updates, ok: successCount === cnSpecs.length };
  }
  if (region === 'global') {
    try {
      const releases = await fetchFeed(GLOBAL_RELEASES_API_URL, 'json', fetcher, timeoutMs);
      if (!Array.isArray(releases)) return { updates: {}, ok: false };
      const updates = parseGitHubReleasesForGlobal(releases);
      return { updates, ok: Object.keys(updates).length > 0 };
    } catch {
      return { updates: {}, ok: false };
    }
  }
  return { updates: {}, ok: false };
}
