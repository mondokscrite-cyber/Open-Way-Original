/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface WavInfo {
  audioFormat: number; // 1 = PCM
  numChannels: number;
  sampleRate: number;
  bitsPerSample: number;
  dataOffset: number;
  dataSize: number;
  durationSec: number;
}

export function isValidWavBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 44) return false;
  return (
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

export function parseWavHeader(bytes: Uint8Array): WavInfo | null {
  if (!isValidWavBytes(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id =
      String.fromCharCode(bytes[offset]) +
      String.fromCharCode(bytes[offset + 1]) +
      String.fromCharCode(bytes[offset + 2]) +
      String.fromCharCode(bytes[offset + 3]);
    const chunkSize = view.getUint32(offset + 4, true);

    if (id === 'fmt ') {
      if (offset + 24 <= bytes.length) {
        audioFormat = view.getUint16(offset + 8, true);
        numChannels = view.getUint16(offset + 10, true);
        sampleRate = view.getUint32(offset + 12, true);
        bitsPerSample = view.getUint16(offset + 22, true);
      }
    } else if (id === 'data') {
      dataOffset = offset + 8;
      dataSize = Math.min(chunkSize, Math.max(0, bytes.length - dataOffset));
      break;
    }

    const padded = chunkSize + (chunkSize % 2);
    offset += 8 + padded;
  }

  if (dataOffset < 0 || sampleRate <= 0 || numChannels <= 0 || bitsPerSample <= 0) {
    return null;
  }

  const bytesPerSec = sampleRate * numChannels * (bitsPerSample / 8);
  const durationSec = bytesPerSec > 0 ? dataSize / bytesPerSec : 0;

  return {
    audioFormat,
    numChannels,
    sampleRate,
    bitsPerSample,
    dataOffset,
    dataSize,
    durationSec,
  };
}

export function wrapPcm16AsWav(
  pcmBytes: Uint8Array,
  sampleRate = 24000,
  numChannels = 1
): Uint8Array {
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  // Ensure even byte length for 16-bit alignment
  const dataSize = pcmBytes.length - (pcmBytes.length % blockAlign);

  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer);

  writeAscii(out, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(out, 8, 'WAVE');
  writeAscii(out, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(out, 36, 'data');
  view.setUint32(40, dataSize, true);

  out.set(pcmBytes.subarray(0, dataSize), 44);
  return out;
}

export function trimWavSilenceBytes(
  wavBytes: Uint8Array,
  threshold = 0.012,
  keepPaddingSec = 0.06
): Uint8Array {
  const info = parseWavHeader(wavBytes);
  if (!info || info.audioFormat !== 1 || info.bitsPerSample !== 16) {
    return wavBytes;
  }

  const blockAlign = info.numChannels * 2;
  const totalFrames = Math.floor(info.dataSize / blockAlign);
  if (totalFrames <= 0) return wavBytes;

  const view = new DataView(
    wavBytes.buffer,
    wavBytes.byteOffset + info.dataOffset,
    totalFrames * blockAlign
  );

  const thresholdInt = Math.floor(threshold * 32767);
  let firstActive = -1;
  let lastActive = -1;

  for (let f = 0; f < totalFrames; f++) {
    let frameMax = 0;
    for (let ch = 0; ch < info.numChannels; ch++) {
      const sample = Math.abs(view.getInt16(f * blockAlign + ch * 2, true));
      if (sample > frameMax) frameMax = sample;
    }
    if (frameMax >= thresholdInt) {
      if (firstActive === -1) firstActive = f;
      lastActive = f;
    }
  }

  if (firstActive === -1 || lastActive === -1) {
    return wavBytes;
  }

  const padFrames = Math.round(keepPaddingSec * info.sampleRate);
  const startFrame = Math.max(0, firstActive - padFrames);
  const endFrame = Math.min(totalFrames - 1, lastActive + padFrames);

  if (startFrame === 0 && endFrame === totalFrames - 1) {
    return wavBytes;
  }

  const sliceStart = info.dataOffset + startFrame * blockAlign;
  const sliceEnd = info.dataOffset + (endFrame + 1) * blockAlign;
  return wrapPcm16AsWav(
    wavBytes.subarray(sliceStart, sliceEnd),
    info.sampleRate,
    info.numChannels
  );
}

export function normalizeWavPeakBytes(
  wavBytes: Uint8Array,
  targetPeak = 0.89
): Uint8Array {
  const info = parseWavHeader(wavBytes);
  if (!info || info.audioFormat !== 1 || info.bitsPerSample !== 16) {
    return wavBytes;
  }

  const blockAlign = info.numChannels * 2;
  const totalSamples = Math.floor(info.dataSize / 2);
  if (totalSamples <= 0) return wavBytes;

  const srcPcm = wavBytes.subarray(info.dataOffset, info.dataOffset + totalSamples * 2);
  const srcView = new DataView(srcPcm.buffer, srcPcm.byteOffset, srcPcm.byteLength);

  let maxAbs = 0;
  for (let i = 0; i < totalSamples; i++) {
    const val = Math.abs(srcView.getInt16(i * 2, true));
    if (val > maxAbs) maxAbs = val;
  }

  // Avoid amplifying pure silence/noise floor
  if (maxAbs < 300) {
    return wavBytes;
  }

  const targetInt = targetPeak * 32767;
  const gain = Math.min(4.0, targetInt / maxAbs);
  if (Math.abs(gain - 1.0) < 0.04) {
    return wavBytes;
  }

  const normalizedPcm = new Uint8Array(totalSamples * 2);
  const dstView = new DataView(normalizedPcm.buffer);
  for (let i = 0; i < totalSamples; i++) {
    const s = srcView.getInt16(i * 2, true);
    const scaled = Math.max(-32768, Math.min(32767, Math.round(s * gain)));
    dstView.setInt16(i * 2, scaled, true);
  }

  return wrapPcm16AsWav(normalizedPcm, info.sampleRate, info.numChannels);
}

/**
 * Inspects returned TTS bytes and mimeType:
 * - If valid RIFF/WAVE bytes, verifies header cleanly.
 * - If raw PCM (e.g. audio/l16 or headerless samples), wraps with a proper 44-byte RIFF/WAVE header.
 * - Never mislabels raw PCM as a WAV container.
 */
export function ensureValidWavBytes(
  rawBytes: Uint8Array,
  mimeType?: string,
  defaultSampleRate = 24000
): { wavBytes: Uint8Array; info: WavInfo; wrappedFromRawPcm: boolean } {
  const mime = (mimeType || '').toLowerCase();
  let sampleRate = defaultSampleRate;
  const rateMatch = mime.match(/rate=(\d+)/);
  if (rateMatch) {
    const parsed = parseInt(rateMatch[1], 10);
    if (parsed >= 8000 && parsed <= 96000) sampleRate = parsed;
  }

  if (isValidWavBytes(rawBytes)) {
    const info = parseWavHeader(rawBytes);
    if (info) {
      return { wavBytes: rawBytes, info, wrappedFromRawPcm: false };
    }
  }

  // Treat headerless PCM (audio/l16, audio/pcm, or non-RIFF) as 16-bit LE mono PCM
  const wavBytes = wrapPcm16AsWav(rawBytes, sampleRate, 1);
  const info = parseWavHeader(wavBytes);
  if (!info) {
    throw new Error('Failed to construct valid WAV container from PCM audio bytes.');
  }
  return { wavBytes, info, wrappedFromRawPcm: true };
}

function writeAscii(target: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    target[offset + i] = text.charCodeAt(i);
  }
}
