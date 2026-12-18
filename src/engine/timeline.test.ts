/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FPS,
  recalculateTimeline,
  getTimelinePositionAtFrame,
  validateTimelineContinuity,
  formatTimecode,
  formatFramesTimecode,
  syncScenesToAudio,
} from './timeline';
import type { Scene } from '../types/studio';

function makeDummyScene(id: string, order: number, durationSec: number): Scene {
  return {
    id,
    sceneOrder: order,
    title: `Scene ${order}`,
    act: 1,
    shotType: 'statement',
    narrativePurpose: 'Test',
    startTimeSec: 0,
    endTimeSec: durationSec,
    durationSec,
    startFrame: 0,
    endFrame: durationSec * FPS,
    durationFrames: durationSec * FPS,
    narrationSegment: 'Test narration.',
    onScreenHeadline: 'TEST HEADLINE',
    visualDescription: 'Test visual',
    metaphor: 'none',
    cameraMovement: 'static',
    transitionIn: 'crossfade',
    sfxCue: 'none',
    beats: [
      {
        id: `${id}-b1`,
        beatOrder: 1,
        startOffsetSec: 0,
        durationSec: durationSec / 2,
        onScreenText: 'PART ONE',
        textAnimation: 'fade_rise',
        composition: 'centered_statement',
        characters: [],
        objects: [],
        lightIntensity: 0.5,
        stormIntensity: 0,
      },
      {
        id: `${id}-b2`,
        beatOrder: 2,
        startOffsetSec: durationSec / 2,
        durationSec: durationSec / 2,
        onScreenText: 'PART TWO',
        textAnimation: 'fade_rise',
        composition: 'centered_statement',
        characters: [],
        objects: [],
        lightIntensity: 0.8,
        stormIntensity: 0,
      },
    ],
  };
}

test('recalculateTimeline produces exact integer frames with zero gaps', () => {
  const scenes = [
    makeDummyScene('s1', 1, 5),
    makeDummyScene('s2', 2, 10),
    makeDummyScene('s3', 3, 70),
  ];

  const res = recalculateTimeline(scenes);
  assert.equal(res.totalFrames, 85 * FPS);
  assert.equal(res.totalDurationSec, 85);
  assert.equal(res.scenes[0].startFrame, 0);
  assert.equal(res.scenes[0].endFrame, 150);
  assert.equal(res.scenes[1].startFrame, 150);
  assert.equal(res.scenes[1].endFrame, 450);
  assert.equal(res.scenes[2].startFrame, 450);
  assert.equal(res.scenes[2].endFrame, 2550);

  const report = validateTimelineContinuity(res.scenes, 60);
  assert.equal(report.valid, true);
  assert.equal(report.errors.length, 0);
});

test('getTimelinePositionAtFrame resolves scene and beat boundaries accurately', () => {
  const { scenes } = recalculateTimeline([
    makeDummyScene('s1', 1, 6),
    makeDummyScene('s2', 2, 60),
  ]);

  const pos0 = getTimelinePositionAtFrame(scenes, 0);
  assert.ok(pos0);
  assert.equal(pos0.scene.id, 's1');
  assert.equal(pos0.beat.id, 's1-b1');

  const posBeat2 = getTimelinePositionAtFrame(scenes, 3.5 * FPS);
  assert.ok(posBeat2);
  assert.equal(posBeat2.scene.id, 's1');
  assert.equal(posBeat2.beat.id, 's1-b2');

  const posScene2 = getTimelinePositionAtFrame(scenes, 6 * FPS);
  assert.ok(posScene2);
  assert.equal(posScene2.scene.id, 's2');
});

test('formatTimecode and formatFramesTimecode format accurately', () => {
  assert.equal(formatTimecode(85), '01:25');
  assert.equal(formatFramesTimecode(2550, 30), '01:25:00');
  assert.equal(formatFramesTimecode(45, 30), '00:01:15');
});

test('syncScenesToAudio expands scenes cleanly when spoken WAV exceeds planned duration', () => {
  const scenes = [
    { ...makeDummyScene('s1', 1, 5), audioDurationSec: 7.4 },
    { ...makeDummyScene('s2', 2, 10), audioDurationSec: 4.2 },
  ];

  const expanded = syncScenesToAudio(scenes, {
    autoExpand: true,
    leadInPauseSec: 0.35,
    tailPauseSec: 0.45,
  });

  assert.deepEqual(expanded.adjustedSceneIds, ['s1']);
  assert.equal(expanded.overrunWarnings.length, 0);
  // 0.35 + 7.4 + 0.45 = 8.2s for s1 + 10s for s2 = 18.2s
  assert.ok(expanded.scenes[0].durationSec >= 8.1);
  assert.equal(expanded.scenes[1].durationSec, 10);

  const warned = syncScenesToAudio(scenes, {
    autoExpand: false,
    leadInPauseSec: 0.35,
    tailPauseSec: 0.45,
  });
  assert.equal(warned.adjustedSceneIds.length, 0);
  assert.equal(warned.overrunWarnings.length, 1);
  assert.ok((warned.scenes[0].audioOverrunSec ?? 0) > 3);
});
