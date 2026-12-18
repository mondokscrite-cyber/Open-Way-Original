/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AudioTrackSetting, MusicMood, Project, SfxCueId } from '../types/studio';
import { loadAudioClip } from '../services/persistence';

function getTrackSetting(
  tracks: AudioTrackSetting[],
  id: AudioTrackSetting['id']
): AudioTrackSetting {
  return (
    tracks.find((t) => t.id === id) ?? {
      id,
      label: id,
      muted: false,
      volume: 0.7,
      fadeInSec: 0,
      fadeOutSec: 0,
    }
  );
}

/**
 * Loads and decodes all available narration audio clips for a project into AudioBuffers.
 */
export async function loadProjectAudioBuffers(
  ctx: BaseAudioContext,
  project: Project
): Promise<{
  masterNarration: AudioBuffer | null;
  sceneClips: Map<string, AudioBuffer>;
}> {
  const sceneClips = new Map<string, AudioBuffer>();
  let masterNarration: AudioBuffer | null = null;

  if (project.audioConfig.masterNarrationClipId) {
    const blob = await loadAudioClip(project.audioConfig.masterNarrationClipId);
    if (blob) {
      try {
        const arr = await blob.arrayBuffer();
        masterNarration = await ctx.decodeAudioData(arr.slice(0));
      } catch {
        // ignore invalid audio
      }
    }
  }

  for (const scene of project.scenes) {
    if (scene.audioClipId) {
      const blob = await loadAudioClip(scene.audioClipId);
      if (blob) {
        try {
          const arr = await blob.arrayBuffer();
          const buf = await ctx.decodeAudioData(arr.slice(0));
          sceneClips.set(scene.id, buf);
        } catch {
          // ignore decode error
        }
      }
    }
  }

  return { masterNarration, sceneClips };
}

/**
 * Schedules the complete multi-track score, ambience, SFX, transitions, and narration
 * onto any BaseAudioContext (AudioContext for live playback or OfflineAudioContext for export).
 */
export function scheduleProjectAudioGraph(
  ctx: BaseAudioContext,
  destination: AudioNode,
  project: Project,
  decoded: { masterNarration: AudioBuffer | null; sceneClips: Map<string, AudioBuffer> },
  startOffsetSec: number,
  playbackStartContextTime: number
): AudioNode[] {
  const activeNodes: AudioNode[] = [];
  const totalSec = Math.max(1, project.totalDurationSec);
  const remainingSec = Math.max(0.1, totalSec - startOffsetSec);
  const tracks = project.audioConfig.tracks;

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.92;
  masterGain.connect(destination);
  activeNodes.push(masterGain);

  const narrationTrack = getTrackSetting(tracks, 'narration');
  const musicTrack = getTrackSetting(tracks, 'music');
  const ambienceTrack = getTrackSetting(tracks, 'ambience');
  const sfxTrack = getTrackSetting(tracks, 'sfx');
  const transTrack = getTrackSetting(tracks, 'transitions');
  const speed = Math.max(0.75, Math.min(1.35, project.audioConfig.narrationSpeed || 1));

  // Track active narration intervals [absStartSec, absEndSec] for music ducking
  const narrationWindows: { start: number; end: number }[] = [];

  // 1. NARRATION TRACK
  if (project.audioConfig.voiceoverEnabled && !narrationTrack.muted && narrationTrack.volume > 0) {
    const narGain = ctx.createGain();
    narGain.gain.value = narrationTrack.volume;
    narGain.connect(masterGain);

    if (decoded.masterNarration) {
      const src = ctx.createBufferSource();
      src.buffer = decoded.masterNarration;
      src.playbackRate.value = speed;
      src.connect(narGain);
      const dur = decoded.masterNarration.duration / speed;
      narrationWindows.push({ start: 0, end: Math.min(totalSec, dur) });
      if (startOffsetSec < dur) {
        src.start(playbackStartContextTime, startOffsetSec * speed);
        activeNodes.push(src);
      }
    } else {
      let prevSpeechEndSec = 0;
      for (const scene of project.scenes) {
        const clip = decoded.sceneClips.get(scene.id);
        if (!clip) continue;
        const leadIn = scene.narrationStartOffsetSec ?? 0.35;
        const rawStart = scene.startTimeSec + leadIn;
        // Guarantee zero overlapping speech segments across adjacent scenes
        const speechStart = Math.max(rawStart, prevSpeechEndSec + 0.08);
        const clipPlayDur = clip.duration / speed;
        const speechEnd = speechStart + clipPlayDur;
        prevSpeechEndSec = speechEnd;

        narrationWindows.push({ start: speechStart, end: speechEnd });
        if (speechEnd <= startOffsetSec) continue;

        const src = ctx.createBufferSource();
        src.buffer = clip;
        src.playbackRate.value = speed;
        src.connect(narGain);

        if (startOffsetSec <= speechStart) {
          const delay = speechStart - startOffsetSec;
          src.start(playbackStartContextTime + delay, 0);
        } else {
          const offsetInClip = (startOffsetSec - speechStart) * speed;
          if (offsetInClip < clip.duration) {
            src.start(playbackStartContextTime, offsetInClip);
          }
        }
        activeNodes.push(src);
      }
    }
  }

  // 2. BACKGROUND MUSIC (Contextual Emotional Progression + Automatic Narration Ducking)
  if (!musicTrack.muted && musicTrack.volume > 0) {
    const musicGain = ctx.createGain();
    const baseVol = musicTrack.volume * 0.34;
    const fadeInEnd = Math.max(0.05, musicTrack.fadeInSec - startOffsetSec);
    const fadeOutStart = Math.max(0, totalSec - musicTrack.fadeOutSec - startOffsetSec);

    musicGain.gain.setValueAtTime(startOffsetSec < 0.2 ? 0.001 : baseVol, playbackStartContextTime);
    if (startOffsetSec < musicTrack.fadeInSec) {
      musicGain.gain.linearRampToValueAtTime(baseVol, playbackStartContextTime + fadeInEnd);
    }
    if (fadeOutStart < remainingSec) {
      musicGain.gain.setValueAtTime(baseVol, playbackStartContextTime + fadeOutStart);
      musicGain.gain.linearRampToValueAtTime(0.0001, playbackStartContextTime + remainingSec);
    }

    const duckGain = ctx.createGain();
    duckGain.gain.setValueAtTime(1.0, playbackStartContextTime);
    if (project.audioConfig.duckMusicDuringNarration !== false && narrationWindows.length > 0) {
      for (const win of narrationWindows) {
        if (win.end <= startOffsetSec) continue;
        const duckStart = Math.max(0, win.start - startOffsetSec);
        const duckEnd = Math.max(duckStart + 0.1, win.end - startOffsetSec);
        const rampInStart = Math.max(0, duckStart - 0.2);
        duckGain.gain.setValueAtTime(1.0, playbackStartContextTime + rampInStart);
        duckGain.gain.linearRampToValueAtTime(0.48, playbackStartContextTime + duckStart + 0.05);
        duckGain.gain.setValueAtTime(0.48, playbackStartContextTime + duckEnd);
        duckGain.gain.linearRampToValueAtTime(1.0, playbackStartContextTime + duckEnd + 0.35);
      }
    }

    musicGain.connect(duckGain);
    duckGain.connect(masterGain);

    scheduleMusicalProgression(
      ctx,
      musicGain,
      project.audioConfig.musicMood,
      totalSec,
      startOffsetSec,
      playbackStartContextTime,
      activeNodes
    );
  }

  // 3. ENVIRONMENTAL AMBIENCE
  if (!ambienceTrack.muted && ambienceTrack.volume > 0) {
    const ambGain = ctx.createGain();
    ambGain.gain.setValueAtTime(ambienceTrack.volume * 0.14, playbackStartContextTime);
    if (remainingSec > 2) {
      ambGain.gain.setValueAtTime(ambienceTrack.volume * 0.14, playbackStartContextTime + remainingSec - 2);
      ambGain.gain.linearRampToValueAtTime(0.0001, playbackStartContextTime + remainingSec);
    }
    ambGain.connect(masterGain);
    scheduleAmbienceBed(ctx, ambGain, remainingSec, playbackStartContextTime, activeNodes);
  }

  // 4 & 5. SFX & TRANSITIONS
  for (let i = 0; i < project.scenes.length; i++) {
    const scene = project.scenes[i];
    if (scene.startTimeSec + 1.5 < startOffsetSec) continue;

    const when = Math.max(playbackStartContextTime, playbackStartContextTime + (scene.startTimeSec - startOffsetSec));

    if (!sfxTrack.muted && sfxTrack.volume > 0 && scene.sfxCue && scene.sfxCue !== 'none') {
      const sfxGain = ctx.createGain();
      sfxGain.gain.value = sfxTrack.volume * 0.45;
      sfxGain.connect(masterGain);
      triggerSfxCue(ctx, sfxGain, scene.sfxCue, when, activeNodes);
    }

    if (!transTrack.muted && transTrack.volume > 0 && i > 0 && scene.transitionIn !== 'cut') {
      const tGain = ctx.createGain();
      tGain.gain.value = transTrack.volume * 0.28;
      tGain.connect(masterGain);
      triggerSfxCue(ctx, tGain, 'soft_whoosh', when, activeNodes);
    }
  }

  return activeNodes;
}

function scheduleMusicalProgression(
  ctx: BaseAudioContext,
  dest: AudioNode,
  mood: MusicMood,
  totalSec: number,
  startOffsetSec: number,
  baseCtxTime: number,
  nodes: AudioNode[]
): void {
  // Chord roots in Hz (D minor / F major cinematic palette — warm & reverent)
  const chordSet: Record<MusicMood, number[][]> = {
    reflective_piano: [
      [146.83, 220.0, 261.63, 349.23], // Dm7
      [116.54, 174.61, 220.0, 293.66], // Bbmaj7
      [174.61, 220.0, 261.63, 349.23], // Fmaj
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
    ],
    gentle_ambient: [
      [130.81, 196.0, 261.63, 329.63],
      [110.0, 164.81, 220.0, 261.63],
      [174.61, 220.0, 261.63, 349.23],
      [146.83, 220.0, 293.66, 349.23],
    ],
    hopeful_cinematic: [
      [174.61, 261.63, 349.23, 440.0],
      [130.81, 196.0, 261.63, 329.63],
      [146.83, 220.0, 293.66, 349.23],
      [116.54, 174.61, 233.08, 293.66],
    ],
    solemn_orchestral: [
      [98.0, 146.83, 196.0, 233.08],
      [87.31, 130.81, 174.61, 220.0],
      [116.54, 174.61, 220.0, 293.66],
      [130.81, 196.0, 246.94, 293.66],
    ],
    subtle_tension: [
      [110.0, 164.81, 220.0, 261.63],
      [98.0, 146.83, 196.0, 233.08],
      [87.31, 130.81, 174.61, 207.65],
      [110.0, 164.81, 220.0, 246.94],
    ],
    emotional_strings: [
      [146.83, 220.0, 293.66, 349.23],
      [130.81, 196.0, 261.63, 329.63],
      [116.54, 174.61, 233.08, 293.66],
      [174.61, 220.0, 261.63, 349.23],
    ],
    inspirational_instrumental: [
      [130.81, 196.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
      [220.0, 261.63, 329.63, 440.0],
      [174.61, 220.0, 261.63, 349.23],
    ],
    peaceful_atmosphere: [
      [130.81, 196.0, 261.63, 329.63],
      [174.61, 220.0, 261.63, 349.23],
      [130.81, 196.0, 261.63, 392.0],
      [146.83, 220.0, 261.63, 349.23],
    ],
  };

  const chords = chordSet[mood] || chordSet.reflective_piano;
  const chordDur = 5.0;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = mood === 'subtle_tension' ? 680 : 1050;
  filter.connect(dest);

  for (let t = 0; t < totalSec; t += chordDur) {
    if (t + chordDur <= startOffsetSec) continue;
    const chordIdx = Math.floor(t / chordDur) % chords.length;
    const chord = chords[chordIdx];
    const startAt = Math.max(baseCtxTime, baseCtxTime + (t - startOffsetSec));
    const endAt = baseCtxTime + (Math.min(totalSec, t + chordDur + 0.4) - startOffsetSec);
    const dur = Math.max(0.2, endAt - startAt);

    // Warm pad voices
    chord.forEach((freq, voiceIdx) => {
      const osc = ctx.createOscillator();
      osc.type = voiceIdx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, startAt);

      const env = ctx.createGain();
      const peak = voiceIdx === 0 ? 0.28 : 0.14;
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.linearRampToValueAtTime(peak, startAt + Math.min(1.1, dur * 0.35));
      env.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

      osc.connect(env);
      env.connect(filter);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.05);
      nodes.push(osc);
    });

    // Delicate piano arpeggio accent for piano/hopeful moods
    if (mood === 'reflective_piano' || mood === 'hopeful_cinematic' || mood === 'inspirational_instrumental') {
      const noteFreq = chord[chordIdx % chord.length] * 2;
      const noteAt = startAt + 0.35;
      if (noteAt < baseCtxTime + (totalSec - startOffsetSec)) {
        const pOsc = ctx.createOscillator();
        pOsc.type = 'sine';
        pOsc.frequency.setValueAtTime(noteFreq, noteAt);
        const pEnv = ctx.createGain();
        pEnv.gain.setValueAtTime(0.0001, noteAt);
        pEnv.gain.linearRampToValueAtTime(0.18, noteAt + 0.02);
        pEnv.gain.exponentialRampToValueAtTime(0.0001, noteAt + 2.6);
        pOsc.connect(pEnv);
        pEnv.connect(filter);
        pOsc.start(noteAt);
        pOsc.stop(noteAt + 2.7);
        nodes.push(pOsc);
      }
    }
  }
}

function scheduleAmbienceBed(
  ctx: BaseAudioContext,
  dest: AudioNode,
  durationSec: number,
  startAt: number,
  nodes: AudioNode[]
): void {
  const sampleRate = ctx.sampleRate;
  const bufLen = Math.min(sampleRate * 4, Math.floor(sampleRate * durationSec));
  const noiseBuf = ctx.createBuffer(1, Math.max(1024, bufLen), sampleRate);
  const data = noiseBuf.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    data[i] = (lastOut + 0.02 * white) / 1.02;
    lastOut = data[i];
    data[i] *= 2.5;
  }

  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 320;
  filter.Q.value = 0.7;

  src.connect(filter);
  filter.connect(dest);
  src.start(startAt);
  src.stop(startAt + durationSec);
  nodes.push(src);
}

function triggerSfxCue(
  ctx: BaseAudioContext,
  dest: AudioNode,
  cue: SfxCueId,
  when: number,
  nodes: AudioNode[]
): void {
  switch (cue) {
    case 'light_chime': {
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, when + idx * 0.06);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, when + idx * 0.06);
        env.gain.linearRampToValueAtTime(0.14, when + idx * 0.06 + 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, when + idx * 0.06 + 1.8);
        osc.connect(env);
        env.connect(dest);
        osc.start(when + idx * 0.06);
        osc.stop(when + idx * 0.06 + 1.9);
        nodes.push(osc);
      });
      break;
    }
    case 'gentle_impact':
    case 'low_rumble':
    case 'distant_storm': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(cue === 'gentle_impact' ? 110 : 72, when);
      osc.frequency.exponentialRampToValueAtTime(34, when + 1.2);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(0.42, when + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 1.4);
      osc.connect(env);
      env.connect(dest);
      osc.start(when);
      osc.stop(when + 1.5);
      nodes.push(osc);
      break;
    }
    case 'soft_whoosh':
    case 'soft_wind':
    case 'water_waves': {
      const len = Math.floor(ctx.sampleRate * 1.1);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(220, when);
      filter.frequency.exponentialRampToValueAtTime(750, when + 0.45);
      filter.frequency.exponentialRampToValueAtTime(180, when + 1.0);
      filter.Q.value = 1.4;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(0.24, when + 0.35);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 1.05);
      src.connect(filter);
      filter.connect(env);
      env.connect(dest);
      src.start(when);
      src.stop(when + 1.1);
      nodes.push(src);
      break;
    }
    case 'rising_tone': {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(196, when);
      osc.frequency.exponentialRampToValueAtTime(392, when + 1.5);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(0.16, when + 0.9);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 1.7);
      osc.connect(env);
      env.connect(dest);
      osc.start(when);
      osc.stop(when + 1.8);
      nodes.push(osc);
      break;
    }
    case 'footsteps':
    case 'object_place':
    case 'chain_break':
    case 'door_open': {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(cue === 'chain_break' ? 420 : 180, when);
      osc.frequency.exponentialRampToValueAtTime(65, when + 0.18);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.25, when);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);
      osc.connect(env);
      env.connect(dest);
      osc.start(when);
      osc.stop(when + 0.25);
      nodes.push(osc);
      break;
    }
    case 'none':
    default:
      break;
  }
}

/**
 * Real-time live audio controller synced with the Studio timeline player.
 */
export class LiveAudioPlayer {
  private ctx: AudioContext | null = null;
  private activeNodes: AudioNode[] = [];
  private isPlaying = false;

  async start(project: Project, startOffsetSec: number): Promise<void> {
    this.stop();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const decoded = await loadProjectAudioBuffers(this.ctx, project);
    this.activeNodes = scheduleProjectAudioGraph(
      this.ctx,
      this.ctx.destination,
      project,
      decoded,
      startOffsetSec,
      this.ctx.currentTime + 0.02
    );
    this.isPlaying = true;
  }

  stop(): void {
    this.isPlaying = false;
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeNodes = [];
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // ignore
      }
      this.ctx = null;
    }
  }

  get active(): boolean {
    return this.isPlaying;
  }
}

/**
 * Plays a single WAV/MP3 Blob for quick scene auditioning or voice preview.
 */
export class SingleClipAudioPlayer {
  private audioEl: HTMLAudioElement | null = null;
  private objectUrl: string | null = null;

  play(blob: Blob, onEnded?: () => void): void {
    this.stop();
    const url = URL.createObjectURL(blob);
    this.objectUrl = url;
    const el = new Audio(url);
    this.audioEl = el;
    el.onended = () => {
      this.stop();
      onEnded?.();
    };
    void el.play().catch(() => {
      this.stop();
      onEnded?.();
    });
  }

  stop(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl = null;
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }
}

/**
 * Offline multi-track audio mixer producing a genuine frame-aligned stereo WAV Blob for video export.
 */
export async function renderProjectAudioToWav(project: Project): Promise<Blob> {
  const sampleRate = 44100;
  const totalSec = Math.max(1, project.totalFrames / 30 || project.totalDurationSec);
  const length = Math.ceil(totalSec * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);

  const decoded = await loadProjectAudioBuffers(offline, project);
  scheduleProjectAudioGraph(offline, offline.destination, project, decoded, 0, 0);

  const renderedBuffer = await offline.startRendering();
  return audioBufferToWavBlob(renderedBuffer);
}

/**
 * Computes normalized amplitude peaks for waveform visualization in the Audio Editor.
 */
export async function computeAudioWaveformPeaks(blob: Blob, bars = 96): Promise<number[]> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const arr = await blob.arrayBuffer();
    const buf = await ctx.decodeAudioData(arr);
    const data = buf.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(data.length / bars));
    const peaks: number[] = [];
    for (let i = 0; i < bars; i++) {
      let max = 0;
      const start = i * blockSize;
      for (let j = 0; j < blockSize && start + j < data.length; j += Math.max(1, Math.floor(blockSize / 32))) {
        const val = Math.abs(data[start + j]);
        if (val > max) max = val;
      }
      peaks.push(Math.min(1, max));
    }
    await ctx.close();
    return peaks;
  } catch {
    return Array.from({ length: bars }, (_, i) => 0.18 + 0.35 * Math.abs(Math.sin(i * 0.4)));
  }
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const samples = buffer.length;
  const dataSize = samples * numChannels * (bitDepth / 8);
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitDepth / 8), true);
  view.setUint16(32, numChannels * (bitDepth / 8), true);
  view.setUint16(34, bitDepth, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < samples; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}
