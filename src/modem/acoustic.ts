/**
 * Fast binary FSK modem @ 8 kHz (telephone-friendly tones).
 * Wire payload: fixed 6-byte RC frame (not verbose UTF-8 text).
 */
import { bytesToBits, bitsToBytes } from './bits'
import {
  decodeRc,
  decodeRcBinary,
  encodeRc,
  encodeRcBinary,
  type RcCommand,
} from '../protocol/rc'

export const FSK = {
  sampleRate: 8_000,
  /** Bell-like tones — sit cleanly in phone / radio audio (~300–3400 Hz). */
  spaceHz: 1200,
  markHz: 2200,
  /**
   * Samples per bit @ 8 kHz.
   * 16 → 500 baud: short enough for RC, robust enough for Luft/Telefon/Funk.
   */
  bitSamples: 16,
  preamblePairs: 6, // 12 bits 1010…
  syncWord: 0xc5,
  frameBytes: 6,
} as const

export type DecodeStatus = {
  energy: number
  syncScore: number
  syncOffset: number
  stage: 'idle' | 'energy' | 'sync' | 'crc_fail' | 'ok'
  lastDetail: string
}

export type DecodeResult = {
  text: string
  offset: number
  syncScore: number
  cmd: RcCommand
}

function syncBits(): number[] {
  const bits: number[] = []
  for (let i = 0; i < FSK.preamblePairs; i++) bits.push(1, 0)
  for (let i = 7; i >= 0; i--) bits.push((FSK.syncWord >> i) & 1)
  return bits
}

function tone(bit: number, samples: number, phase: { p: number }): Float32Array {
  const freq = bit ? FSK.markHz : FSK.spaceHz
  const out = new Float32Array(samples)
  const fade = Math.min(2, Math.floor(samples / 4))
  for (let i = 0; i < samples; i++) {
    let env = 1
    if (fade > 0) {
      if (i < fade) env = (i + 1) / (fade + 1)
      if (i >= samples - fade) env = (samples - i) / (fade + 1)
    }
    out[i] = Math.sin(phase.p) * 0.9 * env
    phase.p += (2 * Math.PI * freq) / FSK.sampleRate
    if (phase.p > Math.PI * 2) phase.p -= Math.PI * 2
  }
  return out
}

function goertzel(block: Float32Array, freq: number): number {
  const n = block.length
  const w = (2 * Math.PI * freq) / FSK.sampleRate
  const coeff = 2 * Math.cos(w)
  let s0 = 0
  let s1 = 0
  let s2 = 0
  for (let i = 0; i < n; i++) {
    s0 = block[i]! + coeff * s1 - s2
    s2 = s1
    s1 = s0
  }
  return s1 * s1 + s2 * s2 - coeff * s1 * s2
}

function bitFromBlock(block: Float32Array): { bit: number; score: number } {
  const m = goertzel(block, FSK.markHz)
  const s = goertzel(block, FSK.spaceHz)
  const bit = m >= s ? 1 : 0
  const tot = m + s + 1e-12
  return { bit, score: Math.abs(m - s) / tot }
}

function rms(samples: Float32Array, from = 0, len = samples.length): number {
  const end = Math.min(samples.length, from + len)
  let a = 0
  let n = 0
  for (let i = from; i < end; i += 2) {
    a += samples[i]! * samples[i]!
    n++
  }
  return n ? Math.sqrt(a / n) : 0
}

function agc(samples: Float32Array): Float32Array {
  let peak = 1e-6
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!))
  const g = 0.92 / peak
  const out = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) out[i] = samples[i]! * g
  return out
}

/** Encode an RC command into a short FSK burst (~80–100 ms). */
export function encodeCommand(cmd: RcCommand): {
  samples: Float32Array
  sampleRate: number
  bytes: number
  text: string
  durationMs: number
} {
  const frame = encodeRcBinary(cmd)
  const text = encodeRc(cmd)
  const dataBits = bytesToBits(frame)
  const bits = [...syncBits(), ...dataBits]

  const phase = { p: 0 }
  /** Lead/tail silence so AGC / phone / radio can settle. */
  const lead = Math.floor(FSK.sampleRate * 0.02)
  const tail = Math.floor(FSK.sampleRate * 0.02)
  const chunks: Float32Array[] = [new Float32Array(lead)]
  for (const b of bits) chunks.push(tone(b, FSK.bitSamples, phase))
  chunks.push(new Float32Array(tail))

  let total = 0
  for (const c of chunks) total += c.length
  const samples = new Float32Array(total)
  let o = 0
  for (const c of chunks) {
    samples.set(c, o)
    o += c.length
  }
  return {
    samples,
    sampleRate: FSK.sampleRate,
    bytes: frame.length,
    text,
    durationMs: (total / FSK.sampleRate) * 1000,
  }
}

/** Text helper for tests — prefers RC text → binary FSK. */
export function encodeMessage(text: string): {
  samples: Float32Array
  sampleRate: number
  bytes: number
} {
  const cmd = decodeRc(text) ?? { throttle: 0, steer: 0, action: 'none' as const, seq: 0 }
  const enc = encodeCommand(cmd)
  return { samples: enc.samples, sampleRate: enc.sampleRate, bytes: enc.bytes }
}

function readBits(
  samples: Float32Array,
  start: number,
  count: number,
): { bits: number[]; score: number } | null {
  const bits: number[] = []
  let scoreSum = 0
  for (let i = 0; i < count; i++) {
    const off = start + i * FSK.bitSamples
    if (off + FSK.bitSamples > samples.length) return null
    const margin = Math.max(1, Math.floor(FSK.bitSamples * 0.2))
    const block = samples.subarray(off + margin, off + FSK.bitSamples - margin)
    const { bit, score } = bitFromBlock(block)
    bits.push(bit)
    scoreSum += score
  }
  return { bits, score: scoreSum / count }
}

function matchSync(samples: Float32Array, start: number): number {
  const want = syncBits()
  const got = readBits(samples, start, want.length)
  if (!got) return -1
  let same = 0
  for (let i = 0; i < want.length; i++) if (got.bits[i] === want[i]) same++
  return same / want.length
}

function findSync(samples: Float32Array): { offset: number; score: number } {
  const syncLen = syncBits().length * FSK.bitSamples
  const dataLen = FSK.frameBytes * 8 * FSK.bitSamples
  if (samples.length < syncLen + dataLen) return { offset: -1, score: 0 }

  let onset = 0
  const thr = Math.max(0.012, rms(samples) * 0.35)
  for (let i = 0; i + 64 < samples.length; i += 16) {
    if (rms(samples, i, 64) >= thr) {
      onset = Math.max(0, i - 32)
      break
    }
  }

  let best = -1
  let bestScore = 0
  const hi = Math.min(samples.length - syncLen, onset + Math.floor(FSK.sampleRate * 0.25))
  const step = 1
  for (let i = onset; i <= hi; i += step) {
    const sc = matchSync(samples, i)
    if (sc > bestScore) {
      bestScore = sc
      best = i
    }
  }

  if (bestScore < 0.7) return { offset: -1, score: bestScore }
  return { offset: best, score: bestScore }
}

function tryDecodeAt(samples: Float32Array, syncStart: number): DecodeResult | null {
  const headerBits = syncBits().length
  const dataStart = syncStart + headerBits * FSK.bitSamples
  const all = readBits(samples, dataStart, FSK.frameBytes * 8)
  if (!all) return null
  const frame = bitsToBytes(all.bits)
  const cmd = decodeRcBinary(frame)
  if (!cmd) return null
  return {
    text: encodeRc(cmd),
    offset: syncStart,
    syncScore: all.score,
    cmd,
  }
}

export function decodeMessage(
  samplesIn: Float32Array,
): { result: DecodeResult | null; status: DecodeStatus } {
  const energy = rms(samplesIn)
  if (energy < 0.008) {
    return {
      result: null,
      status: {
        energy,
        syncScore: 0,
        syncOffset: -1,
        stage: 'idle',
        lastDetail: 'waiting for FSK…',
      },
    }
  }

  const samples = agc(samplesIn)
  const { offset, score } = findSync(samples)
  if (offset < 0) {
    return {
      result: null,
      status: {
        energy,
        syncScore: score,
        syncOffset: -1,
        stage: 'energy',
        lastDetail: `Energy present, sync weak (${score.toFixed(2)})`,
      },
    }
  }

  for (const d of [0, -1, 1, -2, 2, -3, 3]) {
    const off = offset + d
    if (off < 0) continue
    const hit = tryDecodeAt(samples, off)
    if (hit) {
      return {
        result: { ...hit, syncScore: score },
        status: {
          energy,
          syncScore: score,
          syncOffset: off,
          stage: 'ok',
          lastDetail: `FSK OK ${hit.text} (${(samplesIn.length / FSK.sampleRate * 1000) | 0}ms buf)`,
        },
      }
    }
  }

  return {
    result: null,
    status: {
      energy,
      syncScore: score,
      syncOffset: offset,
      stage: 'crc_fail',
      lastDetail: `Sync ok (${score.toFixed(2)}), CRC failed`,
    },
  }
}

export class StreamDecoder {
  private buffer = new Float32Array(0)
  private lastText = ''
  private lastAt = 0
  private lastOkAt = 0
  private lastAttemptAt = 0
  private status: DecodeStatus = {
    energy: 0,
    syncScore: 0,
    syncOffset: -1,
    stage: 'idle',
    lastDetail: 'waiting for audio (FSK)',
  }
  readonly maxBufferSamples = FSK.sampleRate * 2

  push(chunk: Float32Array): DecodeResult | null {
    const merged = new Float32Array(this.buffer.length + chunk.length)
    merged.set(this.buffer)
    merged.set(chunk, this.buffer.length)
    this.buffer =
      merged.length > this.maxBufferSamples
        ? merged.subarray(merged.length - this.maxBufferSamples)
        : merged

    const chunkE = rms(chunk)
    const now = performance.now()
    if (chunkE < 0.01 || now - this.lastAttemptAt < 30) {
      if (chunkE < 0.008) {
        this.status = {
          ...this.status,
          energy: chunkE,
          stage: now - this.lastOkAt < 1000 ? 'ok' : 'idle',
          lastDetail:
            now - this.lastOkAt < 1000
              ? `OK ${((now - this.lastOkAt) | 0)}ms ago`
              : 'waiting for FSK…',
        }
      }
      return null
    }
    this.lastAttemptAt = now

    const windowSamples = Math.min(this.buffer.length, Math.floor(FSK.sampleRate * 0.35))
    const slice = this.buffer.subarray(this.buffer.length - windowSamples)
    const { result, status } = decodeMessage(slice)
    this.status = status
    if (!result) return null
    if (result.text === this.lastText && now - this.lastAt < 40) return null
    this.lastText = result.text
    this.lastAt = now
    this.lastOkAt = now
    this.buffer = this.buffer.subarray(Math.min(this.buffer.length, result.offset + 200))
    return result
  }

  getStatus(): DecodeStatus {
    return this.status
  }

  reset(): void {
    this.buffer = new Float32Array(0)
    this.lastText = ''
    this.status = {
      energy: 0,
      syncScore: 0,
      syncOffset: -1,
      stage: 'idle',
      lastDetail: 'waiting for audio (FSK)',
    }
  }
}
