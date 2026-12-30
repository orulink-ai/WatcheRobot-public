<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { FAQ_ITEMS } from '../../faq-data.mjs';

const props = defineProps<{
  category: string;
  english?: boolean;
}>();

const openIds = ref<Set<string>>(new Set());

const langKey = computed<'en' | 'zh'>(() => (props.english ? 'en' : 'zh'));

const items = computed(() =>
  FAQ_ITEMS.filter(item => item.category === props.category).map(item => ({
    id: item.id,
    copy: item[langKey.value],
  })),
);

function toggle(id: string) {
  const next = new Set(openIds.value);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  openIds.value = next;
}

function syncFromHash() {
  if (typeof window === 'undefined') return;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return;
  if (!items.value.some(item => item.id === hash)) return;
  const next = new Set(openIds.value);
  next.add(hash);
  openIds.value = next;
  nextTick(() => {
    document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

onMounted(() => {
  syncFromHash();
  window.addEventListener('hashchange', syncFromHash);
});

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('hashchange', syncFromHash);
  }
});
</script>

<template>
  <div class="faq-group-box">
    <div
      v-for="item in items"
      :id="item.id"
      :key="item.id"
      :class="['faq-row', { 'is-open': openIds.has(item.id) }]"
    >
      <button
        type="button"
        class="faq-row-trigger"
        :aria-expanded="openIds.has(item.id)"
        :aria-controls="`${item.id}-content`"
        @click="toggle(item.id)"
      >
        <span class="faq-caret-wrap" aria-hidden="true">
          <svg class="faq-caret" viewBox="0 0 12 12" fill="currentColor">
            <path d="M2.4 4.1a.55.55 0 0 1 .46-.25h6.28a.55.55 0 0 1 .44.88L6.44 8.78a.55.55 0 0 1-.88 0L2.42 4.73a.55.55 0 0 1-.02-.63Z" />
          </svg>
        </span>
        <span class="faq-row-title">{{ item.copy.question }}</span>
      </button>

      <div :id="`${item.id}-content`" class="faq-row-collapse" role="region">
        <div class="faq-row-collapse-inner">
          <div class="faq-row-body">
            <p v-for="(para, pIdx) in item.copy.paragraphs" :key="pIdx" class="faq-para">
              {{ para }}
            </p>

            <ul v-if="item.copy.bullets && item.copy.bullets.length" class="faq-bullets">
              <li v-for="(bullet, bIdx) in item.copy.bullets" :key="bIdx">{{ bullet }}</li>
            </ul>

            <p v-if="item.copy.links && item.copy.links.length" class="faq-refs">
              <span class="faq-refs-label">{{ english ? 'See also: ' : '相关文档：' }}</span>
              <template v-for="(link, lIdx) in item.copy.links" :key="link.to">
                <a :href="link.to" class="faq-ref-link">{{ link.label }}</a>
                <span v-if="lIdx < item.copy.links.length - 1" class="faq-refs-sep">{{ english ? ', ' : '、' }}</span>
              </template>
            </p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Perplexity Docs–style grouped hairline accordion container */
.faq-group-box {
  margin: 14px 0 8px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 16px;
  background: var(--vp-c-bg);
  overflow: hidden;
}

:global(.dark) .faq-group-box {
  background: var(--vp-c-bg-alt);
}

.faq-row {
  scroll-margin-top: calc(var(--vp-nav-height) + 20px);
}

.faq-row + .faq-row {
  border-top: 1px solid var(--vp-c-divider);
}

.faq-row-trigger {
  width: 100%;
  padding: 14px 20px;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  cursor: pointer;
  font: inherit;
  color: var(--vp-c-text-1);
  transition: background-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.faq-row-trigger:hover {
  background: var(--vp-c-bg-soft);
}

.faq-row-trigger:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--vp-c-brand-1);
}

.faq-caret-wrap {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--vp-c-text-3);
}

.faq-caret {
  width: 12px;
  height: 12px;
  transform: rotate(-90deg);
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), color 150ms ease;
}

.faq-row.is-open .faq-caret {
  transform: rotate(0deg);
  color: var(--vp-c-text-1);
}

.faq-row-title {
  font-size: 15px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--vp-c-text-1);
}

/* Smooth grid-row collapse without layout jump */
.faq-row-collapse {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}

.faq-row.is-open .faq-row-collapse {
  grid-template-rows: 1fr;
  opacity: 1;
}

.faq-row-collapse-inner {
  overflow: hidden;
}

/* Flush left alignment at 20px matching Perplexity Docs accordion-content */
.faq-row-body {
  padding: 0 20px 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.faq-para {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.72;
  color: var(--vp-c-text-2);
}

.faq-bullets {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 14.5px;
  line-height: 1.7;
  color: var(--vp-c-text-2);
}

.faq-bullets li {
  margin: 0;
}

.faq-refs {
  margin: 2px 0 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--vp-c-text-3);
}

.faq-ref-link {
  color: var(--vp-c-text-1);
  text-decoration: underline;
  text-decoration-color: var(--vp-c-text-3);
  text-underline-offset: 3px;
  transition: text-decoration-color 150ms ease;
}

.faq-ref-link:hover {
  text-decoration-color: currentcolor;
}

@media (max-width: 640px) {
  .faq-row-trigger {
    padding: 13px 16px;
    gap: 10px;
  }

  .faq-row-body {
    padding: 0 16px 14px 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .faq-caret,
  .faq-row-collapse,
  .faq-row-trigger {
    transition: none !important;
  }
}
</style>
