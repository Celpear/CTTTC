import { MODEM, SAMPLES_PER_OFDM, bitsPerDataSymbol } from './config'
import { crc16 } from './crc'
import { BIT_REPEAT, bitsToBytes, majorityBits } from './bits'
import { fft } from './fft'
import { binIndex, preambleCarriers } from './encoder'

export type DecodeStatus = {
  /** High when a burst-like energy window was seen */
  energy: number
  /** Best preamble correlation (normalized ~0..1 per carrier-symbol) */
  syncScore: number
  syncOffset: number
  /** sync | crc_fail | ok | idle */
  stage: 'idle' | 'energy' | 'sync' | 'crc_fail' | 'ok'
  lastDetail: string
}

function rms(samples: Float32Array, from = 0, len = samples.length): number {
  const end = Math.min(samples.length, from + len)
  let s = 0
  let n = 0
  for (let i = from; i < end; i += 4) {
    const v = samples[i]!
    s += v * v
    n++
  }
  return n ? Math.sqrt(s / n) : 0
}

/** Peak-normalize a copy for more stable FFT magnitudes over air. */
function agc(samples: Float32Array): Float32Array {
  let peak = 1e-6
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!))
  const gain = 0.85 / peak
  const out = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) out[i] = samples[i]! * gain
  return out
}

function demodSymbol(block: Float32Array): Array<[number, number]> {
  const re = new Float64Array(MODEM.symbolSamples)
  const im = new Float64Array(MODEM.symbolSamples)
  const start = MODEM.guardSamples
  for (let i = 0; i < MODEM.symbolSamples; i++) {
    re[i] = block[start + i] ?? 0
  }
  fft(re, im)

  const carriers: Array<[number, number]> = []
  for (let k = 0; k < MODEM.subcarriers; k++) {
    const idx = binIndex(k)
    carriers.push([re[idx]!, im[idx]!])
  }
  return carriers
}

function dqpskBits(prevI: number, prevQ: number, curI: number, curQ: number): [number, number] {
  const di = curI * prevI + curQ * prevQ
  const dq = curQ * prevI - curI * prevQ
  const ang = Math.atan2(dq, di)
  let quad = Math.round(ang / (Math.PI / 2))
  if (quad < 0) quad += 4
  quad &= 3
  const grayToBits: Array<[number, number]> = [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 0],
  ]
  return grayToBits[quad]!
}

function preambleScore(samples: Float32Array, offset: number): number {
  const expected = preambleCarriers()
  let score = 0
  let terms = 0
  for (let s = 0; s < MODEM.preambleSymbols; s++) {
    const start = offset + s * SAMPLES_PER_OFDM
    if (start + SAMPLES_PER_OFDM > samples.length) return -Infinity
    const got = demodSymbol(samples.subarray(start, start + SAMPLES_PER_OFDM))
    const want = expected[s]!
    for (let k = 0; k < MODEM.subcarriers; k++) {
      const [gi, gq] = got[k]!
      const [wi, wq] = want[k]!
      const magG = Math.hypot(gi, gq) + 1e-9
      const magW = Math.hypot(wi, wq) + 1e-9
      score += (gi * wi + gq * wq) / (magG * magW)
      terms++
    }
  }
  return terms ? score / terms : -Infinity
}

function findPreamble(
  samples: Float32Array,
): { offset: number; score: number } {
  const win = SAMPLES_PER_OFDM * MODEM.preambleSymbols
  if (samples.length < win + SAMPLES_PER_OFDM * 2) {
    return { offset: -1, score: 0 }
  }

  // Prefer the onset of the first loud region (preamble), not later data peaks.
  let onset = 0
  const eStep = 128
  const eThresh = Math.max(0.02, rms(samples) * 0.55)
  for (let i = 0; i + 512 < samples.length; i += eStep) {
    if (rms(samples, i, 512) >= eThresh) {
      onset = Math.max(0, i - eStep)
      break
    }
  }

  let bestScore = -Infinity
  let bestOff = -1
  const coarseStep = 16
  // Search from onset across a window that covers beacon + preamble + margin
  const lo = onset
  const hi = Math.min(samples.length - win, onset + Math.floor(MODEM.sampleRate * 0.55))
  for (let i = lo; i <= hi; i += coarseStep) {
    const sc = preambleScore(samples, i)
    if (sc > bestScore) {
      bestScore = sc
      bestOff = i
    }
  }

  if (bestOff < 0) return { offset: -1, score: 0 }

  let refined = bestOff
  for (let d = -coarseStep; d <= coarseStep; d++) {
    const i = bestOff + d
    if (i < 0 || i + win > samples.length) continue
    const sc = preambleScore(samples, i)
    if (sc > bestScore) {
      bestScore = sc
      refined = i
    }
  }

  // Normalized correlation: ~1.0 wired, ~0.4+ over air if usable
  if (bestScore < 0.4) return { offset: -1, score: bestScore }
  return { offset: refined, score: bestScore }
}

function tryDecodeAt(samples: Float32Array, preambleStart: number): string | null {
  const dataStart = preambleStart + MODEM.preambleSymbols * SAMPLES_PER_OFDM
  const expected = preambleCarriers()
  let prev = expected[expected.length - 1]!.map(([i, q]) => [i, q] as [number, number])

  const coded: number[] = []
  const maxPayloadBits = (2 + MODEM.maxPayloadBytes + 2) * 8 * BIT_REPEAT
  const maxSymbols = Math.ceil(maxPayloadBits / bitsPerDataSymbol()) + 2

  for (let s = 0; s < maxSymbols; s++) {
    const start = dataStart + s * SAMPLES_PER_OFDM
    if (start + SAMPLES_PER_OFDM > samples.length) break
    const carriers = demodSymbol(samples.subarray(start, start + SAMPLES_PER_OFDM))
    for (let k = 0; k < MODEM.subcarriers; k++) {
      const [pi, pq] = prev[k]!
      const [ci, cq] = carriers[k]!
      const [b0, b1] = dqpskBits(pi, pq, ci, cq)
      coded.push(b0, b1)
      prev[k] = [ci, cq]
    }

    if (coded.length >= 16 * BIT_REPEAT) {
      const bits = majorityBits(coded)
      const hdr = bitsToBytes(bits.slice(0, 16))
      const len = (hdr[0]! << 8) | hdr[1]!
      if (len > MODEM.maxPayloadBytes) return null
      const needBits = (2 + len + 2) * 8
      if (bits.length >= needBits) {
        const frame = bitsToBytes(bits.slice(0, needBits))
        const payload = frame.subarray(2, 2 + len)
        const gotCrc = (frame[2 + len]! << 8) | frame[3 + len]!
        if (crc16(payload) === gotCrc) {
          try {
            return new TextDecoder('utf-8', { fatal: true }).decode(payload)
          } catch {
            return null
          }
        }
        return null
      }
    }
  }
  return null
}

export type DecodeResult = {
  text: string
  offset: number
  syncScore: number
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
        lastDetail: 'low energy',
      },
    }
  }

  const samples = agc(samplesIn)
  const { offset, score } = findPreamble(samples)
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

  // Try nearby offsets for acoustic timing slip
  for (const d of [0, -1, 1, -2, 2, -3, 3, -4, 4, -6, 6, -8, 8, -12, 12]) {
    const off = offset + d
    if (off < 0) continue
    const text = tryDecodeAt(samples, off)
    if (text != null) {
      return {
        result: { text, offset: off, syncScore: score },
        status: {
          energy,
          syncScore: score,
          syncOffset: off,
          stage: 'ok',
          lastDetail: `OK sync=${score.toFixed(2)}`,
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
      lastDetail: `Sync ok (${score.toFixed(2)}), CRC/bits failed`,
    },
  }
}

/**
 * Continuously scan a rolling buffer; returns newly decoded unique messages.
 */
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
    lastDetail: 'waiting for audio',
  }
  readonly maxBufferSamples = MODEM.sampleRate * 4

  push(chunk: Float32Array): DecodeResult | null {
    const merged = new Float32Array(this.buffer.length + chunk.length)
    merged.set(this.buffer)
    merged.set(chunk, this.buffer.length)

    if (merged.length > this.maxBufferSamples) {
      this.buffer = merged.subarray(merged.length - this.maxBufferSamples)
    } else {
      this.buffer = merged
    }

    const chunkE = rms(chunk)
    const now = performance.now()

    // Throttle heavy decode: only when loud enough
    if (chunkE < 0.015 || now - this.lastAttemptAt < 150) {
      if (chunkE < 0.01 && now - this.lastOkAt < 2500) {
        this.status = {
          ...this.status,
          energy: chunkE,
          stage: 'ok',
          lastDetail: `last OK ${((now - this.lastOkAt) / 1000).toFixed(1)}s ago`,
        }
      } else if (chunkE < 0.01) {
        this.status = {
          ...this.status,
          energy: chunkE,
          stage: 'idle',
          lastDetail: 'waiting for burst…',
        }
      }
      return null
    }
    this.lastAttemptAt = now

    // Longer window — FEC bursts are ~3× longer
    const windowSamples = Math.min(this.buffer.length, Math.floor(MODEM.sampleRate * 2.2))
    const slice = this.buffer.subarray(this.buffer.length - windowSamples)
    const { result, status } = decodeMessage(slice)

    if (status.stage === 'crc_fail' && now - this.lastOkAt < 2000) {
      this.status = {
        ...status,
        stage: 'ok',
        lastDetail: `OK recently · then CRC noise (${status.syncScore.toFixed(2)})`,
      }
    } else {
      this.status = status
    }

    if (!result) return null

    if (result.text === this.lastText && now - this.lastAt < 700) return null
    this.lastText = result.text
    this.lastAt = now
    this.lastOkAt = now
    this.status = {
      energy: chunkE,
      syncScore: result.syncScore,
      syncOffset: result.offset,
      stage: 'ok',
      lastDetail: `OK sync=${result.syncScore.toFixed(2)}`,
    }

    const drop = Math.min(this.buffer.length, Math.floor(MODEM.sampleRate * 0.55))
    this.buffer = this.buffer.subarray(drop)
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
      lastDetail: 'waiting for audio',
    }
  }
}
