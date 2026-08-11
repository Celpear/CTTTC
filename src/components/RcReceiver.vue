<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { AudioListener, type SpectrumFrame } from '../audio/listener'
import { AudioWsChannel } from '../audio/wsChannel'
import { fromTelephoneMulaw } from '../audio/telephone'
import { playHorn, playPcmMonitor, getAudioContext } from '../audio/player'
import { FSK, decodeMessage, type DecodeStatus } from '../modem/acoustic'
import { decodeRc, IDLE, type RcCommand } from '../protocol/rc'
import RcModel from './RcModel.vue'
import SpectrumView from './SpectrumView.vue'
import MicLevelMeter from './MicLevelMeter.vue'

const channel = ref<'mic' | 'ws'>('ws')
const monitorAudio = ref(false)
const listening = ref(false)
const status = ref('WebSocket: receive FSK line audio')
const decodeInfo = ref('Decoder idle')
const wsStatus = ref('WS off')
const wsOk = ref(false)
const raw = ref('')
const log = ref<string[]>([])
const command = ref<RcCommand>({ ...IDLE })
const spectrum = ref<SpectrumFrame | null>(null)
const micLevel = ref(0)
const micPeak = ref(0)
const live = ref(false)
const packets = ref(0)

let listener: AudioListener | null = null
let ws: AudioWsChannel | null = null
let idleTimer: number | null = null
let lastWsText = ''
let lastWsAt = 0

function pushLog(line: string) {
  log.value = [line, ...log.value].slice(0, 14)
}

function applyText(text: string) {
  raw.value = text
  const cmd = decodeRc(text)
  if (cmd) {
    command.value = cmd
    live.value = true
    packets.value += 1
    status.value = `Signal OK · seq ${cmd.seq}`
    pushLog(`RC ← ${text}`)
    if (cmd.action === 'horn') {
      void getAudioContext().resume()
      playHorn()
    }
    if (idleTimer != null) clearTimeout(idleTimer)
    idleTimer = window.setTimeout(() => {
      live.value = false
      command.value = { ...command.value, throttle: 0, steer: 0, action: 'none' }
    }, 250)
  } else {
    status.value = `UTF-8 received (not an RC frame): ${text}`
    pushLog(`TXT ← ${text}`)
  }
}

function levelFromPcm(pcm: Float32Array): void {
  let sum = 0
  let peak = 0
  for (let i = 0; i < pcm.length; i += 8) {
    const v = pcm[i]!
    sum += v * v
    peak = Math.max(peak, Math.abs(v))
  }
  const n = Math.max(1, Math.floor(pcm.length / 8))
  const rms = Math.sqrt(sum / n)
  micLevel.value = Math.min(1, rms * 4.5)
  micPeak.value = Math.min(1, Math.max(peak * 3, micPeak.value * 0.96))
}

function ensureWs(): void {
  if (ws) return
  ws = new AudioWsChannel('rx')
  ws.connect({
    onStatus: (s) => {
      wsOk.value = s.connected
      wsStatus.value = s.detail
    },
    onAudio: (mu) => {
      if (!listening.value || channel.value !== 'ws') return
      const t0 = performance.now()
      const pcm = fromTelephoneMulaw(mu, FSK.sampleRate)
      levelFromPcm(pcm)
      if (monitorAudio.value) {
        void getAudioContext().resume()
        playPcmMonitor(pcm, FSK.sampleRate)
      }
      const pad = Math.floor(FSK.sampleRate * 0.01)
      const padded = new Float32Array(pcm.length + pad * 2)
      padded.set(pcm, pad)
      const { result, status: st } = decodeMessage(padded)
      const decMs = performance.now() - t0
      decodeInfo.value = `[${st.stage}] ${st.lastDetail} · decode ${decMs.toFixed(1)}ms`
      if (!result) return
      const now = performance.now()
      if (result.text === lastWsText && now - lastWsAt < 25) return
      lastWsText = result.text
      lastWsAt = now
      applyText(result.text)
    },
  })
}

async function startMic(): Promise<void> {
  listener = new AudioListener()
  await listener.start({
    onMessage: (msg) => applyText(msg.text),
    onSpectrum: (frame) => {
      spectrum.value = frame
    },
    onLevel: (frame) => {
      micLevel.value = frame.level
      micPeak.value = frame.peak
    },
    onDecodeStatus: (s: DecodeStatus) => {
      decodeInfo.value = `[${s.stage}] ${s.lastDetail}`
    },
  })
}

function stopAll(): void {
  listener?.stop()
  listener = null
  listening.value = false
  spectrum.value = null
  micLevel.value = 0
  micPeak.value = 0
}

async function toggle() {
  if (listening.value) {
    stopAll()
    status.value = 'Receive stopped'
    return
  }

  try {
    await getAudioContext().resume()
    if (channel.value === 'mic') {
      await startMic()
      status.value = 'Listening on microphone (FSK)…'
    } else {
      ensureWs()
      status.value = 'Listening on WS line audio…'
    }
    listening.value = true
  } catch (e) {
    status.value = e instanceof Error ? e.message : 'Receive failed'
    stopAll()
  }
}

onMounted(() => {
  ensureWs()
})

onUnmounted(() => {
  stopAll()
  ws?.disconnect()
  ws = null
  if (idleTimer != null) clearTimeout(idleTimer)
})
</script>

<template>
  <section class="receiver">
    <div class="listen-bar">
      <button class="listen" :class="{ on: listening }" @click="toggle">
        {{ listening ? '■ Stop' : '▶ Start receive' }}
      </button>
      <span class="meta">{{ packets }} packets received</span>
    </div>

    <div class="channels">
      <label :class="{ on: channel === 'ws' }">
        <input v-model="channel" type="radio" value="ws" :disabled="listening" />
        <span class="full">WebSocket (wired line sim)</span>
        <span class="short">WebSocket</span>
      </label>
      <label :class="{ on: channel === 'mic' }">
        <input v-model="channel" type="radio" value="mic" :disabled="listening" />
        <span class="full">Microphone (air / phone / radio)</span>
        <span class="short">Microphone</span>
      </label>
      <label class="monitor" :class="{ on: monitorAudio }" title="Listen in to received WS audio">
        <input v-model="monitorAudio" type="checkbox" :disabled="channel === 'mic'" />
        Listen in
      </label>
      <span class="ws" :class="{ ok: wsOk }">{{ wsStatus }}</span>
    </div>

    <RcModel :command="command" :live="live" />

    <div class="panel">
      <p class="status" :class="{ ok: live }">{{ status }}</p>
      <p class="decode">{{ decodeInfo }}</p>
      <MicLevelMeter :level="micLevel" :peak="micPeak" :active="listening" />
      <SpectrumView :frame="spectrum" :active="listening && channel === 'mic'" />

      <div class="values">
        <div>
          <span>Throttle</span>
          <strong>{{ command.throttle.toFixed(2) }}</strong>
        </div>
        <div>
          <span>Steer</span>
          <strong>{{ command.steer.toFixed(2) }}</strong>
        </div>
        <div>
          <span>Action</span>
          <strong>{{ command.action }}</strong>
        </div>
      </div>

      <code v-if="raw" class="raw">{{ raw }}</code>

      <ul class="log">
        <li v-for="(line, i) in log" :key="i">{{ line }}</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.receiver {
  display: grid;
  gap: clamp(0.75rem, 2.5vw, 1.1rem);
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  min-width: 0;
}

.listen-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem 0.85rem;
  align-items: center;
}

.listen {
  border: none;
  border-radius: 2px;
  padding: 0.75rem 1.4rem;
  font-family: "Bebas Neue", sans-serif;
  font-size: clamp(1.15rem, 4.5vw, 1.35rem);
  letter-spacing: 0.06em;
  background: linear-gradient(180deg, #6ec8ff, #2a7ec4);
  color: #041018;
  cursor: pointer;
}

.listen.on {
  background: linear-gradient(180deg, #ff8f6b, #c94a2a);
  color: #1a0804;
  animation: listen-pulse 1.4s ease-in-out infinite;
}

@keyframes listen-pulse {
  0%, 100% { filter: brightness(1); }
  50% { filter: brightness(1.12); }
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
  color: #9ec8ef;
  border-color: rgba(80, 180, 255, 0.4);
  background: rgba(0, 0, 0, 0.2);
}

.channels label.monitor.on {
  color: #7dffd4;
  border-color: rgba(0, 220, 190, 0.45);
}

.ws {
  font-family: "IBM Plex Mono", monospace;
  font-size: 0.72rem;
  word-break: break-word;
  flex: 1 1 100%;
}

.ws.ok {
  color: #7ec4ff;
}

.panel {
  display: grid;
  gap: 0.75rem;
  min-width: 0;
}

.status {
  margin: 0;
  color: var(--muted);
  font-size: clamp(0.85rem, 2.8vw, 0.95rem);
  overflow-wrap: anywhere;
}

.status.ok {
  color: #7ec4ff;
}

.decode {
  margin: 0;
  font-family: "IBM Plex Mono", monospace;
  font-size: clamp(0.72rem, 2.6vw, 0.8rem);
  color: #7ec4ff;
  opacity: 0.9;
  overflow-wrap: anywhere;
}

.values {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.55rem 0.75rem;
  min-width: 0;
}

.values div {
  display: grid;
  gap: 0.2rem;
  padding: 0.55rem 0.65rem;
  background: rgba(0, 0, 0, 0.28);
  border-top: 2px solid rgba(80, 180, 255, 0.4);
  min-width: 0;
}

.values span {
  font-size: 0.65rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}

.values strong {
  font-family: "IBM Plex Mono", monospace;
  font-size: clamp(0.95rem, 3.5vw, 1.15rem);
  color: #e8f0f7;
  overflow-wrap: anywhere;
}

.raw {
  display: block;
  padding: 0.65rem 0.8rem;
  background: rgba(0, 0, 0, 0.35);
  color: #7ec4ff;
  font-family: "IBM Plex Mono", monospace;
  font-size: clamp(0.8rem, 3vw, 0.9rem);
  overflow-x: auto;
  max-width: 100%;
}

.log {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.25rem;
  max-height: 160px;
  overflow: auto;
  font-family: "IBM Plex Mono", monospace;
  font-size: clamp(0.7rem, 2.5vw, 0.78rem);
  color: var(--muted);
}

@media (max-width: 640px) {
  .listen {
    flex: 1 1 100%;
    width: 100%;
  }

  .channels .full {
    display: none;
  }

  .channels .short {
    display: inline;
  }

  .values {
    grid-template-columns: 1fr 1fr;
  }

  .values div:last-child {
    grid-column: 1 / -1;
  }

  .log {
    max-height: 120px;
  }
}

@media (max-width: 380px) {
  .values {
    grid-template-columns: 1fr;
  }

  .values div:last-child {
    grid-column: auto;
  }
}
</style>
