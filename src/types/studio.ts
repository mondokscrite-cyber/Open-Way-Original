/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type AspectRatio = '16:9' | '9:16' | '1:1';

export type ExportResolution =
  | '1920x1080'
  | '1080x1920'
  | '1080x1080'
  | '3840x2160'
  | '2160x3840';

export type VisualStylePresetId =
  | 'reference_monochrome'
  | 'cinematic_biblical'
  | 'minimalist_symbolic'
  | 'documentary_visual'
  | 'hybrid_storytelling'
  | 'historical_biblical'
  | 'typography_driven';

export type StoryFormatId =
  | 'modern_gospel_connection'
  | 'direct_biblical'
  | 'parable_modern'
  | 'challenging_question'
  | 'contrast_story'
  | 'personal_transformation'
  | 'scripture_reflection'
  | 'christian_life_lesson';

export type AudienceType =
  | 'General Christian audience'
  | 'Young adults'
  | 'Teenagers'
  | 'New believers'
  | 'Mature Christians'
  | 'General social-media audience';

export type StoryTone =
  | 'Emotional'
  | 'Reflective'
  | 'Inspirational'
  | 'Serious'
  | 'Convicting'
  | 'Hopeful'
  | 'Peaceful'
  | 'Dramatic'
  | 'Educational'
  | 'Documentary';

export type VoicePersonality =
  | 'warm'
  | 'deep'
  | 'reflective'
  | 'calm'
  | 'documentary'
  | 'inspirational'
  | 'serious'
  | 'compassionate'
  | 'warm_reflective'
  | 'deep_authoritative'
  | 'calm_pastoral'
  | 'emotionally_expressive'
  | 'intimate_storytelling';

export type GeminiTtsModel = 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';

export type DeliveryInstructionId =
  | 'natural_storytelling'
  | 'reverent'
  | 'clear_pronunciation'
  | 'appropriate_pauses'
  | 'no_theatrical_exaggeration'
  | 'no_robotic_delivery';

export type GeminiTtsVoice = 'Charon' | 'Kore' | 'Puck' | 'Fenrir' | 'Zephyr';

export type MusicMood =
  | 'reflective_piano'
  | 'gentle_ambient'
  | 'hopeful_cinematic'
  | 'solemn_orchestral'
  | 'subtle_tension'
  | 'emotional_strings'
  | 'inspirational_instrumental'
  | 'peaceful_atmosphere';

export type CharacterPose =
  | 'standing'
  | 'walking'
  | 'running'
  | 'kneeling'
  | 'sitting'
  | 'looking_upward'
  | 'looking_downward'
  | 'reaching'
  | 'falling'
  | 'rising'
  | 'praying'
  | 'carrying'
  | 'climbing'
  | 'reaching_other'
  | 'looking_at_jesus'
  | 'following_path';

export type CharacterType = 'ordinary' | 'jesus' | 'disciple' | 'giant' | 'crowd_member';

export type ShotType =
  | 'statement'
  | 'symbol_construction'
  | 'character_comparison'
  | 'scale_contrast'
  | 'pathway'
  | 'biblical_event'
  | 'scripture_emphasis'
  | 'emotional_reflection'
  | 'transformation'
  | 'final_cross';

export type VisualMetaphorId =
  | 'none'
  | 'cross_rays'
  | 'storm_waves'
  | 'boat_sea'
  | 'question_rings'
  | 'staircase'
  | 'mountain_flag'
  | 'giant_silhouette'
  | 'bills_past_due'
  | 'receipt_paid'
  | 'broken_chains'
  | 'closed_box'
  | 'open_door_light'
  | 'narrow_path'
  | 'crossroads'
  | 'cracked_heart_restored'
  | 'lamp_darkness'
  | 'growing_seed_tree'
  | 'balance_scale'
  | 'pray_work_divider'
  | 'empty_tomb'
  | 'spotlight_beam'
  | 'water_walk_ripple'
  | 'clock_time';

export type CameraMovement =
  | 'static'
  | 'slow_push_in'
  | 'slow_pull_back'
  | 'horizontal_track_right'
  | 'horizontal_track_left'
  | 'vertical_track_up'
  | 'subtle_parallax'
  | 'focus_object'
  | 'wide_to_medium';

export type TransitionType = 'cut' | 'crossfade' | 'dip_to_black' | 'push_left' | 'light_dissolve';

export type TextAnimationStyle =
  | 'fade_rise'
  | 'scale_in'
  | 'word_by_word'
  | 'line_by_line'
  | 'underline_emphasis'
  | 'glow_reveal'
  | 'masked_wipe';

export type CompositionLayout =
  | 'centered_statement'
  | 'top_headline_center_symbol'
  | 'split_screen'
  | 'left_text_right_symbol'
  | 'scale_comparison'
  | 'full_frame_symbol'
  | 'reflection_minimal';

export type SfxCueId =
  | 'none'
  | 'soft_wind'
  | 'distant_storm'
  | 'water_waves'
  | 'gentle_impact'
  | 'soft_whoosh'
  | 'light_chime'
  | 'low_rumble'
  | 'object_place'
  | 'chain_break'
  | 'door_open'
  | 'footsteps'
  | 'rising_tone';

export type ScriptureContentType =
  | 'direct_quotation'
  | 'faithful_paraphrase'
  | 'historical_context'
  | 'original_narration'
  | 'creative_dialogue';

export type ScriptureVerificationStatus =
  | 'verified'
  | 'reference_verified_wording_unverified'
  | 'paraphrase'
  | 'needs_review'
  | 'rejected';

export interface ScriptureReference {
  id: string;
  book: string;
  chapter: number;
  verseRange: string;
  displayReference: string;
  translation: string;
  contentType: ScriptureContentType;
  quoteOrParaphrase: string;
  contextExplanation: string;
  narrativeRelevance: string;
  verificationStatus: ScriptureVerificationStatus;
  verificationNote?: string;
}

export interface TheologicalChecklistItem {
  id: string;
  question: string;
  passed: boolean;
  notes: string;
}

export interface TheologicalValidation {
  overallPassed: boolean;
  christCenteredScore: number;
  checklist: TheologicalChecklistItem[];
  warnings: string[];
  disputedInterpretationFlag: boolean;
}

export interface StoryBrief {
  concept: string;
  centralLifeLesson: string;
  biblicalPassage: string;
  translation: string;
  audience: AudienceType;
  tones: StoryTone[];
  format: StoryFormatId;
  targetDurationSec: number;
  aspectRatio: AspectRatio;
  visualStyle: VisualStylePresetId;
  voiceoverEnabled: boolean;
  voicePersonality: VoicePersonality;
  ttsVoice: GeminiTtsVoice;
  ttsModel?: GeminiTtsModel;
  language?: string;
  musicMode: 'auto' | 'manual';
  musicMood: MusicMood;
  advancedNotes?: string;
}

export interface StoryDocument {
  title: string;
  openingHook: string;
  centralMessage: string;
  biblicalFoundationSummary: string;
  historicalContext: string;
  storySummary: string;
  fullNarrationScript: string;
  estimatedRuntimeSec: number;
  scriptureReferences: ScriptureReference[];
  theologicalValidation: TheologicalValidation;
}

export interface CharacterDef {
  id: string;
  type: CharacterType;
  label?: string;
  pose: CharacterPose;
  x: number; // normalized 0..1
  y: number; // normalized 0..1 (floor horizon ~0.78)
  scale: number; // multiplier around 1.0
  glow: number; // 0..1
  opacity: number; // 0..1
  facing: 'left' | 'right' | 'center';
  moveTargetX?: number;
  moveTargetY?: number;
  highlighted?: boolean;
}

export interface ObjectDef {
  id: string;
  metaphor: VisualMetaphorId;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  scale: number;
  drawProgressStart?: number; // 0..1 within scene/beat
  drawProgressEnd?: number;
  label?: string;
  secondaryLabel?: string;
  crossedOut?: boolean;
  stateVariant?: 'initial' | 'stormy' | 'calm' | 'broken' | 'restored' | 'closed' | 'open';
}

export interface VisualBeat {
  id: string;
  beatOrder: number;
  startOffsetSec: number; // relative to scene start
  durationSec: number;
  onScreenText: string;
  emphasisWords?: string[];
  subText?: string;
  textAnimation: TextAnimationStyle;
  composition: CompositionLayout;
  characters: CharacterDef[];
  objects: ObjectDef[];
  lightIntensity: number; // 0..1
  stormIntensity: number; // 0..1
  audioCue?: SfxCueId;
}

export interface Scene {
  id: string;
  sceneOrder: number;
  title: string;
  act: 1 | 2 | 3 | 4 | 5;
  shotType: ShotType;
  narrativePurpose: string;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  startFrame: number;
  endFrame: number;
  durationFrames: number;
  // Legacy & canonical separated display vs spoken fields
  narrationSegment: string;
  onScreenHeadline: string;
  bibleReference?: string;
  captionText?: string;
  narrationText?: string;
  scriptureReference?: string;
  spokenScriptureText?: string;
  narrationStyle?: string;
  voiceId?: GeminiTtsVoice;
  narrationStartOffsetSec?: number; // lead-in breathing pause inside scene
  narrationTailPauseSec?: number; // pause after spoken audio before next scene
  narrationNeedsRegeneration?: boolean;
  audioOverrunSec?: number;
  visualDescription: string;
  metaphor: VisualMetaphorId;
  cameraMovement: CameraMovement;
  transitionIn: TransitionType;
  sfxCue: SfxCueId;
  beats: VisualBeat[];
  audioClipId?: string; // optional TTS or uploaded WAV stored in IndexedDB
  audioDurationSec?: number;
}

export interface AudioAssetRecord {
  id: string; // matches IndexedDB clipId
  sceneId: string;
  filename: string;
  sourceType: 'gemini_tts' | 'uploaded' | 'recorded';
  voiceId: GeminiTtsVoice | 'custom';
  language: string;
  speechModel: GeminiTtsModel | 'custom';
  textHash: string;
  generationSettings: {
    personality: VoicePersonality;
    deliveryInstructions: DeliveryInstructionId[];
    customDeliveryNotes?: string;
    speakerMode: 'single' | 'multi';
    secondaryVoiceId?: GeminiTtsVoice;
  };
  durationSec: number;
  sampleRate: number;
  mimeType: string;
  status: 'approved' | 'stale' | 'failed';
  createdAt: string;
}

export interface NarrationVersion {
  versionId: string;
  createdAt: string;
  label: string;
  voiceId: GeminiTtsVoice;
  speechModel: GeminiTtsModel;
  language: string;
  personality: VoicePersonality;
  sceneNarrations: {
    sceneId: string;
    narrationText: string;
    spokenScriptureText?: string;
    audioClipId?: string;
    audioDurationSec?: number;
  }[];
}

export interface RenderArtifactManifest {
  artifactId: string;
  createdAt: string;
  rendererKind: 'native_canvas_ffmpeg' | 'openmontage_backend';
  filename: string;
  format: 'mp4' | 'webm';
  resolution: ExportResolution;
  fps: number;
  durationSec: number;
  sizeBytes: number;
  hasNarrationTrack: boolean;
  hasMusicTrack: boolean;
  hasSfxTrack: boolean;
  audioAssetIds: string[];
}

export interface VisualStyleConfig {
  preset: VisualStylePresetId;
  backgroundColor: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  characterDesign: 'capsule_luminous' | 'articulated_minimal' | 'robed_silhouette';
  characterScale: number; // 0.6 .. 1.5
  strokeThickness: number; // 1 .. 5
  glowIntensity: number; // 0 .. 1.5
  gridVisible: boolean;
  gridOpacity: number; // 0 .. 0.6
  gridPerspectiveStrength: number; // 0.4 .. 1.6
  particleIntensity: number; // 0 .. 1.5
  typographyScale: number; // 0.7 .. 1.4
  textTopMargin: number; // 0.08 .. 0.25 normalized
  lineAnimationSpeed: number; // 0.5 .. 2.0
  cameraMotionIntensity: number; // 0 .. 1.5
  transitionStyle: TransitionType;
  vignetteStrength: number; // 0 .. 1
}

export interface AudioTrackSetting {
  id: 'narration' | 'music' | 'ambience' | 'sfx' | 'transitions' | 'scripture';
  label: string;
  muted: boolean;
  volume: number; // 0 .. 1.2
  fadeInSec: number;
  fadeOutSec: number;
}

export interface AudioConfig {
  voiceoverEnabled: boolean;
  voicePersonality: VoicePersonality;
  ttsVoice: GeminiTtsVoice;
  ttsModel?: GeminiTtsModel;
  language?: string;
  deliveryInstructions?: DeliveryInstructionId[];
  customDeliveryNotes?: string;
  multiSpeakerEnabled?: boolean;
  secondaryTtsVoice?: GeminiTtsVoice;
  autoSyncTimelineToAudio?: boolean;
  normalizeNarration?: boolean;
  duckMusicDuringNarration?: boolean;
  narrationSpeed: number; // 0.8 .. 1.25
  trimSilence: boolean;
  musicMood: MusicMood;
  musicAutoProgression: boolean;
  masterNarrationClipId?: string; // optional single uploaded narration audio
  tracks: AudioTrackSetting[];
}

export interface ExportSettings {
  resolution: ExportResolution;
  fps: 30;
  format: 'mp4' | 'webm';
  quality: 'standard' | 'high' | 'master';
  filename: string;
}

export interface ProjectVersion {
  versionId: string;
  createdAt: string;
  label: string;
  story: StoryDocument;
  scenes: Scene[];
}

export type ProjectStatus = 'draft' | 'ready' | 'rendering' | 'completed';

export interface Project {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  status: ProjectStatus;
  brief: StoryBrief;
  story: StoryDocument;
  scenes: Scene[];
  visualStyle: VisualStyleConfig;
  audioConfig: AudioConfig;
  exportSettings: ExportSettings;
  totalDurationSec: number;
  totalFrames: number;
  versions: ProjectVersion[];
  audioManifest?: AudioAssetRecord[];
  narrationVersions?: NarrationVersion[];
  renderArtifacts?: RenderArtifactManifest[];
}
