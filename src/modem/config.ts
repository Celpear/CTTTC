/** Acoustic-friendly COFDMTV-inspired OFDM for short UTF-8 datagrams. */
export const MODEM = {
  sampleRate: 48_000,
  /** Mid band that laptop/phone speakers+mics usually pass */
  carrierHz: 937.5,
  /** Fewer carriers = more energy per tone, better over air */
  subcarriers: 8,
  /** Exact FFT bin spacing multiple (48000/1024 = 46.875) */
  spacingHz: 93.75,
  symbolSamples: 1024,
  /** Longer cyclic prefix for room echo / multipath */
  guardSamples: 256,
  preambleSymbols: 6,
  maxPayloadBytes: 170,
  bitsPerSymbol: 2,
} as const

export const SAMPLES_PER_OFDM = MODEM.symbolSamples + MODEM.guardSamples

export function bitsPerDataSymbol(): number {
  return MODEM.subcarriers * MODEM.bitsPerSymbol
}
