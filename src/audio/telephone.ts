/**
 * Narrowband channel audio: ~300–3400 Hz @ 8 kHz
 * (PSTN / VoIP / Speaker→Mic / Funk-Audio).
 */

export const PHONE = {
  sampleRate: 8_000,
  highpassHz: 300,
  lowpassHz: 3400,
} as const

/** Linear resample (adequate for modem tones). */
export function resampleLinear(
  input: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (fromRate === toRate) return input
  const ratio = fromRate / toRate
  const outLen = Math.max(1, Math.floor(input.length / ratio))
  const out = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const src = i * ratio
    const i0 = Math.floor(src)
    const i1 = Math.min(i0 + 1, input.length - 1)
    const t = src - i0
    out[i] = input[i0]! * (1 - t) + input[i1]! * t
  }
  return out
}

function highpass(input: Float32Array, hz: number, sr: number): Float32Array {
  const rc = 1 / (2 * Math.PI * hz)
  const dt = 1 / sr
  const a = rc / (rc + dt)
  const out = new Float32Array(input.length)
  let prevX = 0
  let prevY = 0
  for (let i = 0; i < input.length; i++) {
    const x = input[i]!
    const y = a * (prevY + x - prevX)
    out[i] = y
    prevX = x
    prevY = y
  }
  return out
}

function lowpass(input: Float32Array, hz: number, sr: number): Float32Array {
  const rc = 1 / (2 * Math.PI * hz)
  const dt = 1 / sr
  const a = dt / (rc + dt)
  const out = new Float32Array(input.length)
  let prev = 0
  for (let i = 0; i < input.length; i++) {
    prev = prev + a * (input[i]! - prev)
    out[i] = prev
  }
  return out
}

function softClip(input: Float32Array): Float32Array {
  const out = new Float32Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const x = input[i]! * 1.15
    out[i] = Math.tanh(x)
  }
  return out
}

function peakNormalize(input: Float32Array, target = 0.92): Float32Array {
  let peak = 1e-6
  for (let i = 0; i < input.length; i++) peak = Math.max(peak, Math.abs(input[i]!))
  const g = target / peak
  const out = new Float32Array(input.length)
  for (let i = 0; i < input.length; i++) out[i] = input[i]! * g
  return out
}

// G.711 μ-law
const MULAW_BIAS = 0x84
const MULAW_CLIP = 32635

export function linearToMulaw(sample: number): number {
  let pcm = Math.max(-1, Math.min(1, sample))
  let sig = (pcm * 32767) | 0
  const sign = sig < 0 ? 0x80 : 0
  if (sig < 0) sig = -sig
  if (sig > MULAW_CLIP) sig = MULAW_CLIP
  sig += MULAW_BIAS
  let exp = 7
  for (let mask = 0x4000; (sig & mask) === 0 && exp > 0; mask >>= 1) exp--
  const mantissa = (sig >> (exp === 0 ? 4 : exp + 3)) & 0x0f
  return ~(sign | (exp << 4) | mantissa) & 0xff
}

export function mulawToLinear(mu: number): number {
  mu = ~mu & 0xff
  const sign = mu & 0x80
  const exp = (mu >> 4) & 0x07
  const mantissa = mu & 0x0f
  let sample = ((mantissa << 3) + MULAW_BIAS) << (exp === 0 ? 0 : exp)
  if (exp !== 0) sample += MULAW_BIAS
  sample -= MULAW_BIAS
  if (sign) sample = -sample
  return sample / 32768
}

/**
 * Line-level PCM for speaker / radio / phone audio:
 * telephone passband @ 8 kHz, peak-normalized for acoustic coupling.
 */
export function toTelephonePcm(input: Float32Array, inputRate: number): Float32Array {
  let x =
    inputRate === PHONE.sampleRate
      ? input.slice()
      : resampleLinear(input, inputRate, PHONE.sampleRate)
  x = highpass(x, PHONE.highpassHz, PHONE.sampleRate)
  x = lowpass(x, PHONE.lowpassHz, PHONE.sampleRate)
  return peakNormalize(x, 0.95)
}

/** Same line audio, then soft-clip + G.711 μ-law (digital phone / WS). */
export function toTelephoneMulaw(input: Float32Array, inputRate: number): Uint8Array {
  let x = toTelephonePcm(input, inputRate)
  x = softClip(x)
  const out = new Uint8Array(x.length)
  for (let i = 0; i < x.length; i++) out[i] = linearToMulaw(x[i]!)
  return out
}

/** μ-law @ 8 kHz → Float32 (no second band-pass). */
export function fromTelephoneMulaw(mu: Uint8Array, targetRate: number): Float32Array {
  const linear = new Float32Array(mu.length)
  for (let i = 0; i < mu.length; i++) linear[i] = mulawToLinear(mu[i]!)
  if (targetRate === PHONE.sampleRate) return linear
  return resampleLinear(linear, PHONE.sampleRate, targetRate)
}
