/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseScriptureReference,
  validateScriptureReference,
  auditStoryTheology,
} from './scripture';
import type { ScriptureReference } from '../types/studio';

test('parseScriptureReference validates canonical books and ranges', () => {
  const mark = parseScriptureReference('Mark 4:35–41');
  assert.equal(mark.valid, true);
  assert.equal(mark.book, 'Mark');
  assert.equal(mark.chapter, 4);
  assert.equal(mark.verseRange, '35-41');

  const cor = parseScriptureReference('2 Corinthians 5:7');
  assert.equal(cor.valid, true);
  assert.equal(cor.book, '2 Corinthians');

  const bogus = parseScriptureReference('Hezekiah 9:12');
  assert.equal(bogus.valid, false);
});

test('validateScriptureReference flags rejected and paraphrase entries properly', () => {
  const ref: ScriptureReference = {
    id: 'r1',
    book: 'Mark',
    chapter: 4,
    verseRange: '35-41',
    displayReference: 'Mark 4:35-41',
    translation: 'WEB',
    contentType: 'faithful_paraphrase',
    quoteOrParaphrase: 'Jesus calms the storm on the sea while His disciples watch in awe.',
    contextExplanation: 'Jesus crosses the Sea of Galilee with His disciples.',
    narrativeRelevance: 'Shows Christ’s authority over chaos and fear.',
    verificationStatus: 'paraphrase',
  };
  const checked = validateScriptureReference(ref);
  assert.equal(checked.verificationStatus, 'paraphrase');

  const badRef: ScriptureReference = {
    ...ref,
    displayReference: 'Book of Opinions 1:1',
  };
  const checkedBad = validateScriptureReference(badRef);
  assert.equal(checkedBad.verificationStatus, 'rejected');
});

test('auditStoryTheology detects clichés and confirms Christ-centered stories', () => {
  const good = auditStoryTheology({
    title: 'When the Storm Comes, Remember Who Is With You',
    openingHook: 'THE STORM DOES NOT MEAN JESUS HAS LEFT YOU.',
    centralMessage:
      'Faith is not the claim that storms will never come; it is learning to trust Jesus Christ amid uncertainty.',
    biblicalFoundationSummary: 'Mark 4:35-41 — Jesus calms the wind and the sea.',
    historicalContext:
      'Sudden squalls on the Sea of Galilee terrified seasoned fishermen, revealing Jesus as Lord of creation.',
    storySummary: 'A fearful believer connects their anxiety to the disciples in Mark 4.',
    fullNarrationScript:
      'The storm does not mean Jesus has left you. In Mark 4, Jesus was in the boat with His disciples.',
    estimatedRuntimeSec: 85,
    scriptureReferences: [
      {
        id: 'r1',
        book: 'Mark',
        chapter: 4,
        verseRange: '35-41',
        displayReference: 'Mark 4:35-41',
        translation: 'WEB',
        contentType: 'faithful_paraphrase',
        quoteOrParaphrase: 'Jesus spoke to the wind and the sea, and there was great calm.',
        contextExplanation: 'Crossing the Sea of Galilee.',
        narrativeRelevance: 'Christ’s presence in the storm.',
        verificationStatus: 'paraphrase',
      },
    ],
  });

  assert.equal(good.overallPassed, true);
  assert.equal(good.warnings.length, 0);

  const cliche = auditStoryTheology({
    title: 'Be Unstoppable',
    openingHook: 'NEVER GIVE UP.',
    centralMessage: 'Believe in yourself and everything happens for a reason.',
    biblicalFoundationSummary: 'Generic positivity.',
    historicalContext: '',
    storySummary: 'Self-help.',
    fullNarrationScript: 'Just keep going because you are unstoppable.',
    estimatedRuntimeSec: 60,
    scriptureReferences: [],
  });

  assert.equal(cliche.overallPassed, false);
  assert.ok(cliche.warnings.length >= 3);
});
