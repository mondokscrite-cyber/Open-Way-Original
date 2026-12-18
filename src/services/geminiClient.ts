/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  DeliveryInstructionId,
  GeminiTtsModel,
  GeminiTtsVoice,
  Project,
  Scene,
  StoryBrief,
  VoicePersonality,
} from '../types/studio';
import { ensureStudioSession, getAuthHeaders } from './studioAuthClient';

async function authorizedJsonPost(url: string, body: unknown): Promise<Response> {
  await ensureStudioSession();
  return fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(body),
  });
}

export async function generateStoryFromBrief(brief: StoryBrief): Promise<Project> {
  const res = await authorizedJsonPost('/api/story/generate', { brief });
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
  const res = await authorizedJsonPost('/api/story/revise', { project, action, instruction });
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
  const res = await authorizedJsonPost('/api/storyboard/edit-scene', {
    scene,
    storyContext,
    instruction,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Scene edit failed.');
  }
  return data.scene as Scene;
}

export interface GenerateTtsRequest {
  text: string;
  voice: GeminiTtsVoice;
  personality: VoicePersonality;
  model?: GeminiTtsModel;
  language?: string;
  deliveryInstructions?: DeliveryInstructionId[];
  customDeliveryNotes?: string;
  sceneNarrationStyle?: string;
  multiSpeakerEnabled?: boolean;
  secondaryVoice?: GeminiTtsVoice;
  trimSilence?: boolean;
  normalize?: boolean;
  isPreview?: boolean;
}

export interface GenerateTtsResponse {
  audioBase64: string;
  mimeType: string;
  sampleRate: number;
  durationSec: number;
  modelUsed: GeminiTtsModel;
  wrappedFromRawPcm: boolean;
}

export async function generateTtsAudio(
  reqOrText: GenerateTtsRequest | string,
  legacyVoice?: string,
  legacyPersonality?: string
): Promise<GenerateTtsResponse> {
  const payload: GenerateTtsRequest =
    typeof reqOrText === 'string'
      ? {
          text: reqOrText,
          voice: (legacyVoice as GeminiTtsVoice) || 'Charon',
          personality: (legacyPersonality as VoicePersonality) || 'warm',
          model: 'gemini-3.8-flash-tts',
          language: 'en-US',
          trimSilence: true,
          normalize: true,
        }
      : reqOrText;

  const endpoint = payload.isPreview ? '/api/tts/preview' : '/api/tts/generate';
  const res = await authorizedJsonPost(endpoint, payload);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Voiceover generation failed.');
  }
  return data as GenerateTtsResponse;
}
