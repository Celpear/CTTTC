<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { encodeBurst, playPcm, playPcmMonitor, getAudioContext } from '../audio/player'
import { AudioWsChannel } from '../audio/wsChannel'
import { encodeRc, type RcCommand } from '../protocol/rc'
import AnalogStick from './AnalogStick.vue'

const throttle = ref(0)
const steer = ref(0)
const action = ref<RcCommand['action']>('none')
const seq = ref(0)
const streaming = ref(false)
const transmitting = ref(false)
const lastSent = ref('')
const status = ref('WebSocket ready → start stream → move stick')
const packetsSent = ref(0)
const channel = ref<'speaker' | 'ws'>('ws')
const monitorAudio = ref(false)
const wsStatus = ref('WS off')
const wsOk = ref(false)

let loopActive = false
let hornHeld = false
let hornLatch = false // ensure at least one packet carries horn
const keys = new Set<string>()
let ws: AudioWsChannel | null = null

const preview = computed(() =>
  encodeRc({
    throttle: throttle.value,
    steer: steer.value,
    action: hornHeld || hornLatch || action.value === 'horn' ? 'horn' : 'none',
    seq: seq.value,
  }),
)

function applyKeyboardAxes() {
  let sx = 0
  let sy = 0
  if (keys.has('ArrowLeft') || keys.has('a')) sx -= 1
  if (keys.has('ArrowRight') || keys.has('d')) sx += 1
  if (keys.has('ArrowUp') || keys.has('w')) sy += 1
  if (keys.has('ArrowDown') || keys.has('s')) sy -= 1
  if (
    keys.has('ArrowLeft') ||
    keys.has('a') ||
    keys.has('ArrowRight') ||
    keys.has('d') ||
    keys.has('ArrowUp') ||
    keys.has('w') ||
    keys.has('ArrowDown') ||
    keys.has('s')
  ) {
    steer.value = sx
    throttle.value = sy
  }
}

async function ensureAudio(): Promise<void> {
  const ctx = getAudioContext()
  if (ctx.state === 'suspended') await ctx.resume()
}

function ensureWs(): void {
  if (ws) return
  ws = new AudioWsChannel('tx')
  ws.connect({
    onStatus: (s) => {
      wsOk.value = s.connected
      wsStatus.value = s.detail
    },
  })
}

async function streamLoop() {
  while (loopActive) {
    const t0 = performance.now()
    const hornNow = hornHeld || hornLatch
    const cmd: RcCommand = {
      throttle: throttle.value,
      steer: steer.value,
      action: hornNow ? 'horn' : 'none',
      seq: seq.value,
    }
    action.value = cmd.action
    seq.value = (seq.value + 1) % 256
    transmitting.value = true
    try {
      const burst = encodeBurst(cmd)
      if (channel.value === 'ws') {
        ensureWs()
        const ok = ws?.sendMulaw(burst.telephoneMulaw)
        if (!ok) throw new Error('WS not connected — run npm run dev (includes relay)')
        if (monitorAudio.value) {
          await ensureAudio()
          playPcmMonitor(burst.linePcm, burst.sampleRate)
        }
        const encodeMs = performance.now() - t0
        status.value = `ON AIR · ${burst.text} · enc ${encodeMs.toFixed(0)}ms / burst ~${burst.durationMs.toFixed(0)}ms`
        await new Promise((r) => setTimeout(r, 8))
      } else {
        // Real channel: line audio out the speaker — realtime, one burst after another.
        status.value = `ON AIR · speaker · ${burst.text} · ~${burst.durationMs.toFixed(0)}ms`
        await playPcm(burst.linePcm, burst.sampleRate)
        // Gap for AGC / decoder between packets (air / phone / radio).
        await new Promise((r) => setTimeout(r, 40))
      }
      lastSent.value = burst.text
      packetsSent.value += 1
      if (hornNow) hornLatch = false
    } catch (e) {
      status.value = e instanceof Error ? e.message : 'Transmit error'
      loopActive = false
      streaming.value = false
      break
    } finally {
      transmitting.value = false
      if (!hornHeld) action.value = 'none'
    }
  }
  if (!loopActive) status.value = 'Stream stopped'
}

async function startStream() {
  if (streaming.value) return
  if (channel.value === 'speaker') await ensureAudio()
  if (channel.value === 'ws') ensureWs()
  streaming.value = true
  loopActive = true
  status.value =
    channel.value === 'ws'
      ? 'WS FSK streaming…'
      : 'Speaker FSK streaming…'
  void streamLoop()
}

function stopStream() {
  loopActive = false
  streaming.value = false
  throttle.value = 0
  steer.value = 0
  action.value = 'none'
  hornHeld = false
  hornLatch = false
  keys.clear()
  status.value = 'Stream stopped'
}

function engage() {
  if (!streaming.value) void startStream()
}

function pressHorn() {
  hornHeld = true
  hornLatch = true
  action.value = 'horn'
  engage()
}

function releaseHorn() {
  hornHeld = false
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    stopStream()
    return
  }
  if (e.key === ' ') {
    e.preventDefault()
    if (!e.repeat) pressHorn()
    return
  }
  keys.add(e.key)
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(e.key)) {
    applyKeyboardAxes()
    engage()
  }
}

function onKeyUp(e: KeyboardEvent) {
  if (e.key === ' ') {
    releaseHorn()
    return
  }
  keys.delete(e.key)
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(e.key)) {
    applyKeyboardAxes()
    if (
      ![...keys].some((k) =>
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(k),
      )
    ) {
      steer.value = 0
      throttle.value = 0
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  ensureWs()
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  stopStream()
  ws?.disconnect()
  ws = null
})
</script>

<template>
  <section class="controller">
    <div class="stream-bar">
      <button
        class="stream-btn"
        :class="{ on: streaming }"
        @click="streaming ? stopStream() : startStream()"
      >
        {{ streaming ? '● ON AIR — Stop' : '▶ Start stream' }}
      </button>
      <span class="meta">{{ packetsSent }} packets · Esc stops</span>
    </div>

    <div class="channels">
      <label :class="{ on: channel === 'ws' }">
        <input v-model="channel" type="radio" value="ws" />
        <span class="full">WebSocket (wired line sim)</span>
        <span class="short">WebSocket</span>
      </label>
      <label :class="{ on: channel === 'speaker' }">
        <input v-model="channel" type="radio" value="speaker" />
        <span class="full">Speaker (air / phone / radio)</span>
        <span class="short">Speaker</span>
      </label>
      <label class="monitor" :class="{ on: monitorAudio }" :title="channel === 'speaker' ? 'Already using speaker output' : ''">
        <input v-model="monitorAudio" type="checkbox" :disabled="channel === 'speaker'" />
        Listen in
      </label>
      <span class="ws" :class="{ ok: wsOk }">{{ wsStatus }}</span>
    </div>

    <div class="pad" :class="{ live: streaming }">
      <AnalogStick v-model:x="steer" v-model:y="throttle" @engage="engage" />

      <div class="actions">
        <button
          class="action horn"
          @pointerdown.prevent="pressHorn()"
          @pointerup="releaseHorn()"
          @pointercancel="releaseHorn()"
          @pointerleave="releaseHorn()"
        >HORN</button>
      </div>
    </div>

    <div class="telemetry">
      <div class="meters">
        <label>
          Throttle (Y)
          <meter :value="(throttle + 1) / 2" />
          <span>{{ throttle.toFixed(2) }}</span>
        </label>
        <label>
          Steer (X)
          <meter :value="(steer + 1) / 2" />
          <span>{{ steer.toFixed(2) }}</span>
        </label>
      </div>
      <code class="packet">{{ preview }}</code>
      <p class="status" :class="{ pulse: transmitting }">{{ status }}</p>
      <p v-if="lastSent" class="last">Last sent: {{ lastSent }}</p>
      <p class="hint">
        FSK 1200/2200 Hz · speaker = channel · WASD · Space horn · Esc
      </p>
    </div>
  </section>
</template>

<style scoped>
.controller {
  display: grid;
  gap: clamp(0.75rem, 2.5vw, 1.25rem);
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

.stream-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem 0.85rem;
  align-items: center;
}

.stream-btn {
  border: none;
  border-radius: 2px;
  padding: 0.75rem 1.25rem;
  font-family: "Bebas Neue", sans-serif;
  font-size: clamp(1.15rem, 4.5vw, 1.35rem);
  letter-spacing: 0.06em;
  cursor: pointer;
  background: linear-gradient(180deg, #ffb070, #e06a28);
  color: #1a0a04;
}

.stream-btn.on {
  background: linear-gradient(180deg, #ff5a4a, #b02018);
  color: #fff;
  animation: onair 1.2s ease-in-out infinite;
}

@keyframes onair {
  0%, 100% { filter: brightness(1); }
  50% { filter: brightness(1.15); }
}

.meta {
  color: var(--muted);
  font-size: 0.85rem;
}

.channels {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  font-size: clamp(0.78rem, 2.8vw, 0.9rem);
  color: var(--muted);
}

.channels label {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  cursor: pointer;
  padding: 0.35rem 0.55rem;
  border: 1px solid transparent;
}

.channels .short {
  display: none;
}

.channels label.on {
  color: #ffc49a;
  border-color: rgba(255, 140, 60, 0.35);
  background: rgba(0, 0, 0, 0.2);
}

.channels label.monitor.on {
  color: #7dffd4;
  border-color: rgba(0, 220, 190, 0.4);
}

.ws {
  font-family: "IBM Plex Mono", monospace;
  font-size: 0.72rem;
  word-break: break-word;
  flex: 1 1 100%;
}

.ws.ok {
  color: #7dffd4;
}

.pad {
  display: flex;
  flex-wrap: wrap;
  gap: clamp(1rem, 4vw, 2rem);
  align-items: center;
  justify-content: center;
  padding: clamp(1rem, 3.5vw, 1.5rem);
  background:
    radial-gradient(circle at 30% 20%, rgba(255, 140, 60, 0.08), transparent 45%),
    linear-gradient(160deg, #221812, #16100d 60%, #1a1410);
  border: 1px solid rgba(255, 140, 60, 0.22);
  border-radius: clamp(16px, 4vw, 28px);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
  transition: border-color 200ms ease, box-shadow 200ms ease;
}

.pad.live {
  border-color: rgba(255, 90, 70, 0.55);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.04),
    0 0 0 1px rgba(255, 90, 70, 0.2);
}

.actions {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: min(140px, 100%);
  align-self: center;
}

.action {
  border: none;
  border-radius: 999px;
  padding: 0.9rem 1.4rem;
  min-height: 48px;
  font-family: "Bebas Neue", sans-serif;
  font-size: clamp(1.2rem, 5vw, 1.45rem);
  letter-spacing: 0.08em;
  cursor: pointer;
  touch-action: none;
  color: #061214;
  transition: transform 80ms ease;
}

.action:active {
  transform: scale(0.96);
}

.horn {
  background: linear-gradient(180deg, #ffe08a, #e0a83a);
}

.telemetry {
  display: grid;
  gap: 0.55rem;
  min-width: 0;
}

.meters {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem 1rem;
}

.meters label {
  display: grid;
  gap: 0.35rem;
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
  min-width: 0;
}

.meters label span {
  font-family: "IBM Plex Mono", monospace;
  font-size: 0.9rem;
  letter-spacing: 0;
  text-transform: none;
  color: #ffc49a;
}

meter {
  width: 100%;
  height: 10px;
}

.packet {
  display: block;
  padding: 0.65rem 0.8rem;
  background: rgba(0, 0, 0, 0.35);
  color: #ffc49a;
  font-family: "IBM Plex Mono", ui-monospace, monospace;
  font-size: clamp(0.8rem, 3vw, 0.95rem);
  border-left: 3px solid #e06a28;
  overflow-x: auto;
  max-width: 100%;
}

.status, .last, .hint {
  margin: 0;
  color: var(--muted);
  font-size: clamp(0.8rem, 2.8vw, 0.9rem);
  overflow-wrap: anywhere;
}

.status.pulse {
  color: #ffb070;
}

@media (max-width: 640px) {
  .stream-btn {
    flex: 1 1 100%;
    width: 100%;
  }

  .pad {
    flex-direction: row;
    flex-wrap: nowrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
  }

  .actions {
    min-width: 0;
    flex: 0 0 auto;
  }

  .action {
    padding: 1.1rem 1.15rem;
    min-width: 5.5rem;
  }

  .hint {
    display: none;
  }

  .channels label {
    font-size: 0.78rem;
  }

  .channels .full {
    display: none;
  }

  .channels .short {
    display: inline;
  }
}

@media (max-width: 380px) {
  .pad {
    flex-direction: column;
  }

  .actions {
    width: 100%;
  }

  .action {
    width: 100%;
  }
}
</style>
