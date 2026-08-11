<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { RcCommand } from '../protocol/rc'

const props = defineProps<{
  command: RcCommand
  live?: boolean
}>()

const stageRef = ref<HTMLElement | null>(null)
const fullscreen = ref(false)
const hostHeight = ref(0)
const x = ref(0.5) // 0..1 normalized
const y = ref(0.5)
const heading = ref(-Math.PI / 2) // radians, 0 = +X (right)
const speed = ref(0)
const trail = ref<Array<{ x: number; y: number }>>([])
const stageW = ref(400)
const stageH = ref(320)

let raf = 0
let lastT = 0

const MAX_SPEED = 0.55 // norm units / s
const ACCEL = 1.4
const BRAKE = 2.2
const DRAG = 1.1
const STEER_RATE = 2.8 // rad/s at full steer & speed

function measure() {
  const el = stageRef.value
  if (!el) return
  stageW.value = el.clientWidth || 400
  stageH.value = el.clientHeight || 320
}

function enterFullscreen() {
  hostHeight.value = stageRef.value?.offsetHeight ?? 240
  fullscreen.value = true
  document.body.style.overflow = 'hidden'
  requestAnimationFrame(() => measure())
}

function exitFullscreen() {
  if (!fullscreen.value) return
  fullscreen.value = false
  document.body.style.overflow = ''
  requestAnimationFrame(() => measure())
}

const hostStyle = computed(() =>
  fullscreen.value ? { height: `${hostHeight.value}px` } : undefined,
)

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape' && fullscreen.value) {
    e.preventDefault()
    exitFullscreen()
  }
}

function step(now: number) {
  if (!lastT) lastT = now
  const dt = Math.min(0.05, (now - lastT) / 1000)
  lastT = now

  const thr = props.command.throttle
  const ste = props.command.steer
  const maxV = MAX_SPEED

  if (Math.abs(thr) > 0.02) {
    speed.value += thr * ACCEL * dt
  } else {
    const s = speed.value
    const dec = Math.sign(s) * Math.min(Math.abs(s), DRAG * dt)
    speed.value -= dec
  }
  if (speed.value > maxV) speed.value = maxV
  if (speed.value < -maxV * 0.65) speed.value = -maxV * 0.65
  if (thr * speed.value < 0) {
    speed.value += thr * BRAKE * dt
  }

  const steerScale = 0.22 + Math.min(1, Math.abs(speed.value) / (MAX_SPEED * 0.5)) * 0.78
  heading.value += ste * STEER_RATE * steerScale * Math.sign(speed.value || thr || 1) * dt

  const vx = Math.cos(heading.value) * speed.value
  const vy = Math.sin(heading.value) * speed.value
  x.value += vx * dt
  y.value += vy * dt

  const m = 0.06
  if (x.value < m) {
    x.value = m
    heading.value = Math.PI - heading.value
    speed.value *= 0.55
  } else if (x.value > 1 - m) {
    x.value = 1 - m
    heading.value = Math.PI - heading.value
    speed.value *= 0.55
  }
  if (y.value < m) {
    y.value = m
    heading.value = -heading.value
    speed.value *= 0.55
  } else if (y.value > 1 - m) {
    y.value = 1 - m
    heading.value = -heading.value
    speed.value *= 0.55
  }

  if (Math.abs(speed.value) > 0.04) {
    const last = trail.value[trail.value.length - 1]
    if (!last || Math.hypot(last.x - x.value, last.y - y.value) > 0.012) {
      trail.value = [...trail.value.slice(-48), { x: x.value, y: y.value }]
    }
  }

  raf = requestAnimationFrame(step)
}

const carStyle = computed(() => {
  const px = x.value * stageW.value
  const py = y.value * stageH.value
  const deg = (heading.value * 180) / Math.PI + 90
  const moving = Math.abs(speed.value) > 0.02
  return {
    transform: `translate(${px}px, ${py}px) translate(-50%, -50%) rotate(${deg}deg)`,
    filter: props.live
      ? 'drop-shadow(0 6px 10px rgba(0,0,0,0.45))'
      : 'drop-shadow(0 4px 6px rgba(0,0,0,0.3))',
    opacity: props.live || moving ? 1 : 0.75,
  }
})

const trailPoints = computed(() =>
  trail.value
    .map((p) => `${(p.x * stageW.value).toFixed(1)},${(p.y * stageH.value).toFixed(1)}`)
    .join(' '),
)

watch(fullscreen, () => {
  requestAnimationFrame(() => measure())
})

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  window.addEventListener('keydown', onKeyDown)
  raf = requestAnimationFrame(step)
})
onUnmounted(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', measure)
  window.removeEventListener('keydown', onKeyDown)
  document.body.style.overflow = ''
})
</script>

<template>
  <div class="host" :style="hostStyle">
    <div ref="stageRef" class="stage" :class="{ live, fullscreen }">
      <div class="plane" aria-hidden="true">
        <div class="grid" />
        <div class="ring" />
        <svg class="trail" v-if="trailPoints">
          <polyline :points="trailPoints" />
        </svg>
      </div>

      <div class="car" :style="carStyle">
        <div class="shadow" />
        <div class="body">
          <div class="nose" />
          <div class="cabin" />
          <div class="stripe" />
        </div>
        <div class="wheel fl" />
        <div class="wheel fr" />
        <div class="wheel rl" />
        <div class="wheel rr" />
        <div v-if="command.action === 'horn'" class="horn-pulse" />
      </div>

      <div class="hud">
        <span>{{ (speed * 100).toFixed(0) }}</span>
        <small>speed</small>
      </div>

      <button
        v-if="!fullscreen"
        type="button"
        class="fs-btn"
        title="Fullscreen plane"
        aria-label="Enter fullscreen"
        @click="enterFullscreen"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            fill="currentColor"
            d="M4 4h6v2H6v4H4V4zm10 0h6v6h-2V6h-4V4zM4 14h2v4h4v2H4v-6zm14 0h2v6h-6v-2h4v-4z"
          />
        </svg>
      </button>

      <button
        v-else
        type="button"
        class="close-btn"
        title="Exit fullscreen (Esc)"
        aria-label="Exit fullscreen"
        @click="exitFullscreen"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            fill="currentColor"
            d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3 1.4 1.4z"
          />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.host {
  width: 100%;
}

.stage {
  position: relative;
  width: 100%;
  height: clamp(200px, 48vw, 360px);
  min-height: 200px;
  overflow: hidden;
  border-radius: 4px;
  background:
    radial-gradient(ellipse 70% 60% at 50% 45%, rgba(0, 160, 140, 0.14), transparent 65%),
    linear-gradient(160deg, #0a1216 0%, #132428 50%, #0e1a1c 100%);
  box-shadow: inset 0 0 0 1px rgba(0, 220, 190, 0.15);
}

.stage.live {
  box-shadow:
    inset 0 0 0 1px rgba(0, 220, 190, 0.35),
    0 0 24px rgba(0, 180, 160, 0.08);
}

.stage.fullscreen {
  position: fixed;
  inset: 0;
  z-index: 1000;
  width: 100vw;
  height: 100dvh;
  min-height: 100dvh;
  border-radius: 0;
  box-shadow: none;
}

.plane {
  position: absolute;
  inset: 0;
}

.grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(0, 220, 190, 0.07) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 220, 190, 0.07) 1px, transparent 1px);
  background-size: 36px 36px;
  mask-image: radial-gradient(ellipse 75% 70% at 50% 50%, #000 40%, transparent 100%);
}

.stage.fullscreen .grid {
  background-size: 48px 48px;
  mask-image: none;
}

.ring {
  position: absolute;
  left: 50%;
  top: 50%;
  width: min(70%, 280px);
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  border: 1px dashed rgba(0, 220, 190, 0.18);
  border-radius: 50%;
  pointer-events: none;
}

.stage.fullscreen .ring {
  width: min(55vmin, 420px);
}

.trail {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.trail polyline {
  fill: none;
  stroke: rgba(0, 220, 190, 0.35);
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.car {
  position: absolute;
  left: 0;
  top: 0;
  width: clamp(40px, 12vw, 52px);
  height: clamp(60px, 18vw, 78px);
  will-change: transform;
  z-index: 2;
}

.stage.fullscreen .car {
  width: clamp(52px, 7vmin, 72px);
  height: clamp(78px, 10.5vmin, 108px);
}

.shadow {
  position: absolute;
  left: 8%;
  right: 8%;
  bottom: 2px;
  height: 10px;
  background: radial-gradient(ellipse, rgba(0, 0, 0, 0.45), transparent 70%);
  filter: blur(1px);
}

.body {
  position: absolute;
  inset: 8px 6px 10px;
  background: linear-gradient(180deg, #d8f5ef 0%, #3ec9b0 45%, #157a68 100%);
  border-radius: 14px 14px 10px 10px;
  box-shadow:
    inset 0 -6px 0 rgba(0, 0, 0, 0.12),
    inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

.nose {
  position: absolute;
  left: 18%;
  right: 18%;
  top: -4px;
  height: 12px;
  background: linear-gradient(180deg, #9fe8d8, #2aad96);
  border-radius: 8px 8px 2px 2px;
}

.cabin {
  position: absolute;
  left: 18%;
  right: 18%;
  top: 28%;
  height: 28%;
  background: linear-gradient(180deg, #0a1c22, #1a3842);
  border-radius: 6px;
  opacity: 0.92;
}

.stripe {
  position: absolute;
  left: 44%;
  top: 6%;
  bottom: 8%;
  width: 12%;
  background: #0d2a30;
  opacity: 0.5;
  border-radius: 2px;
}

.wheel {
  position: absolute;
  width: 12px;
  height: 18px;
  background: linear-gradient(90deg, #1a1a1a, #444 45%, #111);
  border-radius: 3px;
  box-shadow: 0 1px 0 #000;
}

.fl { left: 0; top: 14px; }
.fr { right: 0; top: 14px; }
.rl { left: 0; bottom: 12px; }
.rr { right: 0; bottom: 12px; }

.horn-pulse {
  position: absolute;
  inset: -14px;
  border: 2px solid rgba(255, 220, 100, 0.75);
  border-radius: 50%;
  animation: pulse 0.45s ease-out;
  pointer-events: none;
}

@keyframes pulse {
  from { transform: scale(0.55); opacity: 1; }
  to { transform: scale(1.5); opacity: 0; }
}

.hud {
  position: absolute;
  right: 10px;
  bottom: 8px;
  display: grid;
  justify-items: end;
  color: rgba(180, 230, 220, 0.7);
  font-family: "IBM Plex Mono", monospace;
  line-height: 1.1;
  pointer-events: none;
  z-index: 3;
}

.stage.fullscreen .hud {
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
}

.hud span {
  font-size: 1.1rem;
  color: #9fe8d8;
}

.stage.fullscreen .hud span {
  font-size: 1.35rem;
}

.hud small {
  font-size: 0.65rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.fs-btn,
.close-btn {
  position: absolute;
  z-index: 4;
  display: grid;
  place-items: center;
  border: 1px solid rgba(0, 220, 190, 0.35);
  background: rgba(6, 16, 20, 0.72);
  color: #9fe8d8;
  cursor: pointer;
  padding: 0;
  backdrop-filter: blur(6px);
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
}

.fs-btn:hover,
.close-btn:hover {
  background: rgba(10, 28, 32, 0.9);
  border-color: rgba(0, 220, 190, 0.65);
  color: #e8fff8;
}

.fs-btn {
  left: 8px;
  bottom: 8px;
  width: 36px;
  height: 36px;
  border-radius: 4px;
}

.close-btn {
  top: max(12px, env(safe-area-inset-top));
  right: max(12px, env(safe-area-inset-right));
  width: 44px;
  height: 44px;
  border-radius: 4px;
  border-color: rgba(158, 200, 239, 0.4);
  color: #d8e8f5;
}
</style>
