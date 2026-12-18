/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureValidWavBytes,
  isValidWavBytes,
  normalizeWavPeakBytes,
  parseWavHeader,
  trimWavSilenceBytes,
  wrapPcm16AsWav,
} from './wavUtils';

function makePcm16Samples(samples: number[]): Uint8Array {
  const buf = new Uint8Array(samples.length * 2);
  const view = new DataView(buf.buffer);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(i * 2, samples[i], true);
  }
  return buf;
}

test('wrapPcm16AsWav builds a valid RIFF/WAVE header and parses duration accurately', () => {
  const sampleRate = 24000;
  const pcm = makePcm16Samples(new Array(sampleRate).fill(4000)); // 1.0 sec
  const wav = wrapPcm16AsWav(pcm, sampleRate, 1);

  assert.equal(isValidWavBytes(wav), true);
  assert.equal(wav.length, 44 + sampleRate * 2);

  const info = parseWavHeader(wav);
  assert.ok(info);
  assert.equal(info.audioFormat, 1);
  assert.equal(info.sampleRate, 24000);
  assert.equal(info.numChannels, 1);
  assert.equal(info.bitsPerSample, 16);
  assert.ok(Math.abs(info.durationSec - 1.0) < 0.001);
});

test('ensureValidWavBytes wraps raw audio/l16 PCM and leaves valid WAV intact', () => {
  const rawPcm = makePcm16Samples([0, 12000, -12000, 6000]);
  const wrapped = ensureValidWavBytes(rawPcm, 'audio/l16;rate=16000');

  assert.equal(wrapped.wrappedFromRawPcm, true);
  assert.equal(isValidWavBytes(wrapped.wavBytes), true);
  assert.equal(wrapped.info.sampleRate, 16000);

  const passThrough = ensureValidWavBytes(wrapped.wavBytes, 'audio/wav');
  assert.equal(passThrough.wrappedFromRawPcm, false);
  assert.equal(passThrough.wavBytes.length, wrapped.wavBytes.length);
});

test('trimWavSilenceBytes trims leading and trailing silence while preserving speech padding', () => {
  const sampleRate = 1000;
  const silentLead = new Array(500).fill(0); // 0.5s silence
  const active = new Array(400).fill(8000); // 0.4s audio
  const silentTail = new Array(500).fill(0); // 0.5s silence
  const wav = wrapPcm16AsWav(makePcm16Samples([...silentLead, ...active, ...silentTail]), sampleRate, 1);

  const trimmed = trimWavSilenceBytes(wav, 0.02, 0.05);
  const info = parseWavHeader(trimmed);
  assert.ok(info);
  // 0.4s active + 2 * 0.05s pad = 0.5s (vs original 1.4s)
  assert.ok(info.durationSec < 0.65);
  assert.ok(info.durationSec >= 0.45);
});

test('normalizeWavPeakBytes scales low-level audio up toward target peak without clipping', () => {
  const pcm = makePcm16Samples([0, 2000, -2000, 1000, -1000]);
  const wav = wrapPcm16AsWav(pcm, 24000, 1);
  const normalized = normalizeWavPeakBytes(wav, 0.89);

  const info = parseWavHeader(normalized);
  assert.ok(info);
  const view = new DataView(normalized.buffer, normalized.byteOffset + info.dataOffset, info.dataSize);
  const peak = Math.max(
    Math.abs(view.getInt16(2, true)),
    Math.abs(view.getInt16(4, true))
  );
  assert.ok(peak > 7000);
  assert.ok(peak <= 32767);
});
