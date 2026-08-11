export type WsChannelStatus = {
  connected: boolean
  detail: string
}

function defaultWsUrl(): string {
  const host = typeof location !== 'undefined' ? location.hostname : '127.0.0.1'
  const proto = typeof location !== 'undefined' && location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${host}:8787`
}

export class AudioWsChannel {
  private ws: WebSocket | null = null
  private url: string
  private role: 'tx' | 'rx'
  private onAudio: ((muLaw: Uint8Array) => void) | null = null
  private onStatus: ((s: WsChannelStatus) => void) | null = null
  private closed = false

  constructor(role: 'tx' | 'rx', url = defaultWsUrl()) {
    this.role = role
    this.url = url
  }

  connect(handlers: {
    onAudio?: (muLaw: Uint8Array) => void
    onStatus?: (s: WsChannelStatus) => void
  }): void {
    this.onAudio = handlers.onAudio ?? null
    this.onStatus = handlers.onStatus ?? null
    this.closed = false
    this.open()
  }

  private open(): void {
    if (this.closed) return
    this.emitStatus(false, `Connecting ${this.url}…`)
    const ws = new WebSocket(this.url)
    ws.binaryType = 'arraybuffer'
    this.ws = ws

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'hello', role: this.role }))
      this.emitStatus(true, `WS ok (${this.role}) · FSK 8 kHz`)
    }

    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') return
      const buf = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : new Uint8Array(ev.data)
      if (buf.length < 32) return
      this.onAudio?.(buf)
    }

    ws.onclose = () => {
      this.emitStatus(false, 'WS disconnected — reconnecting…')
      this.ws = null
      if (!this.closed) window.setTimeout(() => this.open(), 500)
    }

    ws.onerror = () => {
      this.emitStatus(false, 'WS error')
    }
  }

  sendMulaw(muLaw: Uint8Array): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false
    const copy = new Uint8Array(muLaw.length)
    copy.set(muLaw)
    this.ws.send(copy)
    return true
  }

  disconnect(): void {
    this.closed = true
    this.ws?.close()
    this.ws = null
    this.emitStatus(false, 'WS off')
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  private emitStatus(connected: boolean, detail: string): void {
    this.onStatus?.({ connected, detail })
  }
}

export { defaultWsUrl }
