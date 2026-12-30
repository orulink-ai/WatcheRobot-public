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

function setupDetailsHashOpen(router: { onAfterRouteChange?: (to: string) => void }) {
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
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    }
  };
  window.addEventListener("hashchange", openTargetDetails);
  window.addEventListener("popstate", () => requestAnimationFrame(openTargetDetails));
  const prevAfter = router.onAfterRouteChange;
  router.onAfterRouteChange = (to: string) => {
    prevAfter?.(to);
    requestAnimationFrame(openTargetDetails);
  };
  requestAnimationFrame(openTargetDetails);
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
    if (typeof window !== "undefined") {
      setupImageLightbox(context.router);
      setupDetailsHashOpen(context.router);
    }
  },
};
