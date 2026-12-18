/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultDemoProject } from './defaultDemoProject';
import { FPS, validateTimelineContinuity } from '../engine/timeline';

test('default Mark 4 demo project meets 85s duration, 10 scenes, and Christ-centered checks', () => {
  const demo = createDefaultDemoProject();
  assert.equal(demo.scenes.length, 10);
  assert.equal(demo.totalDurationSec, 85);
  assert.equal(demo.totalFrames, 85 * FPS);

  const report = validateTimelineContinuity(demo.scenes, 60);
  assert.equal(report.valid, true);
  assert.equal(report.errors.length, 0);
  assert.equal(report.warnings.length, 0);

  assert.equal(demo.story.theologicalValidation.overallPassed, true);
  assert.ok(demo.story.scriptureReferences.some((r) => r.book === 'Mark' && r.chapter === 4));
});
