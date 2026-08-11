<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const x = defineModel<number>('x', { default: 0 }) // steer -1..1
const y = defineModel<number>('y', { default: 0 }) // throttle -1..1 (up = +)

const emit = defineEmits<{
  engage: []
}>()

const baseRef = ref<HTMLElement | null>(null)
const dragging = ref(false)
const knobX = ref(0)
const knobY = ref(0)
const maxTravel = ref(62)

const knobStyle = computed(() => ({
  transform: `translate(calc(-50% + ${knobX.value}px), calc(-50% + ${knobY.value}px))`,
}))

const active = computed(
  () => dragging.value || Math.hypot(x.value, y.value) > 0.05,
)

function syncMax() {
  const el = baseRef.value
  if (!el) return
  maxTravel.value = el.clientWidth * 0.31
  if (!dragging.value) {
    knobX.value = x.value * maxTravel.value
    knobY.value = -y.value * maxTravel.value
  }
}

function quantize(v: number): number {
  return Math.abs(v) < 0.08 ? 0 : Math.round(v * 100) / 100
}

function setFromClient(clientX: number, clientY: number) {
  const el = baseRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  let dx = clientX - cx
  let dy = clientY - cy
  const mag = Math.hypot(dx, dy)
  const max = maxTravel.value
  if (mag > max) {
    dx = (dx / mag) * max
    dy = (dy / mag) * max
  }
  knobX.value = dx
  knobY.value = dy
  x.value = quantize(dx / max)
  y.value = quantize(-dy / max)
}

function onPointerDown(e: PointerEvent) {
  dragging.value = true
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  emit('engage')
  syncMax()
  setFromClient(e.clientX, e.clientY)
}

function onPointerMove(e: PointerEvent) {
  if (!dragging.value) return
  setFromClient(e.clientX, e.clientY)
}

function onPointerUp() {
  dragging.value = false
  knobX.value = 0
  knobY.value = 0
  x.value = 0
  y.value = 0
}

watch([x, y], () => {
  if (dragging.value) return
  knobX.value = x.value * maxTravel.value
  knobY.value = -y.value * maxTravel.value
})

onMounted(() => {
  syncMax()
  window.addEventListener('resize', syncMax)
})
onUnmounted(() => {
  dragging.value = false
  window.removeEventListener('resize', syncMax)
})
</script>

<template>
  <div class="stick-wrap">
    <span class="label">XY-Controller</span>
    <div
      ref="baseRef"
      class="base"
      role="application"
      aria-label="Analog stick throttle and steer"
      tabindex="0"
      @pointerdown.prevent="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <div class="cross-h" />
      <div class="cross-v" />
      <div class="ring" />
      <div class="knob" :class="{ active }" :style="knobStyle" />
      <span class="axis n">Thr+</span>
      <span class="axis s">Thr−</span>
      <span class="axis w">L</span>
      <span class="axis e">R</span>
    </div>
    <span class="value">X {{ x.toFixed(2) }} · Y {{ y.toFixed(2) }}</span>
  </div>
</template>

<style scoped>
.stick-wrap {
  display: grid;
  gap: 0.45rem;
  justify-items: center;
  width: min(100%, 240px);
}

.label {
  font-size: 0.72rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--muted);
}

.base {
  position: relative;
  width: min(68vw, 220px);
  height: min(68vw, 220px);
  aspect-ratio: 1;
  border-radius: 50%;
  touch-action: none;
  cursor: grab;
  background:
    radial-gradient(circle at 50% 40%, #3a2e28 0%, #1a1410 58%, #0e0a08 100%);
  box-shadow:
    inset 0 0 0 2px rgba(255, 140, 60, 0.3),
    inset 0 12px 28px rgba(0, 0, 0, 0.5),
    0 8px 0 #0a0806;
  user-select: none;
}

.base:active {
  cursor: grabbing;
}

.cross-h,
.cross-v {
  position: absolute;
  background: rgba(255, 196, 154, 0.12);
  pointer-events: none;
}

.cross-h {
  left: 16%;
  right: 16%;
  top: 50%;
  height: 2px;
  margin-top: -1px;
}

.cross-v {
  top: 16%;
  bottom: 16%;
  left: 50%;
  width: 2px;
  margin-left: -1px;
}

.ring {
  position: absolute;
  inset: 22%;
  border-radius: 50%;
  border: 1px dashed rgba(255, 196, 154, 0.22);
  pointer-events: none;
}

.knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 32%;
  height: 32%;
  max-width: 68px;
  max-height: 68px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 35% 28%, #ffd2a8, #e06a28 52%, #5a2814 100%);
  box-shadow:
    0 5px 10px rgba(0, 0, 0, 0.5),
    inset 0 2px 0 rgba(255, 255, 255, 0.35);
  will-change: transform;
}

.knob.active {
  box-shadow:
    0 5px 16px rgba(224, 106, 40, 0.5),
    inset 0 2px 0 rgba(255, 255, 255, 0.4);
}

.axis {
  position: absolute;
  font-size: clamp(0.55rem, 2.4vw, 0.65rem);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(255, 196, 154, 0.45);
  pointer-events: none;
}

.axis.n { top: 8px; left: 50%; transform: translateX(-50%); }
.axis.s { bottom: 8px; left: 50%; transform: translateX(-50%); }
.axis.w { left: 10px; top: 50%; transform: translateY(-50%); }
.axis.e { right: 10px; top: 50%; transform: translateY(-50%); }

.value {
  font-family: "IBM Plex Mono", monospace;
  font-size: clamp(0.8rem, 3vw, 0.9rem);
  color: #ffc49a;
}
</style>
