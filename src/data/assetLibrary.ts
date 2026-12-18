/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  AudienceType,
  CharacterPose,
  DeliveryInstructionId,
  GeminiTtsModel,
  GeminiTtsVoice,
  MusicMood,
  SfxCueId,
  StoryFormatId,
  StoryTone,
  VisualMetaphorId,
  VisualStyleConfig,
  VisualStylePresetId,
  VoicePersonality,
} from '../types/studio';

export const STORY_CATEGORIES = [
  {
    id: 'faith_difficult_seasons',
    name: 'Faith in Difficult Seasons',
    topics: [
      'Trusting Jesus during hardship',
      'Remaining faithful in uncertainty',
      'Understanding unanswered prayer',
      'Finding hope in Christ',
      'Learning to surrender control',
      'Trusting God’s timing',
    ],
  },
  {
    id: 'following_jesus',
    name: 'Following Jesus',
    topics: [
      'Denying oneself and taking up the cross',
      'Following Christ when it is unpopular',
      'Obedience over convenience',
      'Humility and spiritual discipline',
      'Putting Christ before worldly priorities',
    ],
  },
  {
    id: 'forgiveness_relationships',
    name: 'Forgiveness & Relationships',
    topics: [
      'Forgiving those who hurt you',
      'Loving your enemies',
      'Showing mercy and reconciliation',
      'Letting go of bitterness',
      'Following Jesus’ example of service',
    ],
  },
  {
    id: 'sin_repentance_grace',
    name: 'Sin, Repentance & Grace',
    topics: [
      'Returning to God like the prodigal son',
      'Understanding genuine repentance',
      'Receiving undeserved grace',
      'The danger of pride and hypocrisy',
      'Sincere heart vs outward appearance',
    ],
  },
  {
    id: 'purpose_perseverance',
    name: 'Purpose & Perseverance',
    topics: [
      'Discovering purpose through Christ',
      'Being faithful in small things',
      'Working with integrity',
      'Patience and stewardship',
      'Remaining humble in success',
    ],
  },
  {
    id: 'teachings_of_jesus',
    name: 'The Teachings of Jesus',
    topics: [
      'The Sermon on the Mount & Beatitudes',
      'The narrow gate and rock foundation',
      'The Good Samaritan',
      'The lost sheep & prodigal son',
      'The unforgiving servant',
      'The rich young ruler',
    ],
  },
  {
    id: 'life_of_jesus',
    name: 'The Life of Jesus',
    topics: [
      'Wilderness temptation and reliance on Scripture',
      'Calling of the disciples',
      'Calming the storm (Mark 4:35–41)',
      'Compassion for outcasts',
      'The Cross and Resurrection',
    ],
  },
  {
    id: 'modern_christian_life',
    name: 'Modern Christian Life',
    topics: [
      'Feeling spiritually distant',
      'Comparing yourself with others',
      'Caring more about approval than obedience',
      'Being faithful when nobody is watching',
      'Choosing faithfulness over convenience',
    ],
  },
];

export const STORY_FORMATS: { id: StoryFormatId; label: string; description: string }[] = [
  {
    id: 'modern_gospel_connection',
    label: 'Modern Struggle + Gospel Event',
    description: 'Opens with a relatable modern struggle, introduces a Gospel event, and applies Christ’s truth.',
  },
  {
    id: 'direct_biblical',
    label: 'Direct Biblical Storytelling',
    description: 'Tells an event from the life of Jesus or Scripture while preserving historical meaning.',
  },
  {
    id: 'parable_modern',
    label: 'Parable Explained Through Life',
    description: 'Unpacks one of Jesus’ parables and reveals how it shapes everyday decisions.',
  },
  {
    id: 'challenging_question',
    label: 'Challenging Question',
    description: 'Begins with a probing spiritual question, explores the tension, and answers from Christ.',
  },
  {
    id: 'contrast_story',
    label: 'Contrast Narrative',
    description: 'Contrasts two ways of living—fear vs faith, pride vs humility, bitterness vs mercy.',
  },
  {
    id: 'personal_transformation',
    label: 'Personal Transformation',
    description: 'Follows a person encountering the truth of Christ and changing direction.',
  },
  {
    id: 'scripture_reflection',
    label: 'Scripture Cinematic Reflection',
    description: 'Unfolds one foundational passage phrase by phrase with deliberate imagery.',
  },
  {
    id: 'christian_life_lesson',
    label: 'Christian Life Lesson',
    description: 'Connects an everyday moral or spiritual crossroads directly to Jesus’ teaching.',
  },
];

export const AUDIENCES: AudienceType[] = [
  'General Christian audience',
  'Young adults',
  'Teenagers',
  'New believers',
  'Mature Christians',
  'General social-media audience',
];

export const STORY_TONES: StoryTone[] = [
  'Reflective',
  'Emotional',
  'Hopeful',
  'Serious',
  'Convicting',
  'Peaceful',
  'Dramatic',
  'Inspirational',
  'Educational',
  'Documentary',
];

export const TTS_MODELS: {
  id: GeminiTtsModel;
  label: string;
  badge: string;
  description: string;
  costNote: string;
}[] = [
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS',
    badge: 'Preferred',
    description: 'Expressive flagship speech model supporting custom voice direction and multi-speaker dialogue.',
    costNote: 'Higher fidelity / standard Gemini 3.8 speech tier',
  },
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash-Lite TTS',
    badge: 'Cost-Efficient',
    description: 'Low-latency, cost-optimized speech generation for fast drafts and high-throughput narration.',
    costNote: 'Lower per-character quota / faster turnaround',
  },
];

export const TTS_LANGUAGES: { code: string; label: string }[] = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'es-ES', label: 'Spanish (Spain)' },
  { code: 'es-419', label: 'Spanish (Latin America)' },
  { code: 'pt-BR', label: 'Portuguese (Brazil)' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'tl-PH', label: 'Tagalog / Filipino' },
];

export const DELIVERY_INSTRUCTIONS: {
  id: DeliveryInstructionId;
  label: string;
  promptFragment: string;
}[] = [
  {
    id: 'natural_storytelling',
    label: 'Natural storytelling',
    promptFragment: 'Deliver with natural, unforced human storytelling cadence.',
  },
  {
    id: 'reverent',
    label: 'Reverent',
    promptFragment: 'Maintain a reverent, respectful demeanor worthy of Scripture and Christ.',
  },
  {
    id: 'clear_pronunciation',
    label: 'Clear pronunciation',
    promptFragment: 'Articulate Biblical names, chapter references, and key words with crisp clarity.',
  },
  {
    id: 'appropriate_pauses',
    label: 'Appropriate pauses',
    promptFragment: 'Leave thoughtful, unhurried pauses after key phrases so the listener can reflect.',
  },
  {
    id: 'no_theatrical_exaggeration',
    label: 'No unnecessary theatrical exaggeration',
    promptFragment: 'Avoid melodramatic or overacted theatrical exaggeration.',
  },
  {
    id: 'no_robotic_delivery',
    label: 'No robotic delivery',
    promptFragment: 'Avoid flat, mechanical, or robotic announcer pacing.',
  },
];

export const VOICE_PERSONALITIES: {
  id: VoicePersonality;
  label: string;
  defaultTtsVoice: GeminiTtsVoice;
  direction: string;
}[] = [
  {
    id: 'warm',
    label: 'Warm',
    defaultTtsVoice: 'Charon',
    direction: 'Warm, gentle, compassionate Christian storyteller speaking sincerely from the heart.',
  },
  {
    id: 'deep',
    label: 'Deep',
    defaultTtsVoice: 'Fenrir',
    direction: 'Deep, grounded, steady, reverent voice with quiet authority.',
  },
  {
    id: 'reflective',
    label: 'Reflective',
    defaultTtsVoice: 'Charon',
    direction: 'Thoughtful, unhurried, reflective voice inviting personal meditation.',
  },
  {
    id: 'calm',
    label: 'Calm',
    defaultTtsVoice: 'Zephyr',
    direction: 'Calm, peaceful, steady pastoral voice bringing assurance amid trouble.',
  },
  {
    id: 'documentary',
    label: 'Documentary',
    defaultTtsVoice: 'Charon',
    direction: 'Crisp, observant, grounded documentary narration with historical respect.',
  },
  {
    id: 'inspirational',
    label: 'Inspirational',
    defaultTtsVoice: 'Kore',
    direction: 'Hopeful, earnest, uplifting Christian voice rooted in truth rather than hype.',
  },
  {
    id: 'serious',
    label: 'Serious',
    defaultTtsVoice: 'Fenrir',
    direction: 'Sober, measured, respectful delivery appropriate for weighty spiritual truths.',
  },
  {
    id: 'compassionate',
    label: 'Compassionate',
    defaultTtsVoice: 'Kore',
    direction: 'Tender, empathetic, merciful pastoral voice speaking to hurting people.',
  },
  // Legacy compatibility entries
  {
    id: 'warm_reflective',
    label: 'Warm & Reflective (Classic)',
    defaultTtsVoice: 'Charon',
    direction: 'Warm, thoughtful, unhurried Christian storyteller speaking from the heart.',
  },
  {
    id: 'deep_authoritative',
    label: 'Deep & Authoritative (Classic)',
    defaultTtsVoice: 'Fenrir',
    direction: 'Deep, calm, measured, reverent voice with gravitas and clarity.',
  },
  {
    id: 'calm_pastoral',
    label: 'Calm & Pastoral (Classic)',
    defaultTtsVoice: 'Zephyr',
    direction: 'Gentle, steady, compassionate pastoral tone.',
  },
  {
    id: 'emotionally_expressive',
    label: 'Emotionally Expressive (Classic)',
    defaultTtsVoice: 'Kore',
    direction: 'Sincere, emotionally resonant storytelling with natural dynamic phrasing.',
  },
  {
    id: 'intimate_storytelling',
    label: 'Intimate Storytelling (Classic)',
    defaultTtsVoice: 'Puck',
    direction: 'Close, conversational, earnest spoken-word reflection.',
  },
];

export const MUSIC_MOODS: { id: MusicMood; label: string; description: string }[] = [
  { id: 'reflective_piano', label: 'Reflective Piano', description: 'Sparse felted piano notes with warm harmonic space.' },
  { id: 'gentle_ambient', label: 'Gentle Ambient', description: 'Airy sustained pads that leave room for spoken narration.' },
  { id: 'hopeful_cinematic', label: 'Hopeful Cinematic', description: 'Gradual ascending chords resolving in quiet assurance.' },
  { id: 'solemn_orchestral', label: 'Solemn Orchestral', description: 'Low cello-like drones and reverent string swells.' },
  { id: 'subtle_tension', label: 'Subtle Tension', description: 'Restrained minor pulses for conflict and storm scenes.' },
  { id: 'emotional_strings', label: 'Emotional Strings', description: 'Warm bowed harmonic layers for turning points.' },
  { id: 'inspirational_instrumental', label: 'Inspirational Instrumental', description: 'Uplifting open fifths and clear melodic phrasing.' },
  { id: 'peaceful_atmosphere', label: 'Peaceful Atmosphere', description: 'Still, meditative tonal wash for Scripture reflection.' },
];

export const VISUAL_METAPHORS: { id: VisualMetaphorId; label: string; category: string }[] = [
  { id: 'none', label: 'Clean Stage (Character Only)', category: 'Minimal' },
  { id: 'cross_rays', label: 'Cross with Expanding Rays', category: 'Salvation & Faith' },
  { id: 'storm_waves', label: 'Approaching Storm & Waves', category: 'Circumstances & Fear' },
  { id: 'boat_sea', label: 'Boat on Troubled Sea', category: 'Biblical & Trust' },
  { id: 'water_walk_ripple', label: 'Stepping on Water Ripples', category: 'Faith' },
  { id: 'question_rings', label: 'Question Mark & Concentric Rings', category: 'Uncertainty' },
  { id: 'staircase', label: 'Ascending Staircase', category: 'Obedience & Growth' },
  { id: 'mountain_flag', label: 'Mountain & Distant Summit', category: 'Obstacles' },
  { id: 'giant_silhouette', label: 'Towering Giant Contrast', category: 'Scale Contrast' },
  { id: 'bills_past_due', label: 'Bills & Financial Burden', category: 'Modern Struggle' },
  { id: 'receipt_paid', label: 'Receipt vs Faith', category: 'Faith Contrast' },
  { id: 'broken_chains', label: 'Breaking Chains', category: 'Freedom & Grace' },
  { id: 'closed_box', label: 'Confining Frame / Box', category: 'Limitation' },
  { id: 'open_door_light', label: 'Open Door into Light', category: 'Restoration' },
  { id: 'narrow_path', label: 'Narrow Path Ahead', category: 'Discipleship' },
  { id: 'crossroads', label: 'Dividing Crossroads', category: 'Decisions' },
  { id: 'cracked_heart_restored', label: 'Restored Heart Outline', category: 'Forgiveness' },
  { id: 'lamp_darkness', label: 'Lamp Illuminating Darkness', category: 'Scripture & Guidance' },
  { id: 'growing_seed_tree', label: 'Growing Seed / Tree', category: 'Spiritual Growth' },
  { id: 'balance_scale', label: 'Weighing Scale', category: 'Contrast' },
  { id: 'pray_work_divider', label: 'Prayer & Action Divider', category: 'Discipline' },
  { id: 'empty_tomb', label: 'Empty Tomb Silhouette', category: 'Resurrection' },
  { id: 'spotlight_beam', label: 'Overhead Light Ray', category: 'Presence of God' },
  { id: 'clock_time', label: 'Passing Clock / Waiting', category: 'Patience' },
];

export const CHARACTER_POSES: { id: CharacterPose; label: string }[] = [
  { id: 'standing', label: 'Standing' },
  { id: 'walking', label: 'Walking' },
  { id: 'running', label: 'Running' },
  { id: 'kneeling', label: 'Kneeling' },
  { id: 'praying', label: 'Praying' },
  { id: 'sitting', label: 'Sitting' },
  { id: 'looking_upward', label: 'Looking Upward' },
  { id: 'looking_downward', label: 'Looking Downward' },
  { id: 'looking_at_jesus', label: 'Looking Toward Jesus' },
  { id: 'reaching', label: 'Reaching Out' },
  { id: 'falling', label: 'Falling' },
  { id: 'rising', label: 'Rising Up' },
  { id: 'carrying', label: 'Carrying Burden' },
  { id: 'climbing', label: 'Climbing' },
  { id: 'reaching_other', label: 'Reaching for Another' },
  { id: 'following_path', label: 'Following Path' },
];

export const SFX_CUES: { id: SfxCueId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'soft_wind', label: 'Soft Atmospheric Wind' },
  { id: 'distant_storm', label: 'Distant Storm Rumble' },
  { id: 'water_waves', label: 'Subtle Water Movement' },
  { id: 'gentle_impact', label: 'Gentle Cinematic Impact' },
  { id: 'soft_whoosh', label: 'Soft Transition Whoosh' },
  { id: 'light_chime', label: 'Light Harmonic Chime' },
  { id: 'low_rumble', label: 'Low Atmospheric Rumble' },
  { id: 'object_place', label: 'Crisp Object Placement' },
  { id: 'chain_break', label: 'Breaking Chain Accent' },
  { id: 'door_open', label: 'Resonant Door Opening' },
  { id: 'footsteps', label: 'Quiet Footsteps' },
  { id: 'rising_tone', label: 'Subtle Rising Tonal Swell' },
];

export const STYLE_PRESETS: Record<
  VisualStylePresetId,
  { name: string; description: string; config: VisualStyleConfig }
> = {
  reference_monochrome: {
    name: 'Reference Monochrome Motion',
    description:
      'Pure black canvas, luminous white figures, crisp line-drawn metaphors, perspective grid, and bold uppercase typography.',
    config: {
      preset: 'reference_monochrome',
      backgroundColor: '#030405',
      primaryColor: '#F5F5F5',
      secondaryColor: '#9CA3AF',
      accentColor: '#E5E7EB',
      characterDesign: 'capsule_luminous',
      characterScale: 1.0,
      strokeThickness: 2.2,
      glowIntensity: 0.85,
      gridVisible: true,
      gridOpacity: 0.22,
      gridPerspectiveStrength: 1.0,
      particleIntensity: 0.75,
      typographyScale: 1.0,
      textTopMargin: 0.13,
      lineAnimationSpeed: 1.0,
      cameraMotionIntensity: 1.0,
      transitionStyle: 'crossfade',
      vignetteStrength: 0.65,
    },
  },
  cinematic_biblical: {
    name: 'Cinematic Biblical Illustration',
    description:
      'Warm ivory silhouettes over deep obsidian with soft golden-amber atmospheric highlights and elevated camera drift.',
    config: {
      preset: 'cinematic_biblical',
      backgroundColor: '#050507',
      primaryColor: '#F7F3EA',
      secondaryColor: '#B8AD99',
      accentColor: '#E6B86A',
      characterDesign: 'robed_silhouette',
      characterScale: 1.08,
      strokeThickness: 2.4,
      glowIntensity: 1.05,
      gridVisible: true,
      gridOpacity: 0.16,
      gridPerspectiveStrength: 1.15,
      particleIntensity: 0.95,
      typographyScale: 0.98,
      textTopMargin: 0.12,
      lineAnimationSpeed: 0.88,
      cameraMotionIntensity: 1.15,
      transitionStyle: 'light_dissolve',
      vignetteStrength: 0.8,
    },
  },
  minimalist_symbolic: {
    name: 'Minimalist Symbolic',
    description:
      'Ultra-clean vector geometry, restrained grid, razor-sharp 1.8px lines, and calm negative space.',
    config: {
      preset: 'minimalist_symbolic',
      backgroundColor: '#020203',
      primaryColor: '#FFFFFF',
      secondaryColor: '#7A808A',
      accentColor: '#D4D8DF',
      characterDesign: 'capsule_luminous',
      characterScale: 0.95,
      strokeThickness: 1.8,
      glowIntensity: 0.55,
      gridVisible: true,
      gridOpacity: 0.14,
      gridPerspectiveStrength: 0.85,
      particleIntensity: 0.4,
      typographyScale: 0.95,
      textTopMargin: 0.14,
      lineAnimationSpeed: 1.1,
      cameraMotionIntensity: 0.7,
      transitionStyle: 'crossfade',
      vignetteStrength: 0.45,
    },
  },
  documentary_visual: {
    name: 'Documentary Storytelling',
    description:
      'Measured pacing, articulated figures, crisp slate-gray spatial grid, and disciplined journalistic typography.',
    config: {
      preset: 'documentary_visual',
      backgroundColor: '#07090C',
      primaryColor: '#ECEFF4',
      secondaryColor: '#8892A0',
      accentColor: '#CBD5E1',
      characterDesign: 'articulated_minimal',
      characterScale: 1.0,
      strokeThickness: 2.0,
      glowIntensity: 0.45,
      gridVisible: true,
      gridOpacity: 0.28,
      gridPerspectiveStrength: 1.05,
      particleIntensity: 0.35,
      typographyScale: 0.92,
      textTopMargin: 0.11,
      lineAnimationSpeed: 1.05,
      cameraMotionIntensity: 0.85,
      transitionStyle: 'dip_to_black',
      vignetteStrength: 0.55,
    },
  },
  hybrid_storytelling: {
    name: 'Hybrid Motion & Illustration',
    description:
      'Combines reference-inspired modern symbols with dignified Biblical silhouettes and expressive light rays.',
    config: {
      preset: 'hybrid_storytelling',
      backgroundColor: '#040507',
      primaryColor: '#F5F5F5',
      secondaryColor: '#A1A1AA',
      accentColor: '#F3D08A',
      characterDesign: 'capsule_luminous',
      characterScale: 1.04,
      strokeThickness: 2.3,
      glowIntensity: 0.95,
      gridVisible: true,
      gridOpacity: 0.2,
      gridPerspectiveStrength: 1.0,
      particleIntensity: 0.85,
      typographyScale: 1.0,
      textTopMargin: 0.13,
      lineAnimationSpeed: 1.0,
      cameraMotionIntensity: 1.1,
      transitionStyle: 'crossfade',
      vignetteStrength: 0.7,
    },
  },
  historical_biblical: {
    name: 'Historical Biblical Narrative',
    description:
      'Robed historical silhouettes, warm parchment-white linework, subtle horizon haze, and reverent camera framing.',
    config: {
      preset: 'historical_biblical',
      backgroundColor: '#080706',
      primaryColor: '#F2ECE1',
      secondaryColor: '#A39887',
      accentColor: '#D4B475',
      characterDesign: 'robed_silhouette',
      characterScale: 1.1,
      strokeThickness: 2.2,
      glowIntensity: 0.75,
      gridVisible: true,
      gridOpacity: 0.15,
      gridPerspectiveStrength: 1.2,
      particleIntensity: 0.65,
      typographyScale: 0.94,
      textTopMargin: 0.12,
      lineAnimationSpeed: 0.85,
      cameraMotionIntensity: 0.95,
      transitionStyle: 'light_dissolve',
      vignetteStrength: 0.75,
    },
  },
  typography_driven: {
    name: 'Typography-Driven Reflection',
    description:
      'Commands attention with large kinetic statements, minimal distracting geometry, and focused symbolic anchors.',
    config: {
      preset: 'typography_driven',
      backgroundColor: '#020203',
      primaryColor: '#FFFFFF',
      secondaryColor: '#9CA3AF',
      accentColor: '#F5F5F5',
      characterDesign: 'capsule_luminous',
      characterScale: 0.88,
      strokeThickness: 2.0,
      glowIntensity: 0.9,
      gridVisible: false,
      gridOpacity: 0.08,
      gridPerspectiveStrength: 0.9,
      particleIntensity: 0.55,
      typographyScale: 1.18,
      textTopMargin: 0.16,
      lineAnimationSpeed: 1.15,
      cameraMotionIntensity: 0.65,
      transitionStyle: 'dip_to_black',
      vignetteStrength: 0.6,
    },
  },
};
