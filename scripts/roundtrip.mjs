import { encodeCommand, decodeMessage } from '../src/modem/acoustic.ts'
import { decodeRc } from '../src/protocol/rc.ts'
import { toTelephoneMulaw, fromTelephoneMulaw } from '../src/audio/telephone.ts'
import { FSK } from '../src/modem/acoustic.ts'

const cmd = { throttle: 1, steer: -0.5, action: 'horn', seq: 7 }
const enc = encodeCommand(cmd)
console.log('burst', enc.durationMs.toFixed(1), 'ms,', enc.bytes, 'bytes,', enc.text)

const { result, status } = decodeMessage(enc.samples)
console.log('clean', result?.text, status.stage)
if (!result || result.text !== enc.text) {
  console.error('CLEAN FAIL')
  process.exit(1)
}

const mu = toTelephoneMulaw(enc.samples, enc.sampleRate)
const back = fromTelephoneMulaw(mu, FSK.sampleRate)
const phone = decodeMessage(back)
console.log('phone', phone.result?.text, phone.status.stage, 'mulaw', mu.length)
if (!phone.result || phone.result.text !== enc.text) {
  console.error('PHONE FAIL')
  process.exit(1)
}
console.log('rc', decodeRc(phone.result.text))
console.log('OK')
