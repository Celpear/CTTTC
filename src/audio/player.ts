import { encodeCommand } from '../modem/acoustic'
import { resample } from './resample'
import { PHONE, toTelephoneMulaw, toTelephonePcm } from './telephone'
import type { RcCommand } from '../protocol/rc'

let sharedCtx: AudioContext | null = null

export function getAudioContext(): AudioContext {
  if (!sharedCtx) sharedCtx = new AudioContext()
  return sharedCtx
}

export type EncodedBurst = {
  /** Clean FSK at modem rate (decoder reference). */
  samples: Float32Array
  sampleRate: number
  bytes: number
  text: string
  durationMs: number
  /**
   * Bandlimited line audio for speaker / radio / analog phone
   * (300–3400 Hz @ 8 kHz, peak-normalized).
   */
  linePcm: Float32Array
  /** G.711 μ-law of the same line audio (WS / digital phone). */
  telephoneMulaw: Uint8Array
}

export function encodeBurst(cmd: RcCommand): EncodedBurst {
  const enc = encodeCommand(cmd)
  const linePcm = toTelephonePcm(enc.samples, enc.sampleRate)
  const telephoneMulaw = toTelephoneMulaw(enc.samples, enc.sampleRate)
  return {
    ...enc,
    sampleRate: PHONE.sampleRate,
    durationMs: (linePcm.length / PHONE.sampleRate) * 1000,
    linePcm,
    telephoneMulaw,
  }
}

export async function playPcm(
  samples: Float32Array,
  sampleRate: number,
): Promise<number> {
  const ctx = getAudioContext()
  if (ctx.state === 'suspended') await ctx.resume()
  const pcm = resample(samples, sampleRate, ctx.sampleRate)
  const buffer = ctx.createBuffer(1, pcm.length, ctx.sampleRate)
  buffer.copyToChannel(new Float32Array(pcm), 0)
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.connect(ctx.destination)
  src.start()
  const durationMs = (pcm.length / ctx.sampleRate) * 1000
  await new Promise<void>((resolve) => {
    src.onended = () => resolve()
  })
  return durationMs
}

/**
 * Local monitor: play bursts back-to-back (like the TX speaker path).
 * WS sends can overlap in time for latency; stacking them all would sound like noise.
 * While a burst is audible we keep only the latest pending packet.
 */
let monitorPlaying = false
let monitorPending: { samples: Float32Array; sampleRate: number } | null = null

function pumpMonitor(): void {
  if (monitorPlaying) return
  const next = monitorPending
  monitorPending = null
  if (!next) return
  monitorPlaying = true

  void (async () => {
    try {
      const ctx = getAudioContext()
      if (ctx.state === 'suspended') await ctx.resume()
      const pcm = resample(next.samples, next.sampleRate, ctx.sampleRate)
      const buffer = ctx.createBuffer(1, pcm.length, ctx.sampleRate)
      buffer.copyToChannel(new Float32Array(pcm), 0)
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.connect(ctx.destination)
      await new Promise<void>((resolve) => {
        src.onended = () => resolve()
        src.start()
      })
    } catch {
      /* ignore monitor errors */
    } finally {
      monitorPlaying = false
      pumpMonitor()
    }
  })()
}

export function playPcmMonitor(samples: Float32Array, sampleRate: number): void {
  monitorPending = { samples, sampleRate }
  pumpMonitor()
}

export async function playEncodedCommand(
  cmd: RcCommand,
): Promise<{ durationMs: number; bytes: number; text: string }> {
  const burst = encodeBurst(cmd)
  const durationMs = await playPcm(burst.linePcm, burst.sampleRate)
  return { durationMs, bytes: burst.bytes, text: burst.text }
}

let lastHornAt = 0

/** Short dual-tone car horn (Web Audio, no asset file). */
export function playHorn(): void {
  const now = performance.now()
  if (now - lastHornAt < 120) return
  lastHornAt = now

  void (async () => {
    try {
      const ctx = getAudioContext()
      if (ctx.state === 'suspended') await ctx.resume()
      const t0 = ctx.currentTime
      const dur = 0.35

      const master = ctx.createGain()
      master.gain.setValueAtTime(0.001, t0)
      master.gain.exponentialRampToValueAtTime(0.55, t0 + 0.015)
      master.gain.exponentialRampToValueAtTime(0.001, t0 + dur)
      master.connect(ctx.destination)

      for (const freq of [340, 440]) {
        const osc = ctx.createOscillator()
        osc.type = 'sawtooth'
        osc.frequency.value = freq
        const g = ctx.createGain()
        g.gain.value = 0.5
        osc.connect(g)
        g.connect(master)
        osc.start(t0)
        osc.stop(t0 + dur)
      }
    } catch {
      /* ignore */
    }
  })()
}
