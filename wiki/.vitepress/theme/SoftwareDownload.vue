<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';

const props = defineProps<{ english?: boolean }>();

type Region = 'cn' | 'global';

const CN_ANDROID_FALLBACK = {
  version: '0.4.4',
  url: 'https://download.orulink.cn/WatcherRobot/android-ota/releases/v0.4.4/cn/watcher-android-0.4.4.apk',
};
const CN_DESKTOP_WIN_FALLBACK = {
  version: '0.3.4',
  url: 'https://download.orulink.cn/WatcherRobot/desktop/cn/windows-exe-ota/releases/v0.3.4/desktop-cn-v0.3.4-windows-build.20261202.110755/WatcheRobot.Desktop_0.3.4_x64-setup.exe',
};
const CN_DESKTOP_MAC_FALLBACK =
  'https://download.orulink.cn/WatcherRobot/desktop/cn/macos-dmg-ota/releases/v0.3.4/desktop-cn-v0.3.4-macos-build.20261202.105805/Watcher.Desktop.CN_0.3.4_aarch64.dmg';

const GLOBAL_APP_STORE_URL = 'https://apps.apple.com/app/id6793041548';
const GLOBAL_GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=com.watcherrobotapp.global';
const CN_TESTFLIGHT_URL = 'https://testflight.apple.com/join/XFCFsm5M';

const GLOBAL_DESKTOP_VERSION = '0.3.4';
const GLOBAL_DESKTOP_WIN_URL =
  'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.4/WatcheRobot.Desktop_0.3.4_x64-setup.exe';
const GLOBAL_DESKTOP_MAC_URL =
  'https://github.com/orulink-ai/watcher-desktop-releases/releases/download/desktop-global-v0.3.4/Watcher.Desktop.Global_0.3.4_aarch64.dmg';

const CN_ANDROID_MANIFEST = 'https://download.orulink.cn/WatcherRobot/android-ota/stable/cn/android-update.json';
const CN_WINDOWS_MANIFEST = 'https://download.orulink.cn/WatcherRobot/desktop/cn/windows-exe-ota/stable/latest.json';

const region = ref<Region>(props.english ? 'global' : 'cn');

const cnAndroidVersion = ref(CN_ANDROID_FALLBACK.version);
const cnAndroidUrl = ref(CN_ANDROID_FALLBACK.url);
const cnWinVersion = ref(CN_DESKTOP_WIN_FALLBACK.version);
const cnWinUrl = ref(CN_DESKTOP_WIN_FALLBACK.url);
const cnMacUrl = ref(CN_DESKTOP_MAC_FALLBACK);

watch(
  () => props.english,
  isEn => {
    region.value = isEn ? 'global' : 'cn';
  },
  { immediate: true },
);

function setRegion(next: Region) {
  region.value = next;
}

const mobileOptions = computed(() => {
  if (region.value === 'cn') {
    return [
      {
        eyebrow: props.english ? 'Android Official APK' : 'Android 官方安装包',
        title: props.english ? `Download APK (v${cnAndroidVersion.value})` : `直接下载 APK (v${cnAndroidVersion.value})`,
        url: cnAndroidUrl.value,
        icon: 'android' as const,
        download: true,
      },
      {
        eyebrow: props.english ? 'iOS Beta' : 'iOS 体验版',
        title: props.english ? 'Open TestFlight' : '前往 TestFlight',
        url: CN_TESTFLIGHT_URL,
        icon: 'testflight' as const,
        download: false,
      },
    ];
  }
  return [
    {
      eyebrow: 'Download on the',
      title: 'App Store',
      url: GLOBAL_APP_STORE_URL,
      icon: 'apple' as const,
      download: false,
    },
    {
      eyebrow: 'Get it on',
      title: 'Google Play',
      url: GLOBAL_GOOGLE_PLAY_URL,
      icon: 'play' as const,
      download: false,
    },
  ];
});

const desktopDownloads = computed(() => {
  if (region.value === 'cn') {
    return {
      version: cnWinVersion.value,
      windowsUrl: cnWinUrl.value,
      macosUrl: cnMacUrl.value,
    };
  }
  return {
    version: GLOBAL_DESKTOP_VERSION,
    windowsUrl: GLOBAL_DESKTOP_WIN_URL,
    macosUrl: GLOBAL_DESKTOP_MAC_URL,
  };
});

async function fetchJsonQuietly(url: string): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isAllowedCnUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('https://download.orulink.cn/');
}

onMounted(async () => {
  const queryRegion = new URLSearchParams(window.location.search).get('region');
  if (queryRegion === 'cn' || queryRegion === 'global') {
    region.value = queryRegion;
  }

  const [androidManifest, windowsManifest] = await Promise.all([
    fetchJsonQuietly(CN_ANDROID_MANIFEST),
    fetchJsonQuietly(CN_WINDOWS_MANIFEST),
  ]);

  if (androidManifest) {
    const ver = androidManifest.versionName ?? androidManifest.version;
    const url = androidManifest.apkUrl ?? androidManifest.downloadUrl ?? androidManifest.url;
    if (typeof ver === 'string' && /^\d+\.\d+\.\d+/.test(ver)) cnAndroidVersion.value = ver.replace(/^v/, '');
    if (isAllowedCnUrl(url)) cnAndroidUrl.value = url;
  }

  if (windowsManifest) {
    const ver = windowsManifest.version;
    if (typeof ver === 'string' && /^\d+\.\d+\.\d+/.test(ver)) cnWinVersion.value = ver.replace(/^v/, '');
    const platforms = windowsManifest.platforms;
    if (platforms && typeof platforms === 'object') {
      const win64 = (platforms as Record<string, unknown>)['windows-x86_64'];
      if (win64 && typeof win64 === 'object' && isAllowedCnUrl((win64 as Record<string, unknown>).url)) {
        cnWinUrl.value = (win64 as Record<string, unknown>).url as string;
      }
    } else if (isAllowedCnUrl(windowsManifest.url)) {
      cnWinUrl.value = windowsManifest.url;
    }
  }
});
</script>

<template>
  <div class="software-download">
    <div class="region-bar">
      <div class="region-tabs" role="tablist" :aria-label="english ? 'Download region' : '下载区域'">
        <button
          type="button"
          role="tab"
          :aria-selected="region === 'cn'"
          :class="['region-tab', { 'is-active': region === 'cn' }]"
          @click="setRegion('cn')"
        >
          {{ english ? 'Mainland China' : '中国大陆版' }}
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="region === 'global'"
          :class="['region-tab', { 'is-active': region === 'global' }]"
          @click="setRegion('global')"
        >
          {{ english ? 'Overseas (Global)' : '海外版 (Global)' }}
        </button>
      </div>
      <p class="region-note">
        {{
          english
            ? 'Mainland China and Overseas editions use separate accounts and Store sources (Gitee vs. Hugging Face) and cannot be switched after install.'
            : '中国大陆版与海外版使用独立账号体系与应用广场（Gitee / Hugging Face），安装后不可跨区切换。'
        }}
      </p>
    </div>

    <div class="download-cards">
      <section class="download-card">
        <div class="card-head">
          <h3>WatcheRobot App</h3>
          <span class="edition-pill">{{ region === 'cn' ? (english ? 'China Edition' : '中国大陆版') : 'Global' }}</span>
        </div>
        <p class="card-desc">
          {{
            english
              ? 'Phone companion app for QR Wi-Fi provisioning, remote control, and device settings.'
              : '手机端配网与随身控制应用，用于扫码配置 Wi-Fi、查看设备状态与遥控交互。'
          }}
        </p>
        <div class="store-badges">
          <a
            v-for="item in mobileOptions"
            :key="item.title"
            class="store-badge"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
            :download="item.download ? '' : undefined"
          >
            <svg v-if="item.icon === 'apple'" class="badge-icon apple-badge-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
            </svg>
            <svg v-else-if="item.icon === 'testflight'" class="badge-icon" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="#0A84FF" />
              <path d="M12 5.4c.85 0 1.45.7 1.3 1.54l-.72 4.1 3.91-1.42c.8-.29 1.6.38 1.4 1.2-.13.54-.55.94-1.08 1.07l-3.93.96 2.4 3.23c.51.68.1 1.65-.74 1.76-.54.07-1.07-.2-1.31-.69L12 14.4l-1.23 2.75c-.24.49-.77.76-1.31.69-.84-.11-1.25-1.08-.74-1.76l2.4-3.23-3.93-.96c-.53-.13-.95-.53-1.08-1.07-.2-.82.6-1.49 1.4-1.2l3.91 1.42-.72-4.1C10.55 6.1 11.15 5.4 12 5.4z" fill="#FFFFFF" />
            </svg>
            <svg v-else-if="item.icon === 'play'" class="badge-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3.61 1.81C3.23 2.04 3 2.48 3 3.08v17.84c0 .6.23 1.04.61 1.27l10.2-10.19L3.61 1.81z" fill="#4285F4" />
              <path d="M13.81 12L3.61 1.81c.24-.14.54-.17.87-.02l13.25 7.56L13.81 12z" fill="#34A853" />
              <path d="M17.73 9.35L13.81 12l3.92 2.65 3.13-1.78c.85-.49.85-1.28 0-1.74l-3.13-1.78z" fill="#FBBC04" />
              <path d="M13.81 12l3.92 2.65-13.25 7.56c-.33.15-.63.12-.87-.02L13.81 12z" fill="#EA4335" />
            </svg>
            <svg v-else class="badge-icon" viewBox="0 0 24 24" fill="#3DDC84" aria-hidden="true">
              <path d="M17.523 15.341a1.003 1.003 0 1 1 0-2.006 1.003 1.003 0 0 1 0 2.006m-11.046 0a1.003 1.003 0 1 1 0-2.006 1.003 1.003 0 0 1 0 2.006M17.88 9.216l1.79-3.101a.373.373 0 1 0-.646-.373l-1.813 3.14a11.31 11.31 0 0 0-10.422 0L4.976 5.742a.373.373 0 1 0-.646.373l1.79 3.101C3.108 10.858 1.074 13.84 1 17.34h22c-.074-3.5-2.108-6.482-5.12-8.124" />
            </svg>
            <span class="badge-copy">
              <span class="badge-eyebrow">{{ item.eyebrow }}</span>
              <span class="badge-title">{{ item.title }}</span>
            </span>
          </a>
        </div>
      </section>

      <section class="download-card">
        <div class="card-head">
          <div class="title-group">
            <h3>Watcher Desktop</h3>
            <span class="version-pill">v{{ desktopDownloads.version }}</span>
          </div>
          <span class="edition-pill">{{ region === 'cn' ? (english ? 'China Edition' : '中国大陆版') : 'Global' }}</span>
        </div>
        <p class="card-desc">
          {{
            english
              ? 'Desktop client for running Python apps, bridging Custom MCP tools into AI Chat, and managing your paired robot.'
              : '电脑端桌面客户端，用于运行 Python 应用、将自定义 MCP 工具接入 AI 对话与管理已配对设备。'
          }}
        </p>

        <div class="desktop-grid">
          <a
            class="desktop-btn"
            :href="desktopDownloads.windowsUrl"
            target="_blank"
            rel="noopener noreferrer"
            download
          >
            <svg class="desktop-icon" viewBox="0 0 24 24" fill="#0078D4" aria-hidden="true">
              <path d="M3 5.557l7.357-1.002v7.093H3V5.557zm8.248-1.132L21 3v8.648h-9.752V4.425zM3 12.536h7.357v7.108L3 18.63v-6.094zm8.248 0H21V21l-9.752-1.372v-7.092z" />
            </svg>
            <span class="desktop-copy">
              <span class="desktop-os">Windows</span>
              <span class="desktop-meta">{{ english ? 'x64 Installer (.exe)' : 'x64 安装包 (.exe)' }}</span>
            </span>
          </a>

          <a
            class="desktop-btn"
            :href="desktopDownloads.macosUrl"
            target="_blank"
            rel="noopener noreferrer"
            download
          >
            <svg class="desktop-icon macos-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
            </svg>
            <span class="desktop-copy">
              <span class="desktop-os">macOS</span>
              <span class="desktop-meta">Apple Silicon (.dmg)</span>
            </span>
          </a>
        </div>

        <p class="desktop-footer">
          {{
            english
              ? 'Supports Windows 10/11 (x64) and macOS Apple Silicon (M-series) with built-in auto-updates.'
              : '支持 Windows 10/11 (x64) 与 macOS Apple Silicon (M 系列)，安装后客户端内自动检查更新。'
          }}
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.software-download {
  margin: 24px 0 28px;
}

.region-bar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 18px;
}

.region-tabs {
  display: inline-flex;
  align-self: flex-start;
  padding: 4px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background: var(--vp-c-bg-soft);
  gap: 4px;
}

.region-tab {
  padding: 7px 18px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--vp-c-text-2);
  font: inherit;
  font-size: 13.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color var(--wr-motion-fast) var(--wr-motion-ease),
    color var(--wr-motion-fast) var(--wr-motion-ease);
}

.region-tab:hover {
  color: var(--vp-c-text-1);
}

.region-tab.is-active {
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}

.region-note {
  margin: 0;
  color: var(--vp-c-text-2);
  font-size: 13.5px;
  line-height: 1.6;
}

.download-cards {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.download-card {
  padding: 22px 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.title-group {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.card-head h3 {
  margin: 0;
  color: var(--vp-c-text-1);
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
}

.version-pill,
.edition-pill {
  padding: 2px 9px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-2);
  font-size: 12px;
  font-weight: 550;
  line-height: 1.5;
  white-space: nowrap;
}

.card-desc {
  margin: 0 0 16px;
  color: var(--vp-c-text-2);
  font-size: 14.5px;
  line-height: 1.65;
}

.store-badges {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.store-badge {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 10px;
  background: #000000;
  color: #ffffff !important;
  text-decoration: none !important;
  transition: transform var(--wr-motion-fast) var(--wr-motion-ease),
    border-color var(--wr-motion-fast) var(--wr-motion-ease),
    background-color var(--wr-motion-fast) var(--wr-motion-ease);
}

.store-badge:hover {
  transform: translateY(-1px);
  border-color: rgba(255, 255, 255, 0.45);
  background: #171717;
}

.badge-icon {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
}

.apple-badge-icon {
  color: #ffffff;
}

.badge-copy {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.badge-eyebrow {
  font-size: 10.5px;
  opacity: 0.78;
}

.badge-title {
  margin-top: 2px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.desktop-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.desktop-btn {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-1) !important;
  text-decoration: none !important;
  transition: border-color var(--wr-motion-fast) var(--wr-motion-ease),
    background-color var(--wr-motion-fast) var(--wr-motion-ease),
    transform var(--wr-motion-fast) var(--wr-motion-ease);
}

.desktop-btn:hover {
  transform: translateY(-1px);
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-bg);
}

.desktop-icon {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
}

.macos-icon {
  color: #1d1d1f;
}

:global(.dark) .macos-icon {
  color: #f5f5f7;
}

.desktop-copy {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.desktop-os {
  font-size: 15.5px;
  font-weight: 600;
}

.desktop-meta {
  margin-top: 2px;
  color: var(--vp-c-text-2);
  font-size: 12.5px;
}

.desktop-footer {
  margin: 14px 0 0;
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.6;
}

@media (max-width: 640px) {
  .download-card {
    padding: 18px;
  }

  .store-badges,
  .desktop-grid {
    grid-template-columns: 1fr;
  }
}
</style>
