import { encodeMessage, decodeMessage } from '../src/modem/acoustic.ts'
import { toTelephoneMulaw, fromTelephoneMulaw } from '../src/audio/telephone.ts'
import { FSK } from '../src/modem/acoustic.ts'
import { encodeRc } from '../src/protocol/rc.ts'

const text = encodeRc({ throttle: 0.5, steer: -0.25, action: 'none', seq: 3 })
const { samples, sampleRate } = encodeMessage(text)
const mu = toTelephoneMulaw(samples, sampleRate)
const back = fromTelephoneMulaw(mu, FSK.sampleRate)
const { result, status } = decodeMessage(back)
console.log('phone path bytes', mu.length, '@ 8kHz μ-law')
console.log(result, status)
if (!result || result.text !== text) {
  console.error('PHONE ROUNDTRIP FAILED')
  process.exit(1)
}
console.log('OK')
