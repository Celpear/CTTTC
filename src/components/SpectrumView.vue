<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { SpectrumFrame } from '../audio/listener'

const props = defineProps<{
  frame: SpectrumFrame | null
  active?: boolean
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let raf = 0

function draw() {
  const canvas = canvasRef.value
  const frame = props.frame
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const dpr = window.devicePixelRatio || 1
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  // Track glow backdrop
  const grad = ctx.createLinearGradient(0, 0, w, 0)
  grad.addColorStop(0, 'rgba(20, 40, 48, 0.2)')
  grad.addColorStop(0.5, 'rgba(0, 180, 160, 0.12)')
  grad.addColorStop(1, 'rgba(20, 40, 48, 0.2)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  if (!frame) {
    ctx.fillStyle = 'rgba(180, 210, 220, 0.35)'
    ctx.font = '12px "IBM Plex Sans", sans-serif'
    ctx.fillText('Spectrum idle', 12, 20)
    return
  }

  const bins = frame.bins
  const n = bins.length
  const barW = w / Math.min(n, 256)
  const count = Math.min(n, 256)
  for (let i = 0; i < count; i++) {
    const db = bins[Math.floor((i / count) * n)]!
    const norm = Math.min(1, Math.max(0, (db + 100) / 70))
    const bh = norm * (h - 8)
    ctx.fillStyle = `rgba(0, 220, 190, ${0.25 + norm * 0.75})`
    ctx.fillRect(i * barW, h - bh, Math.max(1, barW - 0.5), bh)
  }
}

watch(
  () => props.frame,
  () => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(draw)
  },
)

onMounted(() => {
  draw()
  window.addEventListener('resize', draw)
})
onUnmounted(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', draw)
})
</script>

<template>
  <canvas ref="canvasRef" class="spectrum" :class="{ active }" />
</template>

<style scoped>
.spectrum {
  width: 100%;
  height: clamp(64px, 18vw, 88px);
  display: block;
  border-radius: 2px;
  background: rgba(0, 0, 0, 0.35);
  max-width: 100%;
}
.spectrum.active {
  box-shadow: inset 0 0 0 1px rgba(0, 220, 190, 0.25);
}
</style>
