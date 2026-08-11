/** In-place radix-2 Cooley–Tukey FFT. Length must be power of 2. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  if (n !== im.length || (n & (n - 1)) !== 0) {
    throw new Error('FFT length must be equal power-of-two arrays')
  }

  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j]!, re[i]!]
      ;[im[i], im[j]] = [im[j]!, im[i]!]
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wRe = Math.cos(ang)
    const wIm = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let curRe = 1
      let curIm = 0
      for (let j = 0; j < len / 2; j++) {
        const u = i + j
        const v = i + j + len / 2
        const tRe = curRe * re[v]! - curIm * im[v]!
        const tIm = curRe * im[v]! + curIm * re[v]!
        re[v] = re[u]! - tRe
        im[v] = im[u]! - tIm
        re[u]! += tRe
        im[u]! += tIm
        const nRe = curRe * wRe - curIm * wIm
        curIm = curRe * wIm + curIm * wRe
        curRe = nRe
      }
    }
  }
}

export function ifft(re: Float64Array, im: Float64Array): void {
  for (let i = 0; i < im.length; i++) im[i]! = -im[i]!
  fft(re, im)
  const inv = 1 / re.length
  for (let i = 0; i < re.length; i++) {
    re[i]! *= inv
    im[i]! = -im[i]! * inv
  }
}
