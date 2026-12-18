/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Project, Scene, StoryBrief } from '../types/studio';

export async function generateStoryFromBrief(brief: StoryBrief): Promise<Project> {
  const res = await fetch('/api/story/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brief }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Story generation failed.');
  }
  return data.project as Project;
}

export async function reviseStorySection(
  project: Project,
  action:
    | 'regenerate_hook'
    | 'improve_narration'
    | 'adjust_tone'
    | 'strengthen_biblical'
    | 'expand_story'
    | 'shorten_story'
    | 'rewrite_conclusion',
  instruction?: string
): Promise<{
  openingHook?: string;
  centralMessage?: string;
  biblicalFoundationSummary?: string;
  historicalContext?: string;
  storySummary?: string;
  updatedSceneNarrations?: {
    sceneOrder: number;
    narrationSegment: string;
    onScreenHeadline?: string;
  }[];
}> {
  const res = await fetch('/api/story/revise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project, action, instruction }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Story revision failed.');
  }
  return data.patch;
}

export async function editSingleSceneWithAI(
  scene: Scene,
  storyContext: string,
  instruction: string
): Promise<Scene> {
  const res = await fetch('/api/storyboard/edit-scene', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scene, storyContext, instruction }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Scene edit failed.');
  }
  return data.scene as Scene;
}

export async function generateTtsAudio(
  text: string,
  voice: string,
  personality: string
): Promise<{ audioBase64: string; mimeType: string }> {
  const res = await fetch('/api/tts/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice, personality }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Voiceover generation failed.');
  }
  return data as { audioBase64: string; mimeType: string };
}
