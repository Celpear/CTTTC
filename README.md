# CTTTC — Control To Tone To Control

![CTTTC preview](assets/preview.png)

**CTTTC** stands for **Control To Tone To Control**: operator commands become audio tones, then tones become control again on the vehicle side.

Browser demo for sending **RC / UGV control frames as audio** — designed so the same tones could ride a **telephone line**, an acoustic air gap (speaker → mic), or a radio audio channel.

The long-term idea: a handset or softphone on the operator side, a modem on the vehicle side, and a narrowband phone circuit in between. This repo is the software modem + control UI to explore that path.

| Route | Role |
|-------|------|
| `/` | Hub |
| `/tx` | **Transmitter** — stick / horn → FSK audio |
| `/rx` | **Receiver** — decode audio → virtual RC / UGV model |

## Why telephone audio?

Classic PSTN / narrowband VoIP carries roughly **300–3400 Hz** at **8 kHz**. CTTTC uses **binary FSK** at **1200 / 2200 Hz** (Bell-like), band-limited and peak-normalized for that channel. Frames are short CRC-protected RC packets (~hundreds of ms), not a full data modem stack.

```
Operator UI ──► FSK tones ──► phone / air / radio ──► mic / line ──► decoder ──► actuators
   (/tx)                         (this gap)              (/rx)
```

Today the “vehicle” is a browser visualization. The protocol and tones are meant to be reusable on real hardware later.

## Quick start

```bash
npm install
npm run dev
```

Starts Vite (LAN-reachable) and a WebSocket audio relay on `ws://0.0.0.0:8787`.

- Hub: http://localhost:5173/
- TX: http://localhost:5173/tx
- RX: http://localhost:5173/rx

## Channels

### Speaker → microphone (air / analog line / radio audio)

1. Open `/rx`, select **Microphone**, click **Start receive**
2. Open `/tx` (another tab or device), select **Speaker**, click **Start stream**
3. Point TX speaker at RX mic (or feed the same audio into a phone/radio path)

Microphone capture needs a **secure context** (`https://` or `http://localhost` / `http://127.0.0.1`). Plain `http://192.168…` is usually blocked by the browser.

### WebSocket (wired phone-line simulation)

Same FSK bursts, sent as **8 kHz G.711 μ-law** through the local relay — useful when you cannot use two devices or a mic.

1. Both sides: **WebSocket**
2. `/rx` → Start receive  
3. `/tx` → Start stream, move the stick  

## Controls (TX)

| Input | Mapping |
|-------|---------|
| XY stick / WASD / arrows | X = steer, Y = throttle (−1 … +1) |
| Space / HORN | Horn latch (at least one packet) |
| Esc | Stop stream |

## Protocol (sketch)

- Fixed **6-byte** RC frame: throttle, steer, flags, sequence, CRC16  
- Human-readable debug string alongside the binary encode  
- Modem: preamble + sync + payload as FSK @ 8 kHz  

See `src/protocol/rc.ts` and `src/modem/acoustic.ts`.

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Web UI + WS relay |
| `npm run build` | Production build |
| `npm run test:modem` | Encode/decode roundtrip smoke test |

## Project layout

```
src/
  audio/       playback, mic capture, telephone band / μ-law, WS client
  modem/       FSK encode / decode
  protocol/    RC frame encode / decode
  pages/       hub, TX, RX
  components/  stick, model, meters
server/
  ws-relay.mjs local μ-law burst relay
```

## Status / scope

- Proof of concept for **telephone-band RC over audio**
- Not a certified telecom product; real PSTN/VoIP deployment needs hardware interfaces, legal/line coupling, and safety limits
- Latency and robustness depend on the channel (air gap is harder than a clean line)

## License

[MIT](./LICENSE)

---

Powered by [www.tealmesh.app](https://www.tealmesh.app) — stay connected.
