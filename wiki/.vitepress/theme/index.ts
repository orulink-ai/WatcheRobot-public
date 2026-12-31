import { defineAsyncComponent } from "vue";
import DefaultTheme from "vitepress/theme";
import SkillPrompt from "./SkillPrompt.vue";
import MarketplacePrompt from "./MarketplacePrompt.vue";
import McpPrompt from "./McpPrompt.vue";
import SoftwareDownload from "./SoftwareDownload.vue";
import JobyFlasher from "./JobyFlasher.vue";
import "@fontsource-variable/noto-sans-sc";
import "@fontsource-variable/jetbrains-mono";

import "./custom.css";
import { setupImageLightbox } from "./image-lightbox";

function setupDetailsEnhancements(router: { onAfterRouteChange?: (to: string) => void | Promise<void> }) {
  if (typeof document === "undefined" || document.documentElement.dataset.wrDetailsEnhance === "ready") return;
  document.documentElement.dataset.wrDetailsEnhance = "ready";

  const openTargetDetails = () => {
    const rawHash = window.location.hash.replace(/^#/, "");
    if (!rawHash) return;
    let id = rawHash;
    try {
      id = decodeURIComponent(rawHash);
    } catch {
      // keep rawHash when percent-encoding is malformed
    }
    const target = document.getElementById(id);
    const details = target?.closest("details");
    if (details) {
      details.open = true;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      details.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    }
  };

  // Defer past Vue hydration and VitePress's nextTick(() => scrollTo(...)).
  const scheduleOpen = () => {
    setTimeout(() => {
      requestAnimationFrame(() => requestAnimationFrame(openTargetDetails));
    }, 0);
  };

  window.addEventListener("hashchange", openTargetDetails);
  window.addEventListener("beforeprint", () => {
    document.querySelectorAll<HTMLDetailsElement>(".vp-doc .faq-group details:not([open])").forEach(el => {
      el.open = true;
      el.dataset.wrPrintOpened = "1";
    });
  });
  window.addEventListener("afterprint", () => {
    document.querySelectorAll<HTMLDetailsElement>('.vp-doc .faq-group details[data-wr-print-opened="1"]').forEach(el => {
      el.open = false;
      delete el.dataset.wrPrintOpened;
    });
  });

  const prevAfter = router.onAfterRouteChange;
  router.onAfterRouteChange = async (to: string) => {
    await prevAfter?.(to);
    scheduleOpen();
  };

  if (document.readyState === "complete") {
    scheduleOpen();
  } else {
    window.addEventListener("load", scheduleOpen, { once: true });
  }
}

export default {
  ...DefaultTheme,
  enhanceApp(context) {
    DefaultTheme.enhanceApp?.(context);
    context.app.component("SkillPrompt", SkillPrompt);
    context.app.component("MarketplacePrompt", MarketplacePrompt);
    context.app.component("McpPrompt", McpPrompt);
    context.app.component("SoftwareDownload", SoftwareDownload);
    context.app.component("JobyFlasher", JobyFlasher);
    context.app.component("RobotLogs", defineAsyncComponent(() => import("./RobotLogs.vue")));
    if (typeof window !== "undefined") {
      setupImageLightbox(context.router);
      setupDetailsEnhancements(context.router);
    }
  },
};
