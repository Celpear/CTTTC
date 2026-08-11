/** Compact RC commands for low-latency audio / WS. */

export type RcCommand = {
  throttle: number // -1..1
  steer: number // -1..1
  action?: 'horn' | 'turbo' | 'none'
  seq: number
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

export function encodeRc(cmd: RcCommand): string {
  const t = clamp(cmd.throttle, -1, 1)
  const s = clamp(cmd.steer, -1, 1)
  const a = cmd.action && cmd.action !== 'none' ? cmd.action[0]! : '-'
  return `RC${t.toFixed(2)},${s.toFixed(2)},${a},${cmd.seq % 1000}`
}

export function decodeRc(text: string): RcCommand | null {
  const m = /^RC(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),([a-zA-Z\-]),(\d+)$/.exec(text.trim())
  if (!m) return null
  const actionChar = m[3]!
  const action =
    actionChar === 'h' ? 'horn' : actionChar === 't' ? 'turbo' : 'none'
  return {
    throttle: clamp(Number(m[1]), -1, 1),
    steer: clamp(Number(m[2]), -1, 1),
    action,
    seq: Number(m[4]),
  }
}

function toI8(norm: number): number {
  const x = Math.round(clamp(norm, -1, 1) * 100)
  return x & 0xff
}

function fromI8(b: number): number {
  const x = b > 127 ? b - 256 : b
  return clamp(x / 100, -1, 1)
}

/** Fixed 6-byte wire frame: thr, ste, flags, seq, crc16 — for fast FSK. */
export function encodeRcBinary(cmd: RcCommand): Uint8Array {
  const flags =
    cmd.action === 'horn' ? 1 : cmd.action === 'turbo' ? 2 : 0
  const body = new Uint8Array([
    toI8(cmd.throttle),
    toI8(cmd.steer),
    flags & 0xff,
    cmd.seq & 0xff,
  ])
  // inline crc16/ccitt over body
  let crc = 0xffff
  for (let i = 0; i < body.length; i++) {
    crc ^= body[i]! << 8
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return new Uint8Array([body[0]!, body[1]!, body[2]!, body[3]!, (crc >> 8) & 0xff, crc & 0xff])
}

export function decodeRcBinary(frame: Uint8Array): RcCommand | null {
  if (frame.length !== 6) return null
  const body = frame.subarray(0, 4)
  let crc = 0xffff
  for (let i = 0; i < body.length; i++) {
    crc ^= body[i]! << 8
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  const got = (frame[4]! << 8) | frame[5]!
  if (got !== crc) return null
  const flags = frame[2]!
  return {
    throttle: fromI8(frame[0]!),
    steer: fromI8(frame[1]!),
    action: flags === 1 ? 'horn' : flags === 2 ? 'turbo' : 'none',
    seq: frame[3]!,
  }
}

export const IDLE: RcCommand = { throttle: 0, steer: 0, action: 'none', seq: 0 }
