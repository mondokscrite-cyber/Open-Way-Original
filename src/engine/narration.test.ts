/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeliveryStylePrompt,
  buildSpokenTextForScene,
  computeNarrationTextHash,
  detectMultiSpeakerLines,
  formatScriptureReferenceForSpeech,
  numberToSpokenWords,
} from './narration';
import type { Scene } from '../types/studio';

test('numberToSpokenWords and formatScriptureReferenceForSpeech expand references cleanly', () => {
  assert.equal(numberToSpokenWords(4), 'four');
  assert.equal(numberToSpokenWords(35), 'thirty-five');
  assert.equal(
    formatScriptureReferenceForSpeech('MARK 4:35–41'),
    'Mark, chapter four, verses thirty-five through forty-one.'
  );
  assert.equal(
    formatScriptureReferenceForSpeech('1 John 3:16'),
    'First John, chapter three, verse sixteen.'
  );
});

test('buildSpokenTextForScene prepends spoken scripture phrasing without duplicating book names', () => {
  const baseScene: Scene = {
    id: 's1',
    sceneOrder: 1,
    title: 'Test',
    act: 1,
    shotType: 'statement',
    narrativePurpose: 'Test',
    startTimeSec: 0,
    endTimeSec: 6,
    durationSec: 6,
    startFrame: 0,
    endFrame: 180,
    durationFrames: 180,
    narrationSegment: 'Jesus stepped into the boat as evening fell.',
    narrationText: 'Jesus stepped into the boat as evening fell.',
    onScreenHeadline: 'EVENING ON THE SEA',
    captionText: 'EVENING ON THE SEA',
    scriptureReference: 'MARK 4:35–41',
    spokenScriptureText: 'Mark, chapter four, verses thirty-five through forty-one.',
    visualDescription: 'Boat',
    metaphor: 'boat_sea',
    cameraMovement: 'static',
    transitionIn: 'crossfade',
    sfxCue: 'none',
    beats: [],
  };

  assert.equal(
    buildSpokenTextForScene(baseScene),
    'Mark, chapter four, verses thirty-five through forty-one. Jesus stepped into the boat as evening fell.'
  );

  const alreadyNamed: Scene = {
    ...baseScene,
    narrationSegment: 'In the Gospel of Mark, chapter four, evening settled over the lake.',
    narrationText: 'In the Gospel of Mark, chapter four, evening settled over the lake.',
  };
  assert.equal(
    buildSpokenTextForScene(alreadyNamed),
    'In the Gospel of Mark, chapter four, evening settled over the lake.'
  );
});

test('detectMultiSpeakerLines detects dual-speaker dialogue cleanly', () => {
  const single = detectMultiSpeakerLines('Jesus calmed the wind and the sea.');
  assert.equal(single.isMultiSpeaker, false);

  const multi = detectMultiSpeakerLines(
    'Narrator: Fear gripped the boat.\nJesus: Peace! Be still!'
  );
  assert.equal(multi.isMultiSpeaker, true);
  assert.equal(multi.lines.length, 2);
  assert.equal(multi.lines[0].speaker, 'Narrator');
  assert.equal(multi.lines[1].speaker, 'Jesus');
});

test('computeNarrationTextHash is deterministic and sensitive to settings', () => {
  const base = {
    spokenText: 'Peace be still.',
    voiceId: 'Charon' as const,
    language: 'en-US',
    speechModel: 'gemini-3.8-flash-tts' as const,
    personality: 'warm' as const,
    deliveryInstructions: ['natural_storytelling' as const, 'reverent' as const],
    speakerMode: 'single' as const,
  };
  const h1 = computeNarrationTextHash(base);
  const h2 = computeNarrationTextHash({ ...base, deliveryInstructions: ['reverent', 'natural_storytelling'] });
  const h3 = computeNarrationTextHash({ ...base, voiceId: 'Fenrir' });

  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  const prompt = buildDeliveryStylePrompt({
    personality: 'warm',
    deliveryInstructions: ['natural_storytelling', 'reverent'],
    customDeliveryNotes: 'Quiet gentle pause',
  });
  assert.ok(prompt.includes('Quiet gentle pause'));
});
