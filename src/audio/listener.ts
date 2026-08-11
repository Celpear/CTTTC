import { StreamDecoder, FSK, type DecodeResult, type DecodeStatus } from '../modem/acoustic'
import { resample } from './resample'
import { getAudioContext } from './player'

export type SpectrumFrame = {
  bins: Float32Array
  sampleRate: number
}

export type LevelFrame = {
  /** Instant RMS 0..1 */
  level: number
  /** Peak hold 0..1 */
  peak: number
}

export class AudioListener {
  private stream: MediaStream | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private processor: ScriptProcessorNode | null = null
  private analyser: AnalyserNode | null = null
  private mute: GainNode | null = null
  private decoder = new StreamDecoder()
  private running = false
  private onMessage: ((msg: DecodeResult) => void) | null = null
  private onSpectrum: ((frame: SpectrumFrame) => void) | null = null
  private onLevel: ((frame: LevelFrame) => void) | null = null
  private onDecodeStatus: ((status: DecodeStatus) => void) | null = null
  private raf = 0
  private peak = 0
  private timeDomain = new Uint8Array(0)

  async start(handlers: {
    onMessage: (msg: DecodeResult) => void
    onSpectrum?: (frame: SpectrumFrame) => void
    onLevel?: (frame: LevelFrame) => void
    onDecodeStatus?: (status: DecodeStatus) => void
  }): Promise<void> {
    if (this.running) return
    this.onMessage = handlers.onMessage
    this.onSpectrum = handlers.onSpectrum ?? null
    this.onLevel = handlers.onLevel ?? null
    this.onDecodeStatus = handlers.onDecodeStatus ?? null

    if (!navigator.mediaDevices?.getUserMedia) {
      const why = window.isSecureContext
        ? 'No microphone API in this browser.'
        : 'Microphone needs HTTPS or localhost (http://127.0.0.1). Plain LAN http://192.168… is usually blocked.'
      throw new Error(why)
    }

    const ctx = getAudioContext()
    if (ctx.state === 'suspended') await ctx.resume()

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    })

    this.source = ctx.createMediaStreamSource(this.stream)
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.6
    this.timeDomain = new Uint8Array(this.analyser.fftSize)

    this.processor = ctx.createScriptProcessor(4096, 1, 1)
    this.mute = ctx.createGain()
    this.mute.gain.value = 0

    this.processor.onaudioprocess = (ev) => {
      if (!this.running) return
      const input = ev.inputBuffer.getChannelData(0)
      const mono = new Float32Array(input)
      const atModemRate = resample(mono, ctx.sampleRate, FSK.sampleRate)
      const decoded = this.decoder.push(atModemRate)
      this.onDecodeStatus?.(this.decoder.getStatus())
      if (decoded && this.onMessage) this.onMessage(decoded)
    }

    this.source.connect(this.analyser)
    this.source.connect(this.processor)
    this.processor.connect(this.mute)
    this.mute.connect(ctx.destination)

    this.running = true
    this.peak = 0
    this.tickMeters()
  }

  private tickMeters(): void {
    if (!this.running || !this.analyser) return

    const bins = new Float32Array(this.analyser.frequencyBinCount)
    this.analyser.getFloatFrequencyData(bins)
    this.onSpectrum?.({ bins, sampleRate: getAudioContext().sampleRate })

    this.analyser.getByteTimeDomainData(this.timeDomain)
    let sum = 0
    let peakSample = 0
    for (let i = 0; i < this.timeDomain.length; i++) {
      const v = (this.timeDomain[i]! - 128) / 128
      sum += v * v
      peakSample = Math.max(peakSample, Math.abs(v))
    }
    const rms = Math.sqrt(sum / this.timeDomain.length)
    // Boost quiet levels into a readable 0..1 meter
    const level = Math.min(1, rms * 4.5)
    this.peak = Math.max(peakSample * 3.2, this.peak * 0.96)
    if (this.peak > 1) this.peak = 1
    this.onLevel?.({ level, peak: this.peak })

    this.raf = requestAnimationFrame(() => this.tickMeters())
  }

  /** Inject PCM at modem sample rate (loopback / file). */
  pushPcm(samples: Float32Array): void {
    const decoded = this.decoder.push(samples)
    if (decoded && this.onMessage) this.onMessage(decoded)
  }

  stop(): void {
    this.running = false
    cancelAnimationFrame(this.raf)
    this.processor?.disconnect()
    this.source?.disconnect()
    this.analyser?.disconnect()
    this.mute?.disconnect()
    this.stream?.getTracks().forEach((t) => t.stop())
    this.processor = null
    this.source = null
    this.analyser = null
    this.mute = null
    this.stream = null
    this.peak = 0
    this.decoder.reset()
  }

  get isRunning(): boolean {
    return this.running
  }
}
