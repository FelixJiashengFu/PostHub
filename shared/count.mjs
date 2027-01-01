const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' })

// Estimate common X weights locally. The API makes the final decision on URL
// recognition, account-specific limits and unusual Unicode sequences.
function xWeight(text) {
  const normalized = text.normalize('NFC').replace(/https?:\/\/[^\s<>"'，。！？、]+/gu, 'a'.repeat(23))
  let count = 0
  for (const { segment } of segmenter.segment(normalized)) {
    count += /^[\u0000-\u10ff\u2000-\u200d\u2010-\u201f\u2032-\u2037]$/u.test(segment) ? 1 : 2
  }
  return count
}

function threadsLength(text) {
  let count = 0
  for (const { segment } of segmenter.segment(text)) {
    count += /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(segment)
      ? encoder.encode(segment).length
      : 1
  }
  return count
}

const encoder = new TextEncoder()
/** @param {string} channel @param {string} text */
export function textLength(channel, text) {
  if (channel === 'x') return xWeight(text)
  if (channel === 'threads') return threadsLength(text)
  if (channel === 'local') return text.length
  if (channel === 'bluesky') return [...segmenter.segment(text)].length
  return [...text].length
}
