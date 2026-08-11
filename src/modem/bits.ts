export function bytesToBits(bytes: Uint8Array): number[] {
  const bits: number[] = []
  for (const byte of bytes) {
    for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1)
  }
  return bits
}

export function bitsToBytes(bits: number[]): Uint8Array {
  const len = Math.floor(bits.length / 8)
  const out = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    let v = 0
    for (let b = 0; b < 8; b++) v = (v << 1) | (bits[i * 8 + b]! & 1)
    out[i] = v
  }
  return out
}

export function packFrame(payload: Uint8Array, crc: number): Uint8Array {
  const frame = new Uint8Array(2 + payload.length + 2)
  frame[0] = (payload.length >> 8) & 0xff
  frame[1] = payload.length & 0xff
  frame.set(payload, 2)
  frame[2 + payload.length] = (crc >> 8) & 0xff
  frame[3 + payload.length] = crc & 0xff
  return frame
}

/** Acoustic FEC: each bit repeated N times. */
export const BIT_REPEAT = 3

export function repeatBits(bits: number[], n = BIT_REPEAT): number[] {
  const out: number[] = []
  for (const b of bits) {
    for (let i = 0; i < n; i++) out.push(b)
  }
  return out
}

export function majorityBits(coded: number[], n = BIT_REPEAT): number[] {
  const out: number[] = []
  for (let i = 0; i + n <= coded.length; i += n) {
    let sum = 0
    for (let j = 0; j < n; j++) sum += coded[i + j]!
    out.push(sum * 2 >= n ? 1 : 0)
  }
  return out
}
