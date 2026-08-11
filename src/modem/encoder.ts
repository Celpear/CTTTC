import { MODEM, SAMPLES_PER_OFDM, bitsPerDataSymbol } from './config'
import { crc16 } from './crc'
import { bytesToBits, packFrame, repeatBits } from './bits'
import { ifft } from './fft'

/** Unit-magnitude QPSK points (Gray order for absolute reference). */
const QPSK: Array<[number, number]> = [
  [Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
]

/** Phase rotation for Gray-coded DQPSK: 00,01,11,10 → 0°,90°,180°,270°. */
function dqpskRotate(prevI: number, prevQ: number, b0: number, b1: number): [number, number] {
  const dibit = (b0 << 1) | b1
  const gray = [0, 1, 3, 2][dibit]!
  const dphi = gray * (Math.PI / 2)
  const c = Math.cos(dphi)
  const s = Math.sin(dphi)
  return [prevI * c - prevQ * s, prevI * s + prevQ * c]
}

function binIndex(k: number): number {
  const hz = MODEM.carrierHz + k * MODEM.spacingHz
  return Math.round((hz * MODEM.symbolSamples) / MODEM.sampleRate)
}

function modulateOfdmSymbol(carriers: Array<[number, number]>): Float32Array {
  const re = new Float64Array(MODEM.symbolSamples)
  const im = new Float64Array(MODEM.symbolSamples)

  for (let k = 0; k < MODEM.subcarriers; k++) {
    const [i, q] = carriers[k]!
    const idx = binIndex(k)
    if (idx > 0 && idx < MODEM.symbolSamples / 2) {
      re[idx] = i
      im[idx] = q
      re[MODEM.symbolSamples - idx] = i
      im[MODEM.symbolSamples - idx] = -q
    }
  }

  ifft(re, im)

  const out = new Float32Array(SAMPLES_PER_OFDM)
  for (let i = 0; i < MODEM.guardSamples; i++) {
    out[i] = re[MODEM.symbolSamples - MODEM.guardSamples + i]!
  }
  for (let i = 0; i < MODEM.symbolSamples; i++) {
    out[MODEM.guardSamples + i] = re[i]!
  }

  const fade = Math.min(48, MODEM.guardSamples)
  for (let i = 0; i < fade; i++) {
    const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade)
    out[i]! *= w
    out[out.length - 1 - i]! *= w
  }

  return out
}

function preambleCarriers(): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = []
  for (let s = 0; s < MODEM.preambleSymbols; s++) {
    const row: Array<[number, number]> = []
    for (let k = 0; k < MODEM.subcarriers; k++) {
      row.push(QPSK[(s + k * 2) & 3]!)
    }
    out.push(row)
  }
  return out
}

function encodeDataSymbols(
  bits: number[],
  prev: Array<[number, number]>,
): Array<Array<[number, number]>> {
  const per = bitsPerDataSymbol()
  const padded = bits.slice()
  while (padded.length % per !== 0) padded.push(0)

  const symbols: Array<Array<[number, number]>> = []
  const state = prev.map(([i, q]) => [i, q] as [number, number])

  for (let off = 0; off < padded.length; off += per) {
    const ofdm: Array<[number, number]> = []
    for (let k = 0; k < MODEM.subcarriers; k++) {
      const b0 = padded[off + k * 2]!
      const b1 = padded[off + k * 2 + 1]!
      const next = dqpskRotate(state[k]![0], state[k]![1], b0, b1)
      state[k] = next
      ofdm.push(next)
    }
    symbols.push(ofdm)
  }
  return symbols
}

function normalize(samples: Float32Array): Float32Array {
  let peak = 1e-9
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!))
  const gain = 0.92 / peak
  const out = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) out[i] = samples[i]! * gain
  return out
}

/** Short mid-tone beacon so the RX energy gate wakes up before OFDM. */
function beacon(sampleRate: number, seconds = 0.05): Float32Array {
  const n = Math.floor(sampleRate * seconds)
  const out = new Float32Array(n)
  const f = MODEM.carrierHz + MODEM.spacingHz * 2
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 80, (n - i) / 80)
    out[i] = Math.sin((2 * Math.PI * f * i) / sampleRate) * 0.55 * env
  }
  return out
}

/**
 * Encode a short UTF-8 text message into mono PCM (COFDMTV-inspired OFDM / DQPSK).
 */
export function encodeMessage(
  text: string,
  sampleRate = MODEM.sampleRate,
): { samples: Float32Array; sampleRate: number; bytes: number } {
  const payload = new TextEncoder().encode(text)
  if (payload.length === 0) throw new Error('Leere Nachricht')
  if (payload.length > MODEM.maxPayloadBytes) {
    throw new Error(`Nachricht zu lang (max ${MODEM.maxPayloadBytes} Bytes)`)
  }

  const frame = packFrame(payload, crc16(payload))
  // 3× bit repeat — majority vote on RX helps speaker→mic
  const bits = repeatBits(bytesToBits(frame))

  const preamble = preambleCarriers()
  const ref = preamble[preamble.length - 1]!.map(([i, q]) => [i, q] as [number, number])
  const data = encodeDataSymbols(bits, ref)

  const chunks: Float32Array[] = [
    new Float32Array(Math.floor(MODEM.sampleRate * 0.04)),
    beacon(MODEM.sampleRate),
    new Float32Array(Math.floor(MODEM.sampleRate * 0.02)),
  ]
  for (const sym of preamble) chunks.push(modulateOfdmSymbol(sym))
  for (const sym of data) chunks.push(modulateOfdmSymbol(sym))
  // Extra gap so continuous livestream packets don't smear into each other
  chunks.push(new Float32Array(Math.floor(MODEM.sampleRate * 0.08)))

  let total = 0
  for (const c of chunks) total += c.length
  const samples = new Float32Array(total)
  let o = 0
  for (const c of chunks) {
    samples.set(c, o)
    o += c.length
  }

  // If AudioContext sample rate differs, caller should resample; we generate at MODEM.sampleRate.
  void sampleRate
  return { samples: normalize(samples), sampleRate: MODEM.sampleRate, bytes: payload.length }
}

export { preambleCarriers, modulateOfdmSymbol, QPSK, dqpskRotate, binIndex }
