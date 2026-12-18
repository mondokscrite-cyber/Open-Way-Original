/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  DeliveryInstructionId,
  GeminiTtsModel,
  GeminiTtsVoice,
  Scene,
  VoicePersonality,
} from '../types/studio';
import {
  DELIVERY_INSTRUCTIONS,
  VOICE_PERSONALITIES,
} from '../data/assetLibrary';

const ONES = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];

const TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];

export function numberToSpokenWords(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  const num = Math.floor(n);
  if (num === 0) return 'zero';
  if (num < 20) return ONES[num];
  if (num < 100) {
    const t = Math.floor(num / 10);
    const u = num % 10;
    return u === 0 ? TENS[t] : `${TENS[t]}-${ONES[u]}`;
  }
  if (num < 200) {
    const rem = num % 100;
    return rem === 0 ? 'one hundred' : `one hundred ${numberToSpokenWords(rem)}`;
  }
  return String(num);
}

/**
 * Converts a display Scripture reference such as "MARK 4:35–41" or "1 John 3:16"
 * into natural spoken phrasing while keeping display text untouched.
 */
export function formatScriptureReferenceForSpeech(ref?: string): string {
  if (!ref || !ref.trim()) return '';
  const cleaned = ref.trim().replace(/[–—]/g, '-');
  const match = cleaned.match(/^((?:[1-3]\s+)?[A-Za-z][A-Za-z\s]+?)\s+(\d+):(\d+)(?:-(\d+))?$/);
  if (!match) {
    return ref.trim();
  }

  let book = match[1].trim();
  book = book
    .replace(/^1\s+/, 'First ')
    .replace(/^2\s+/, 'Second ')
    .replace(/^3\s+/, 'Third ');
  // Title-case book nicely if uppercase like MARK
  book = book
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');

  const chapter = parseInt(match[2], 10);
  const verseStart = parseInt(match[3], 10);
  const verseEnd = match[4] ? parseInt(match[4], 10) : null;

  if (verseEnd !== null) {
    return `${book}, chapter ${numberToSpokenWords(chapter)}, verses ${numberToSpokenWords(verseStart)} through ${numberToSpokenWords(verseEnd)}.`;
  }
  return `${book}, chapter ${numberToSpokenWords(chapter)}, verse ${numberToSpokenWords(verseStart)}.`;
}

export function getSceneCaptionText(scene: Scene): string {
  return (scene.captionText ?? scene.onScreenHeadline ?? '').trim();
}

export function getSceneNarrationText(scene: Scene): string {
  return (scene.narrationText ?? scene.narrationSegment ?? '').trim();
}

export function getSceneScriptureRef(scene: Scene): string {
  return (scene.scriptureReference ?? scene.bibleReference ?? '').trim();
}

/**
 * Builds the exact spoken narration input sent to Gemini TTS for a scene.
 * Separates displayed caption/reference from spoken wording cleanly.
 */
export function buildSpokenTextForScene(scene: Scene): string {
  const narration = getSceneNarrationText(scene);
  const spokenRef = (scene.spokenScriptureText || '').trim();
  if (!spokenRef) return narration;
  if (!narration) return spokenRef;

  // Avoid repeating book name if the narration sentence already speaks the passage explicitly
  const bookToken = spokenRef.split(',')[0]?.trim().toLowerCase();
  if (bookToken && narration.toLowerCase().includes(bookToken)) {
    return narration;
  }

  return `${spokenRef} ${narration}`;
}

export function detectMultiSpeakerLines(
  text: string
): { isMultiSpeaker: boolean; lines: { speaker: string; text: string }[] } {
  const rawLines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: { speaker: string; text: string }[] = [];
  for (const line of rawLines) {
    const m = line.match(/^([A-Za-z][A-Za-z0-9\s]{1,20}):\s+(.+)$/);
    if (m) {
      parsed.push({ speaker: m[1].trim(), text: m[2].trim() });
    }
  }

  const distinctSpeakers = new Set(parsed.map((p) => p.speaker.toLowerCase()));
  if (parsed.length >= 2 && distinctSpeakers.size >= 2) {
    return { isMultiSpeaker: true, lines: parsed };
  }
  return { isMultiSpeaker: false, lines: [] };
}

export function buildDeliveryStylePrompt(params: {
  personality: VoicePersonality;
  deliveryInstructions?: DeliveryInstructionId[];
  customDeliveryNotes?: string;
  sceneNarrationStyle?: string;
}): string {
  const persona = VOICE_PERSONALITIES.find((p) => p.id === params.personality);
  const parts: string[] = [
    persona?.direction || 'Warm, reverent, natural Christian storytelling voice.',
  ];

  const instructions = params.deliveryInstructions ?? [
    'natural_storytelling',
    'reverent',
    'clear_pronunciation',
    'appropriate_pauses',
    'no_theatrical_exaggeration',
    'no_robotic_delivery',
  ];

  for (const id of instructions) {
    const found = DELIVERY_INSTRUCTIONS.find((d) => d.id === id);
    if (found) parts.push(found.promptFragment);
  }

  if (params.sceneNarrationStyle?.trim()) {
    parts.push(`Scene tone: ${params.sceneNarrationStyle.trim()}.`);
  }
  if (params.customDeliveryNotes?.trim()) {
    parts.push(params.customDeliveryNotes.trim());
  }

  return parts.join(' ');
}

export function computeNarrationTextHash(params: {
  spokenText: string;
  voiceId: GeminiTtsVoice;
  language: string;
  speechModel: GeminiTtsModel;
  personality: VoicePersonality;
  deliveryInstructions: DeliveryInstructionId[];
  customDeliveryNotes?: string;
  sceneNarrationStyle?: string;
  speakerMode: 'single' | 'multi';
  secondaryVoiceId?: GeminiTtsVoice;
}): string {
  const payload = JSON.stringify({
    t: params.spokenText.trim(),
    v: params.voiceId,
    l: params.language,
    m: params.speechModel,
    p: params.personality,
    d: [...params.deliveryInstructions].sort(),
    c: (params.customDeliveryNotes || '').trim(),
    s: (params.sceneNarrationStyle || '').trim(),
    sm: params.speakerMode,
    sv: params.speakerMode === 'multi' ? params.secondaryVoiceId || '' : '',
  });

  // Deterministic 64-bit FNV-1a dual-hash (sync, browser + Node compatible)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}
