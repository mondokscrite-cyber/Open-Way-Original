/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import type {
  Project,
  Scene,
  ScriptureReference,
  StoryBrief,
  StoryDocument,
  VisualBeat,
} from './src/types/studio';
import { recalculateTimeline } from './src/engine/timeline';
import { auditStoryTheology, validateScriptureReference } from './src/engine/scripture';
import { STYLE_PRESETS, VOICE_PERSONALITIES } from './src/data/assetLibrary';

const PORT = 3000;

// Shared Gemini client for text & structured storytelling
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for TTS voiceover generation
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ExportSession {
  id: string;
  dir: string;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  format: 'mp4' | 'webm';
  quality: 'standard' | 'high' | 'master';
  filename: string;
  outputPath?: string;
  createdAt: number;
}

const exportSessions = new Map<string, ExportSession>();

// Cleanup stale export directories older than 30 minutes
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, session] of exportSessions.entries()) {
    if (session.createdAt < cutoff) {
      fs.rmSync(session.dir, { recursive: true, force: true });
      exportSessions.delete(id);
    }
  }
}, 5 * 60 * 1000).unref();

const STORY_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    openingHook: { type: 'string' },
    centralMessage: { type: 'string' },
    biblicalFoundationSummary: { type: 'string' },
    historicalContext: { type: 'string' },
    storySummary: { type: 'string' },
    scriptureReferences: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          book: { type: 'string' },
          chapter: { type: 'integer' },
          verseRange: { type: 'string' },
          displayReference: { type: 'string' },
          translation: { type: 'string' },
          contentType: {
            type: 'string',
            enum: ['direct_quotation', 'faithful_paraphrase', 'historical_context'],
          },
          quoteOrParaphrase: { type: 'string' },
          contextExplanation: { type: 'string' },
          narrativeRelevance: { type: 'string' },
        },
        required: [
          'book',
          'chapter',
          'verseRange',
          'displayReference',
          'translation',
          'contentType',
          'quoteOrParaphrase',
          'contextExplanation',
          'narrativeRelevance',
        ],
      },
    },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          act: { type: 'integer' },
          shotType: {
            type: 'string',
            enum: [
              'statement',
              'symbol_construction',
              'character_comparison',
              'scale_contrast',
              'pathway',
              'biblical_event',
              'scripture_emphasis',
              'emotional_reflection',
              'transformation',
              'final_cross',
            ],
          },
          narrativePurpose: { type: 'string' },
          durationSec: { type: 'number' },
          narrationSegment: { type: 'string' },
          onScreenHeadline: { type: 'string' },
          bibleReference: { type: 'string' },
          visualDescription: { type: 'string' },
          metaphor: {
            type: 'string',
            enum: [
              'none',
              'cross_rays',
              'storm_waves',
              'boat_sea',
              'question_rings',
              'staircase',
              'mountain_flag',
              'giant_silhouette',
              'bills_past_due',
              'receipt_paid',
              'broken_chains',
              'closed_box',
              'open_door_light',
              'narrow_path',
              'crossroads',
              'cracked_heart_restored',
              'lamp_darkness',
              'growing_seed_tree',
              'balance_scale',
              'pray_work_divider',
              'empty_tomb',
              'spotlight_beam',
              'water_walk_ripple',
              'clock_time',
            ],
          },
          cameraMovement: {
            type: 'string',
            enum: [
              'static',
              'slow_push_in',
              'slow_pull_back',
              'horizontal_track_right',
              'horizontal_track_left',
              'vertical_track_up',
              'subtle_parallax',
              'focus_object',
              'wide_to_medium',
            ],
          },
          transitionIn: {
            type: 'string',
            enum: ['cut', 'crossfade', 'dip_to_black', 'light_dissolve'],
          },
          sfxCue: {
            type: 'string',
            enum: [
              'none',
              'soft_wind',
              'distant_storm',
              'water_waves',
              'gentle_impact',
              'soft_whoosh',
              'light_chime',
              'low_rumble',
              'object_place',
              'chain_break',
              'door_open',
              'footsteps',
              'rising_tone',
            ],
          },
          beats: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                durationSec: { type: 'number' },
                onScreenText: { type: 'string' },
                emphasisWords: { type: 'array', items: { type: 'string' } },
                subText: { type: 'string' },
                textAnimation: {
                  type: 'string',
                  enum: [
                    'fade_rise',
                    'scale_in',
                    'word_by_word',
                    'line_by_line',
                    'underline_emphasis',
                    'glow_reveal',
                  ],
                },
                composition: {
                  type: 'string',
                  enum: [
                    'centered_statement',
                    'top_headline_center_symbol',
                    'split_screen',
                    'left_text_right_symbol',
                    'scale_comparison',
                    'full_frame_symbol',
                    'reflection_minimal',
                  ],
                },
                primaryCharacterType: {
                  type: 'string',
                  enum: ['ordinary', 'jesus', 'disciple', 'none'],
                },
                primaryCharacterPose: {
                  type: 'string',
                  enum: [
                    'standing',
                    'walking',
                    'running',
                    'kneeling',
                    'sitting',
                    'looking_upward',
                    'looking_downward',
                    'reaching',
                    'falling',
                    'rising',
                    'praying',
                    'carrying',
                    'climbing',
                    'reaching_other',
                    'looking_at_jesus',
                    'following_path',
                  ],
                },
                primaryCharacterX: { type: 'number' },
                includeJesus: { type: 'boolean' },
                jesusX: { type: 'number' },
                jesusPose: {
                  type: 'string',
                  enum: ['standing', 'sitting', 'reaching', 'looking_downward'],
                },
                metaphorX: { type: 'number' },
                metaphorY: { type: 'number' },
                metaphorScale: { type: 'number' },
                metaphorState: {
                  type: 'string',
                  enum: ['initial', 'stormy', 'calm', 'broken', 'restored', 'closed', 'open'],
                },
                lightIntensity: { type: 'number' },
                stormIntensity: { type: 'number' },
              },
              required: [
                'durationSec',
                'onScreenText',
                'textAnimation',
                'composition',
                'primaryCharacterType',
                'primaryCharacterPose',
                'primaryCharacterX',
                'includeJesus',
                'lightIntensity',
                'stormIntensity',
              ],
            },
          },
        },
        required: [
          'title',
          'act',
          'shotType',
          'narrativePurpose',
          'durationSec',
          'narrationSegment',
          'onScreenHeadline',
          'visualDescription',
          'metaphor',
          'cameraMovement',
          'transitionIn',
          'sfxCue',
          'beats',
        ],
      },
    },
  },
  required: [
    'title',
    'openingHook',
    'centralMessage',
    'biblicalFoundationSummary',
    'historicalContext',
    'storySummary',
    'scriptureReferences',
    'scenes',
  ],
};

function sanitizeGeneratedScene(raw: any, index: number): Scene {
  const sceneId = `scene-${crypto.randomBytes(4).toString('hex')}`;
  const metaphor = raw.metaphor || 'none';
  const rawBeats: any[] = Array.isArray(raw.beats) && raw.beats.length > 0 ? raw.beats : [{}];

  const beats: VisualBeat[] = rawBeats.map((rb, bIdx) => {
    const characters = [];
    const charType = rb.primaryCharacterType || 'ordinary';
    if (charType !== 'none') {
      characters.push({
        id: `${sceneId}-char-${bIdx}`,
        type: charType,
        label: charType === 'jesus' ? 'JESUS' : undefined,
        pose: rb.primaryCharacterPose || 'standing',
        x: typeof rb.primaryCharacterX === 'number' ? Math.max(0.15, Math.min(0.85, rb.primaryCharacterX)) : 0.42,
        y: metaphor === 'boat_sea' ? 0.67 : 0.77,
        scale: charType === 'disciple' ? 0.82 : 1.0,
        glow: charType === 'jesus' ? 1.15 : 0.9,
        opacity: 1,
        facing: (rb.includeJesus ? 'right' : 'center') as 'left' | 'right' | 'center',
      });
    }

    if (rb.includeJesus && charType !== 'jesus') {
      characters.push({
        id: `${sceneId}-jesus-${bIdx}`,
        type: 'jesus' as const,
        label: 'JESUS',
        pose: rb.jesusPose || 'standing',
        x: typeof rb.jesusX === 'number' ? Math.max(0.18, Math.min(0.82, rb.jesusX)) : 0.62,
        y: metaphor === 'boat_sea' ? 0.67 : 0.77,
        scale: 1.04,
        glow: 1.2,
        opacity: 1,
        facing: 'left' as const,
        highlighted: true,
      });
    }

    const objects =
      metaphor !== 'none'
        ? [
            {
              id: `${sceneId}-obj-${bIdx}`,
              metaphor,
              x: typeof rb.metaphorX === 'number' ? Math.max(0.2, Math.min(0.8, rb.metaphorX)) : 0.56,
              y: typeof rb.metaphorY === 'number' ? Math.max(0.35, Math.min(0.77, rb.metaphorY)) : 0.62,
              scale: typeof rb.metaphorScale === 'number' ? Math.max(0.6, Math.min(1.5, rb.metaphorScale)) : 1.05,
              stateVariant: rb.metaphorState || 'initial',
            },
          ]
        : [];

    return {
      id: `${sceneId}-beat-${bIdx + 1}`,
      beatOrder: bIdx + 1,
      startOffsetSec: 0,
      durationSec: Math.max(1.5, Number(rb.durationSec) || (Number(raw.durationSec) || 6) / rawBeats.length),
      onScreenText: (rb.onScreenText || raw.onScreenHeadline || '').toUpperCase(),
      emphasisWords: Array.isArray(rb.emphasisWords) ? rb.emphasisWords : [],
      subText: rb.subText || raw.bibleReference || undefined,
      textAnimation: rb.textAnimation || 'fade_rise',
      composition: rb.composition || 'top_headline_center_symbol',
      characters,
      objects,
      lightIntensity: typeof rb.lightIntensity === 'number' ? rb.lightIntensity : 0.6,
      stormIntensity: typeof rb.stormIntensity === 'number' ? rb.stormIntensity : 0.1,
    };
  });

  return {
    id: sceneId,
    sceneOrder: index + 1,
    title: raw.title || `Scene ${index + 1}`,
    act: ([1, 2, 3, 4, 5].includes(raw.act) ? raw.act : Math.min(5, Math.floor(index / 2) + 1)) as 1 | 2 | 3 | 4 | 5,
    shotType: raw.shotType || 'statement',
    narrativePurpose: raw.narrativePurpose || 'Advance the Christ-centered narrative.',
    startTimeSec: 0,
    endTimeSec: 0,
    durationSec: Math.max(3, Number(raw.durationSec) || 7),
    startFrame: 0,
    endFrame: 0,
    durationFrames: 0,
    narrationSegment: raw.narrationSegment || '',
    onScreenHeadline: (raw.onScreenHeadline || '').toUpperCase(),
    bibleReference: raw.bibleReference || undefined,
    visualDescription: raw.visualDescription || '',
    metaphor,
    cameraMovement: raw.cameraMovement || 'slow_push_in',
    transitionIn: raw.transitionIn || 'crossfade',
    sfxCue: raw.sfxCue || 'none',
    beats,
  };
}

function buildStorySystemInstruction(targetSec: number): string {
  return `You are the Creative Director, Christian Theological Researcher, and Screenwriter for "THE WAY", a Christ-centered minimalist motion-graphics storytelling studio.

NON-NEGOTIABLE CREATIVE & THEOLOGICAL REQUIREMENTS:
1. JESUS CHRIST IS CENTRAL: Every story must genuinely teach who Jesus Christ is (His teachings, compassion, authority, sacrifice, resurrection, forgiveness, or call to discipleship) and how that truth changes how we live. Never produce generic motivational self-improvement advice.
2. FORBIDDEN CLICHÉS: Never use "Never give up", "Believe in yourself", "Everything happens for a reason", "You are unstoppable", or "Just keep going". Never promise material wealth, easy prosperity, or storm-free living.
3. SCRIPTURE INTEGRITY: Never invent a verse reference or fabricate words attributed to Jesus. Always cite real canonical book, chapter, and verse range. Clearly classify each entry as 'direct_quotation', 'faithful_paraphrase', or 'historical_context'.
4. DURATION & PACING: The total duration MUST match the target (~${targetSec} seconds, minimum 60 seconds). Produce 10 to 13 scenes, each with 2 visual beats (20 to 26 beats total), so the sum of scene durations equals approximately ${targetSec} seconds.
5. VISUAL METAPHORS: Use the minimalist monochromatic motion-graphics language (pure black space, perspective grid floor, luminous simple human figures, dignified robed Jesus figure, crisp geometric symbols). Select visual metaphors that specifically illuminate the sentence being spoken. Keep onScreenText crisp, uppercase, 2 to 7 words per beat so it reads effortlessly in large typography.`;
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const msg = e?.message || 'Gemini API request failed.';
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
    };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key rejected or missing. Please verify your key in Settings > Secrets.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Gemini API rate/quota limit reached. Please retry shortly or check Settings > Secrets.',
    };
  }
  return { status: e?.status && e.status >= 400 ? e.status : 500, message: msg };
}

async function createTextInteractionWithFallback(params: {
  system_instruction: string;
  input: string;
  response_format: {
    type: 'text';
    mime_type: 'application/json';
    schema: unknown;
  };
}) {
  try {
    return await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: params.system_instruction,
      input: params.input,
      store: false,
      response_format: params.response_format,
    });
  } catch (err) {
    const e = err as { status?: number; message?: string };
    const isTransient503 =
      e?.status === 503 ||
      String(e?.message || '').includes('503') ||
      String(e?.message || '').toLowerCase().includes('high demand');
    if (!isTransient503) {
      throw err;
    }
    return await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: params.system_instruction,
      input: params.input,
      store: false,
      response_format: params.response_format,
    });
  }
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args);
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`));
    });
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '45mb' }));

  // 1. Generate complete Christ-centered Story + Storyboard via Gemini Interactions API
  app.post('/api/story/generate', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in the server environment.',
        });
      }

      const brief = req.body?.brief as StoryBrief | undefined;
      if (!brief || !brief.concept?.trim()) {
        return res.status(400).json({ error: 'Story concept is required.' });
      }

      const targetSec = Math.max(60, Number(brief.targetDurationSec) || 85);
      const prompt = `Create a complete Christ-centered motion-graphics video production from this brief:
- Story Concept: ${brief.concept}
- Central Life Lesson: ${brief.centralLifeLesson || 'Discover from the Gospel truth'}
- Requested Biblical Passage: ${brief.biblicalPassage || 'Select the most faithful Gospel or New Testament passage'}
- Translation Preference: ${brief.translation || 'WEB'}
- Target Audience: ${brief.audience}
- Tones: ${(brief.tones || ['Reflective', 'Hopeful']).join(', ')}
- Narrative Format: ${brief.format}
- Target Duration: ${targetSec} seconds (ensure sum of scene durations is ${targetSec} seconds, across 10-12 scenes)
- Aspect Ratio: ${brief.aspectRatio}
- Visual Style: ${brief.visualStyle}
${brief.advancedNotes ? `- Director Notes: ${brief.advancedNotes}` : ''}

Follow the 5-Act structure (Act 1 Hook & Human Struggle, Act 2 Biblical Foundation, Act 3 Turning Point in Christ, Act 4 Practical Life Lesson, Act 5 Final Gospel Message & Resolution).`;

      const interaction = await createTextInteractionWithFallback({
        system_instruction: buildStorySystemInstruction(targetSec),
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: STORY_RESPONSE_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Gemini returned an empty response.' });
      }

      const parsed = JSON.parse(rawText);
      const rawRefs: any[] = Array.isArray(parsed.scriptureReferences)
        ? parsed.scriptureReferences
        : [];
      const scriptureReferences: ScriptureReference[] = rawRefs.map((r, i) =>
        validateScriptureReference({
          id: `ref-${i + 1}-${crypto.randomBytes(3).toString('hex')}`,
          book: r.book || 'John',
          chapter: Number(r.chapter) || 1,
          verseRange: String(r.verseRange || '1'),
          displayReference: r.displayReference || `${r.book} ${r.chapter}:${r.verseRange}`,
          translation: r.translation || brief.translation || 'WEB',
          contentType: r.contentType || 'faithful_paraphrase',
          quoteOrParaphrase: r.quoteOrParaphrase || '',
          contextExplanation: r.contextExplanation || '',
          narrativeRelevance: r.narrativeRelevance || '',
          verificationStatus:
            r.contentType === 'direct_quotation'
              ? 'reference_verified_wording_unverified'
              : 'paraphrase',
        })
      );

      const rawScenes: any[] = Array.isArray(parsed.scenes) ? parsed.scenes : [];
      const sanitized = rawScenes.map((s, idx) => sanitizeGeneratedScene(s, idx));
      const { scenes, totalDurationSec, totalFrames } = recalculateTimeline(sanitized);

      const fullNarrationScript = scenes.map((s) => s.narrationSegment).join(' ');
      const storyBase = {
        title: (parsed.title || 'UNTITLED CHRIST-CENTERED STORY').toUpperCase(),
        openingHook: (parsed.openingHook || scenes[0]?.onScreenHeadline || '').toUpperCase(),
        centralMessage: parsed.centralMessage || brief.centralLifeLesson,
        biblicalFoundationSummary: parsed.biblicalFoundationSummary || brief.biblicalPassage || '',
        historicalContext: parsed.historicalContext || '',
        storySummary: parsed.storySummary || '',
        fullNarrationScript,
        estimatedRuntimeSec: totalDurationSec,
        scriptureReferences,
      };

      const theologicalValidation = auditStoryTheology(storyBase);
      const story: StoryDocument = { ...storyBase, theologicalValidation };

      const stylePreset =
        STYLE_PRESETS[brief.visualStyle]?.config ?? STYLE_PRESETS.reference_monochrome.config;

      const resolution =
        brief.aspectRatio === '9:16'
          ? '1080x1920'
          : brief.aspectRatio === '1:1'
            ? '1080x1080'
            : '1920x1080';

      const now = new Date().toISOString();
      const project: Project = {
        id: `proj-${crypto.randomBytes(5).toString('hex')}`,
        title: story.title,
        createdAt: now,
        updatedAt: now,
        status: 'draft',
        brief,
        story,
        scenes,
        visualStyle: { ...stylePreset },
        audioConfig: {
          voiceoverEnabled: brief.voiceoverEnabled,
          voicePersonality: brief.voicePersonality,
          ttsVoice: brief.ttsVoice,
          narrationSpeed: 1.0,
          trimSilence: true,
          musicMood: brief.musicMood,
          musicAutoProgression: true,
          tracks: [
            { id: 'narration', label: 'Narration Voice', muted: false, volume: 1.0, fadeInSec: 0.1, fadeOutSec: 0.3 },
            { id: 'music', label: 'Background Score', muted: false, volume: 0.42, fadeInSec: 1.5, fadeOutSec: 3.0 },
            { id: 'ambience', label: 'Atmospheric Ambience', muted: false, volume: 0.28, fadeInSec: 1.0, fadeOutSec: 2.0 },
            { id: 'sfx', label: 'Sound Effects', muted: false, volume: 0.55, fadeInSec: 0, fadeOutSec: 0.2 },
            { id: 'transitions', label: 'Transition Cues', muted: false, volume: 0.45, fadeInSec: 0, fadeOutSec: 0.1 },
            { id: 'scripture', label: 'Scripture Accent', muted: false, volume: 0.75, fadeInSec: 0.1, fadeOutSec: 0.3 },
          ],
        },
        exportSettings: {
          resolution,
          fps: 30,
          format: 'mp4',
          quality: 'high',
          filename: `${story.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.mp4`,
        },
        totalDurationSec,
        totalFrames,
        versions: [
          {
            versionId: `v1-${crypto.randomBytes(3).toString('hex')}`,
            createdAt: now,
            label: 'Initial AI Production Draft',
            story,
            scenes,
          },
        ],
      };

      return res.json({ project });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 2. Targeted Story Section Revision (Hook, Narration, Biblical Context, Conclusion, etc.)
  app.post('/api/story/revise', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const { project, action, instruction } = req.body as {
        project: Project;
        action: string;
        instruction?: string;
      };

      const prompt = `Revise ONLY the requested aspect of this Christ-centered story while preserving everything else that already works.
Revision Action: ${action}
Additional Instruction: ${instruction || 'None'}

Current Story:
Title: ${project.story.title}
Opening Hook: ${project.story.openingHook}
Central Message: ${project.story.centralMessage}
Biblical Foundation: ${project.story.biblicalFoundationSummary}
Historical Context: ${project.story.historicalContext}
Story Summary: ${project.story.storySummary}
Scene Narrations:
${project.scenes.map((s) => `[Scene ${s.sceneOrder}: ${s.title}] ${s.narrationSegment}`).join('\n')}

Return JSON with only the updated fields (openingHook, centralMessage, biblicalFoundationSummary, historicalContext, storySummary, and updatedSceneNarrations array matching sceneOrder).`;

      const interaction = await createTextInteractionWithFallback({
        system_instruction:
          'You are a thoughtful Christian story editor. Maintain Biblical accuracy, avoid motivational clichés, and only revise what the action requests.',
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              openingHook: { type: 'string' },
              centralMessage: { type: 'string' },
              biblicalFoundationSummary: { type: 'string' },
              historicalContext: { type: 'string' },
              storySummary: { type: 'string' },
              updatedSceneNarrations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    sceneOrder: { type: 'integer' },
                    narrationSegment: { type: 'string' },
                    onScreenHeadline: { type: 'string' },
                  },
                  required: ['sceneOrder', 'narrationSegment'],
                },
              },
            },
          },
        },
      });

      const patch = JSON.parse(interaction.output_text || '{}');
      return res.json({ patch });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 3. Targeted Single-Scene Revision / Regeneration
  app.post('/api/storyboard/edit-scene', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const { scene, storyContext, instruction } = req.body as {
        scene: Scene;
        storyContext: string;
        instruction: string;
      };

      const prompt = `Revise this single storyboard scene according to the user's direction while keeping it faithful to the overall Christ-centered story.
Story Context: ${storyContext}
User Direction: ${instruction}
Current Scene JSON:
${JSON.stringify({
  title: scene.title,
  act: scene.act,
  shotType: scene.shotType,
  narrativePurpose: scene.narrativePurpose,
  durationSec: scene.durationSec,
  narrationSegment: scene.narrationSegment,
  onScreenHeadline: scene.onScreenHeadline,
  bibleReference: scene.bibleReference,
  visualDescription: scene.visualDescription,
  metaphor: scene.metaphor,
  cameraMovement: scene.cameraMovement,
  transitionIn: scene.transitionIn,
  sfxCue: scene.sfxCue,
})}`;

      const interaction = await createTextInteractionWithFallback({
        system_instruction: buildStorySystemInstruction(80),
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: STORY_RESPONSE_SCHEMA.properties.scenes.items,
        },
      });

      const updatedRaw = JSON.parse(interaction.output_text || '{}');
      const updatedScene = sanitizeGeneratedScene(updatedRaw, scene.sceneOrder - 1);
      updatedScene.id = scene.id;
      return res.json({ scene: updatedScene });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 4. Real Gemini TTS Voiceover Generation (`gemini-3.8-flash-lite-tts` on v1beta)
  app.post('/api/tts/generate', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const { text, voice, personality } = req.body as {
        text: string;
        voice?: string;
        personality?: string;
      };
      if (!text?.trim()) {
        return res.status(400).json({ error: 'Narration text is required for TTS.' });
      }

      const persona = VOICE_PERSONALITIES.find((v) => v.id === personality);
      const stylePrompt =
        persona?.direction || 'Warm, reflective, unhurried Christian storyteller.';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.trim(),
            annotations: [
              {
                type: 'speech_metadata',
                style: stylePrompt,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: (voice as 'Charon' | 'Kore' | 'Puck' | 'Fenrir' | 'Zephyr') || 'Charon',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: 'TTS provider returned no audio output.' });
      }

      return res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 5. Real Video Export Pipeline (Frame Capture + Mixed Audio WAV -> FFmpeg H.264/AAC MP4)
  app.post('/api/export/init', (req, res) => {
    const { width, height, fps, totalFrames, format, quality, filename } = req.body || {};
    const id = crypto.randomBytes(8).toString('hex');
    const dir = path.join(os.tmpdir(), `the_way_export_${id}`);
    fs.mkdirSync(dir, { recursive: true });

    const session: ExportSession = {
      id,
      dir,
      width: Number(width) || 1920,
      height: Number(height) || 1080,
      fps: Number(fps) || 30,
      totalFrames: Number(totalFrames) || 1800,
      format: format === 'webm' ? 'webm' : 'mp4',
      quality: quality === 'master' || quality === 'standard' ? quality : 'high',
      filename: String(filename || 'the-way-story.mp4').replace(/[^a-zA-Z0-9._-]/g, '-'),
      createdAt: Date.now(),
    };
    exportSessions.set(id, session);
    return res.json({ sessionId: id });
  });

  app.post('/api/export/:id/audio', (req, res) => {
    const session = exportSessions.get(req.params.id);
    if (!session) return res.status(404).json({ error: 'Export session not found.' });
    const { audioBase64 } = req.body || {};
    if (!audioBase64) return res.status(400).json({ error: 'Missing audio payload.' });
    fs.writeFileSync(path.join(session.dir, 'audio.wav'), Buffer.from(audioBase64, 'base64'));
    return res.json({ ok: true });
  });

  app.post('/api/export/:id/frames', (req, res) => {
    const session = exportSessions.get(req.params.id);
    if (!session) return res.status(404).json({ error: 'Export session not found.' });
    const frames = req.body?.frames as { index: number; data: string }[] | undefined;
    if (!Array.isArray(frames)) return res.status(400).json({ error: 'Invalid frames array.' });

    for (const f of frames) {
      const name = `frame_${String(f.index).padStart(6, '0')}.jpg`;
      fs.writeFileSync(path.join(session.dir, name), Buffer.from(f.data, 'base64'));
    }
    return res.json({ ok: true, count: frames.length });
  });

  app.post('/api/export/:id/finalize', async (req, res) => {
    const session = exportSessions.get(req.params.id);
    if (!session) return res.status(404).json({ error: 'Export session not found.' });

    const outExt = session.format === 'webm' ? 'webm' : 'mp4';
    const baseName = session.filename.replace(/\.(mp4|webm)$/i, '');
    const finalName = `${baseName}.${outExt}`;
    const outputPath = path.join(session.dir, finalName);
    const framePattern = path.join(session.dir, 'frame_%06d.jpg');
    const audioPath = path.join(session.dir, 'audio.wav');
    const hasAudio = fs.existsSync(audioPath);

    const crf = session.quality === 'master' ? '15' : session.quality === 'high' ? '18' : '22';

    try {
      const args: string[] = [
        '-y',
        '-framerate',
        String(session.fps),
        '-i',
        framePattern,
      ];

      if (hasAudio) {
        args.push('-i', audioPath);
      }

      if (outExt === 'mp4') {
        args.push(
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          crf,
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart'
        );
        if (hasAudio) {
          args.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
        }
      } else {
        args.push('-c:v', 'libvpx-vp9', '-crf', '28', '-b:v', '0');
        if (hasAudio) {
          args.push('-c:a', 'libopus', '-b:a', '160k', '-shortest');
        }
      }

      args.push(outputPath);

      await runFfmpeg(args);
      const stat = fs.statSync(outputPath);
      session.outputPath = outputPath;

      return res.json({
        downloadUrl: `/api/export/download/${session.id}`,
        filename: finalName,
        mimeType: outExt === 'mp4' ? 'video/mp4' : 'video/webm',
        sizeBytes: stat.size,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'FFmpeg encoding failed.',
      });
    }
  });

  app.get('/api/export/download/:id', (req, res) => {
    const session = exportSessions.get(req.params.id);
    if (!session || !session.outputPath || !fs.existsSync(session.outputPath)) {
      return res.status(404).json({ error: 'Exported video file not found or expired.' });
    }
    res.download(session.outputPath, path.basename(session.outputPath));
  });

  // Mount Vite middleware in development, static dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`THE WAY Studio running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
