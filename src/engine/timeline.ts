/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Scene, VisualBeat } from '../types/studio';

export const FPS = 30;

export interface TimelineIntegrityReport {
  valid: boolean;
  totalFrames: number;
  totalDurationSec: number;
  errors: string[];
  warnings: string[];
}

export interface ActiveTimelinePosition {
  frame: number;
  timeSec: number;
  scene: Scene;
  sceneIndex: number;
  sceneLocalFrame: number;
  sceneLocalTimeSec: number;
  sceneProgress: number; // 0..1
  beat: VisualBeat;
  beatIndex: number;
  beatProgress: number; // 0..1
}

/**
 * Recalculates integer frame boundaries and exact second timings across all scenes.
 * Guarantees zero gaps, zero overlaps, and deterministic 30 FPS integer frames.
 */
export function recalculateTimeline(scenes: Scene[]): {
  scenes: Scene[];
  totalFrames: number;
  totalDurationSec: number;
} {
  let cursorFrame = 0;

  const normalized = scenes.map((scene, index) => {
    const rawDuration = Number.isFinite(scene.durationSec) ? scene.durationSec : 5;
    const clampedDuration = Math.max(2, Math.round(rawDuration * 10) / 10);
    const durationFrames = Math.max(FPS * 2, Math.round(clampedDuration * FPS));
    const startFrame = cursorFrame;
    const endFrame = startFrame + durationFrames;
    cursorFrame = endFrame;

    const startTimeSec = startFrame / FPS;
    const endTimeSec = endFrame / FPS;
    const actualDurationSec = durationFrames / FPS;

    const normalizedBeats = normalizeSceneBeats(scene.beats, actualDurationSec);

    return {
      ...scene,
      sceneOrder: index + 1,
      startFrame,
      endFrame,
      durationFrames,
      startTimeSec,
      endTimeSec,
      durationSec: actualDurationSec,
      beats: normalizedBeats,
    };
  });

  return {
    scenes: normalized,
    totalFrames: cursorFrame,
    totalDurationSec: cursorFrame / FPS,
  };
}

/**
 * Ensures visual beats inside a scene continuously cover [0, sceneDurationSec]
 * without leaving blank frames at the start or end.
 */
export function normalizeSceneBeats(beats: VisualBeat[], sceneDurationSec: number): VisualBeat[] {
  if (!beats || beats.length === 0) {
    return [];
  }

  const totalSpecified = beats.reduce((sum, b) => sum + Math.max(0.5, b.durationSec || 1), 0);
  const scale = totalSpecified > 0 ? sceneDurationSec / totalSpecified : 1;

  let offset = 0;
  return beats.map((beat, idx) => {
    const isLast = idx === beats.length - 1;
    const scaledDur = isLast
      ? Math.max(0.5, Math.round((sceneDurationSec - offset) * 100) / 100)
      : Math.max(0.5, Math.round(Math.max(0.5, beat.durationSec) * scale * 100) / 100);

    const updated: VisualBeat = {
      ...beat,
      beatOrder: idx + 1,
      startOffsetSec: Math.round(offset * 100) / 100,
      durationSec: scaledDur,
    };
    offset += scaledDur;
    return updated;
  });
}

/**
 * Resolves the exact scene and visual beat for an integer frame index.
 */
export function getTimelinePositionAtFrame(
  scenes: Scene[],
  frameInput: number
): ActiveTimelinePosition | null {
  if (!scenes.length) return null;

  const totalFrames = scenes[scenes.length - 1].endFrame;
  const maxFrame = Math.max(0, totalFrames - 1);
  const frame = Math.max(0, Math.min(Math.floor(frameInput), maxFrame));

  let sceneIndex = scenes.findIndex((s) => frame >= s.startFrame && frame < s.endFrame);
  if (sceneIndex === -1) {
    sceneIndex = scenes.length - 1;
  }

  const scene = scenes[sceneIndex];
  const sceneLocalFrame = Math.max(0, frame - scene.startFrame);
  const sceneLocalTimeSec = sceneLocalFrame / FPS;
  const sceneProgress =
    scene.durationFrames > 1 ? Math.min(1, sceneLocalFrame / (scene.durationFrames - 1)) : 0;

  let beatIndex = 0;
  if (scene.beats.length > 0) {
    const foundIdx = scene.beats.findIndex((b, idx) => {
      const isLast = idx === scene.beats.length - 1;
      return (
        sceneLocalTimeSec >= b.startOffsetSec &&
        (isLast || sceneLocalTimeSec < b.startOffsetSec + b.durationSec)
      );
    });
    beatIndex = foundIdx >= 0 ? foundIdx : scene.beats.length - 1;
  }

  const beat = scene.beats[beatIndex] ?? {
    id: `${scene.id}-fallback-beat`,
    beatOrder: 1,
    startOffsetSec: 0,
    durationSec: scene.durationSec,
    onScreenText: scene.onScreenHeadline,
    textAnimation: 'fade_rise',
    composition: 'top_headline_center_symbol',
    characters: [],
    objects: [],
    lightIntensity: 0.7,
    stormIntensity: 0,
  };

  const beatLocalSec = Math.max(0, sceneLocalTimeSec - beat.startOffsetSec);
  const beatProgress =
    beat.durationSec > 0 ? Math.min(1, beatLocalSec / beat.durationSec) : 1;

  return {
    frame,
    timeSec: frame / FPS,
    scene,
    sceneIndex,
    sceneLocalFrame,
    sceneLocalTimeSec,
    sceneProgress,
    beat,
    beatIndex,
    beatProgress,
  };
}

/**
 * Checks timeline continuity, minimum duration rules, and scene ordering.
 */
export function validateTimelineContinuity(
  scenes: Scene[],
  minTotalSec = 60
): TimelineIntegrityReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!scenes.length) {
    errors.push('Timeline contains no scenes.');
    return { valid: false, totalFrames: 0, totalDurationSec: 0, errors, warnings };
  }

  let expectedFrame = 0;
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    if (s.sceneOrder !== i + 1) {
      errors.push(`Scene "${s.title}" has sceneOrder ${s.sceneOrder}, expected ${i + 1}.`);
    }
    if (s.startFrame !== expectedFrame) {
      errors.push(
        `Gap or overlap before Scene ${i + 1}: startFrame=${s.startFrame}, expected=${expectedFrame}.`
      );
    }
    if (s.durationFrames <= 0 || s.endFrame !== s.startFrame + s.durationFrames) {
      errors.push(`Scene ${i + 1} has invalid frame count (${s.durationFrames}).`);
    }
    if (!s.beats || s.beats.length === 0) {
      warnings.push(`Scene ${i + 1} ("${s.title}") has no visual beats.`);
    }
    expectedFrame = s.endFrame;
  }

  const totalDurationSec = expectedFrame / FPS;
  if (totalDurationSec < minTotalSec) {
    warnings.push(
      `Total runtime (${totalDurationSec.toFixed(1)}s) is under the ${minTotalSec}s minimum guideline.`
    );
  }

  return {
    valid: errors.length === 0,
    totalFrames: expectedFrame,
    totalDurationSec,
    errors,
    warnings,
  };
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFramesTimecode(frame: number, fps = FPS): string {
  const totalSec = Math.floor(Math.max(0, frame) / fps);
  const remFrames = Math.max(0, frame) % fps;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(remFrames).padStart(2, '0')}`;
}

export interface AudioSyncOptions {
  autoExpand?: boolean;
  leadInPauseSec?: number;
  tailPauseSec?: number;
  narrationSpeed?: number;
}

/**
 * Synchronizes scene timings against actual generated/measured narration audio duration.
 * Never truncates spoken audio; either expands the scene duration (default) or flags audioOverrunSec.
 */
export function syncScenesToAudio(
  scenes: Scene[],
  options: AudioSyncOptions = {}
): {
  scenes: Scene[];
  totalFrames: number;
  totalDurationSec: number;
  adjustedSceneIds: string[];
  overrunWarnings: { sceneId: string; sceneOrder: number; overrunSec: number }[];
} {
  const autoExpand = options.autoExpand ?? true;
  const defaultLeadIn = options.leadInPauseSec ?? 0.35;
  const defaultTail = options.tailPauseSec ?? 0.45;
  const speed = Math.max(0.75, Math.min(1.35, options.narrationSpeed ?? 1.0));

  const adjustedSceneIds: string[] = [];
  const overrunWarnings: { sceneId: string; sceneOrder: number; overrunSec: number }[] = [];

  const updated = scenes.map((scene) => {
    const rawClipDur = scene.audioDurationSec;
    if (!rawClipDur || rawClipDur <= 0) {
      return { ...scene, audioOverrunSec: 0 };
    }

    const leadIn = scene.narrationStartOffsetSec ?? defaultLeadIn;
    const tail = scene.narrationTailPauseSec ?? defaultTail;
    const spokenPlaySec = rawClipDur / speed;
    const requiredSec = Math.round((leadIn + spokenPlaySec + tail) * 10) / 10;

    if (requiredSec > scene.durationSec + 0.05) {
      if (autoExpand) {
        adjustedSceneIds.push(scene.id);
        return {
          ...scene,
          narrationStartOffsetSec: leadIn,
          narrationTailPauseSec: tail,
          durationSec: requiredSec,
          audioOverrunSec: 0,
        };
      }
      const overrun = Math.round((requiredSec - scene.durationSec) * 100) / 100;
      overrunWarnings.push({
        sceneId: scene.id,
        sceneOrder: scene.sceneOrder,
        overrunSec: overrun,
      });
      return {
        ...scene,
        narrationStartOffsetSec: leadIn,
        narrationTailPauseSec: tail,
        audioOverrunSec: overrun,
      };
    }

    return {
      ...scene,
      narrationStartOffsetSec: leadIn,
      narrationTailPauseSec: tail,
      audioOverrunSec: 0,
    };
  });

  const timeline = recalculateTimeline(updated);
  return {
    ...timeline,
    adjustedSceneIds,
    overrunWarnings,
  };
}

