<script setup lang="ts">
defineProps<{
  level: number
  peak: number
  active?: boolean
}>()
</script>

<template>
  <div class="meter" :class="{ active }">
    <div class="head">
      <span>Mic level</span>
      <strong>{{ Math.round(level * 100) }}%</strong>
    </div>
    <div class="track" aria-hidden="true">
      <div class="fill" :style="{ width: `${Math.min(100, level * 100)}%` }" />
      <div class="peak" :style="{ left: `${Math.min(100, peak * 100)}%` }" />
    </div>
    <p class="hint">
      {{
        !active
          ? 'Start receive — the bar should move when audio is present'
          : level < 0.02
            ? 'No level — wrong mic, muted, or no signal'
            : 'Mic is delivering audio'
      }}
    </p>
  </div>
</template>

<style scoped>
.meter {
  display: grid;
  gap: 0.4rem;
  padding: 0.75rem 0.85rem;
  background: rgba(0, 0, 0, 0.32);
  border: 1px solid rgba(80, 180, 255, 0.2);
}

.meter.active {
  border-color: rgba(80, 180, 255, 0.45);
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 0.72rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}

.head strong {
  font-family: "IBM Plex Mono", monospace;
  font-size: 1.05rem;
  letter-spacing: 0;
  text-transform: none;
  color: #9ec8ef;
}

.track {
  position: relative;
  height: 22px;
  background: #0a1218;
  overflow: hidden;
}

.fill {
  height: 100%;
  background: linear-gradient(90deg, #2a7ec4, #6ec8ff 55%, #7dffd4 100%);
  transition: width 50ms linear;
}

.peak {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background: #fff;
  opacity: 0.85;
  transition: left 80ms linear;
}

.hint {
  margin: 0;
  font-size: 0.82rem;
  color: var(--muted);
  line-height: 1.35;
}

.meter.active .hint {
  color: #9ec8ef;
}
</style>
