import DefaultTheme from "vitepress/theme";
import SkillPrompt from "./SkillPrompt.vue";
import MarketplacePrompt from "./MarketplacePrompt.vue";
import McpPrompt from "./McpPrompt.vue";
import SoftwareDownload from "./SoftwareDownload.vue";
import JobyFlasher from "./JobyFlasher.vue";
import FaqCenter from "./FaqCenter.vue";
import "@fontsource-variable/noto-sans-sc";
import "@fontsource-variable/jetbrains-mono";

import "./custom.css";
import { setupImageLightbox } from "./image-lightbox";

export default {
  ...DefaultTheme,
  enhanceApp(context) {
    DefaultTheme.enhanceApp?.(context);
    context.app.component("SkillPrompt", SkillPrompt);
    context.app.component("MarketplacePrompt", MarketplacePrompt);
    context.app.component("McpPrompt", McpPrompt);
    context.app.component("SoftwareDownload", SoftwareDownload);
    context.app.component("JobyFlasher", JobyFlasher);
    context.app.component("FaqCenter", FaqCenter);
    if (typeof window !== "undefined") setupImageLightbox(context.router);
  },
};
