/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Sparkles } from 'lucide-react';
import type {
  AspectRatio,
  AudienceType,
  GeminiTtsModel,
  GeminiTtsVoice,
  MusicMood,
  Project,
  StoryBrief,
  StoryFormatId,
  StoryTone,
  VisualStylePresetId,
  VoicePersonality,
} from '../types/studio';
import {
  AUDIENCES,
  MUSIC_MOODS,
  STORY_CATEGORIES,
  STORY_FORMATS,
  STORY_TONES,
  STYLE_PRESETS,
  TTS_LANGUAGES,
  TTS_MODELS,
  VOICE_PERSONALITIES,
} from '../data/assetLibrary';
import { generateStoryFromBrief } from '../services/geminiClient';

interface StoryCreatorViewProps {
  onProjectCreated: (project: Project) => void;
  onCancel: () => void;
}

export function StoryCreatorView({ onProjectCreated, onCancel }: StoryCreatorViewProps) {
  const [concept, setConcept] = useState('');
  const [centralLifeLesson, setCentralLifeLesson] = useState('');
  const [biblicalPassage, setBiblicalPassage] = useState('');
  const [translation, setTranslation] = useState('WEB');
  const [audience, setAudience] = useState<AudienceType>('General Christian audience');
  const [tones, setTones] = useState<StoryTone[]>(['Reflective', 'Hopeful']);
  const [format, setFormat] = useState<StoryFormatId>('modern_gospel_connection');
  const [durationPreset, setDurationPreset] = useState<'60' | '75' | '90' | '120' | 'custom'>('90');
  const [customDuration, setCustomDuration] = useState(105);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [visualStyle, setVisualStyle] = useState<VisualStylePresetId>('reference_monochrome');
  const [voiceoverEnabled, setVoiceoverEnabled] = useState(true);
  const [voicePersonality, setVoicePersonality] = useState<VoicePersonality>('warm');
  const [ttsVoice, setTtsVoice] = useState<GeminiTtsVoice>('Charon');
  const [ttsModel, setTtsModel] = useState<GeminiTtsModel>('gemini-3.8-flash-tts');
  const [language, setLanguage] = useState<string>('en-US');
  const [musicMode, setMusicMode] = useState<'auto' | 'manual'>('auto');
  const [musicMood, setMusicMood] = useState<MusicMood>('reflective_piano');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedNotes, setAdvancedNotes] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleTone = (t: StoryTone) => {
    setTones((prev) =>
      prev.includes(t)
        ? prev.length > 1
          ? prev.filter((item) => item !== t)
          : prev
        : [...prev, t]
    );
  };

  const applyTopicSeed = (catName: string, topic: string) => {
    setConcept(`${topic} (${catName}) — show how Jesus Christ meets a person in this struggle and transforms how they respond.`);
  };

  const targetDurationSec =
    durationPreset === 'custom'
      ? Math.max(60, customDuration)
      : parseInt(durationPreset, 10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concept.trim()) {
      setErrorMsg('Please describe the story concept before generating.');
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);

    const brief: StoryBrief = {
      concept: concept.trim(),
      centralLifeLesson: centralLifeLesson.trim(),
      biblicalPassage: biblicalPassage.trim(),
      translation,
      audience,
      tones,
      format,
      targetDurationSec,
      aspectRatio,
      visualStyle,
      voiceoverEnabled,
      voicePersonality,
      ttsVoice,
      ttsModel,
      language,
      musicMode,
      musicMood,
      advancedNotes: advancedNotes.trim() || undefined,
    };

    try {
      const project = await generateStoryFromBrief(brief);
      onProjectCreated(project);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate story. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex items-start justify-between gap-4 border-b border-zinc-800/80 pb-6">
        <div>
          <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
            Guided Production Brief
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Create a Christ-Centered Story
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Define the human struggle, Gospel truth, narrative format, and visual style. The studio
            validates Biblical integrity before building the storyboard.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 shrink-0"
        >
          Back to Projects
        </button>
      </div>

      {/* Category Topic Inspiration Bar */}
      <section className="mt-6">
        <p className="text-xs font-medium text-zinc-400">
          Quick Story Seeds (click to pre-fill concept)
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {STORY_CATEGORIES.slice(0, 6).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => applyTopicSeed(cat.name, cat.topics[0])}
              className="rounded-md border border-zinc-800 bg-[#111317] px-3 py-1.5 text-xs text-zinc-300 hover:border-zinc-600 hover:text-white transition-colors"
            >
              {cat.name}: {cat.topics[0]}
            </button>
          ))}
        </div>
      </section>

      <form onSubmit={handleSubmit} className="mt-8 space-y-8">
        {/* Core Story Inputs */}
        <div className="grid grid-cols-1 gap-6 rounded-xl border border-zinc-800 bg-[#101216] p-6">
          <div>
            <label htmlFor="story-concept" className="block text-sm font-medium text-zinc-200">
              Story Concept <span className="text-amber-300">*</span>
            </label>
            <p className="mt-0.5 text-xs text-zinc-400">
              Describe the human experience, spiritual tension, or Gospel story you want to tell.
            </p>
            <textarea
              id="story-concept"
              rows={3}
              required
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Example: A person who struggles to forgive someone who deeply hurt them learns what Jesus taught in the parable of the unforgiving servant."
              className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-300/70 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <label htmlFor="central-lesson" className="block text-sm font-medium text-zinc-200">
                Central Life Lesson
              </label>
              <input
                id="central-lesson"
                type="text"
                value={centralLifeLesson}
                onChange={(e) => setCentralLifeLesson(e.target.value)}
                placeholder="We forgive others because Christ forgave our unpayable debt."
                className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-300/70 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label htmlFor="biblical-passage" className="block text-sm font-medium text-zinc-200">
                  Biblical Passage (Optional)
                </label>
                <input
                  id="biblical-passage"
                  type="text"
                  value={biblicalPassage}
                  onChange={(e) => setBiblicalPassage(e.target.value)}
                  placeholder="e.g. Matthew 18:21–35"
                  className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-300/70 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="bible-translation" className="block text-sm font-medium text-zinc-200">
                  Translation
                </label>
                <select
                  id="bible-translation"
                  value={translation}
                  onChange={(e) => setTranslation(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-2.5 py-2.5 text-sm text-zinc-100 focus:border-amber-300/70 focus:outline-none"
                >
                  <option value="WEB">WEB (Public)</option>
                  <option value="KJV">KJV (Public)</option>
                  <option value="ESV">ESV (Ref)</option>
                  <option value="NIV">NIV (Ref)</option>
                  <option value="CSB">CSB (Ref)</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Format, Audience & Tone */}
        <div className="grid grid-cols-1 gap-6 rounded-xl border border-zinc-800 bg-[#101216] p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <label htmlFor="narrative-format" className="block text-sm font-medium text-zinc-200">
                Narrative Format
              </label>
              <select
                id="narrative-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as StoryFormatId)}
                className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2.5 text-sm text-zinc-100 focus:border-amber-300/70 focus:outline-none"
              >
                {STORY_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-zinc-400">
                {STORY_FORMATS.find((f) => f.id === format)?.description}
              </p>
            </div>

            <div>
              <label htmlFor="target-audience" className="block text-sm font-medium text-zinc-200">
                Target Audience
              </label>
              <select
                id="target-audience"
                value={audience}
                onChange={(e) => setAudience(e.target.value as AudienceType)}
                className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2.5 text-sm text-zinc-100 focus:border-amber-300/70 focus:outline-none"
              >
                {AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-zinc-200">
              Emotional Tone (select one or more)
            </span>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {STORY_TONES.map((t) => {
                const active = tones.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTone(t)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-amber-300/70 bg-amber-300/15 text-amber-200'
                        : 'border-zinc-800 bg-[#0A0B0E] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Duration, Aspect Ratio & Visual Style */}
        <div className="grid grid-cols-1 gap-6 rounded-xl border border-zinc-800 bg-[#101216] p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <span className="block text-sm font-medium text-zinc-200">
                Target Runtime (minimum 60s)
              </span>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {(['60', '75', '90', '120', 'custom'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setDurationPreset(p)}
                    className={`rounded-md border px-3.5 py-2 text-xs font-medium font-mono-tabular transition-colors ${
                      durationPreset === p
                        ? 'border-zinc-100 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-800 bg-[#0A0B0E] text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {p === 'custom' ? 'Custom' : `${p}s`}
                  </button>
                ))}
              </div>
              {durationPreset === 'custom' && (
                <div className="mt-3 flex items-center gap-3">
                  <input
                    type="number"
                    min={60}
                    max={300}
                    value={customDuration}
                    onChange={(e) => setCustomDuration(Math.max(60, Number(e.target.value)))}
                    aria-label="Custom duration in seconds"
                    className="w-28 rounded-md border border-zinc-800 bg-[#0A0B0E] px-3 py-1.5 text-sm font-mono-tabular text-white"
                  />
                  <span className="text-xs text-zinc-400">seconds (60–300s)</span>
                </div>
              )}
            </div>

            <div>
              <span className="block text-sm font-medium text-zinc-200">Aspect Ratio</span>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: '16:9', label: '16:9 Landscape' },
                    { id: '9:16', label: '9:16 Vertical' },
                    { id: '1:1', label: '1:1 Square' },
                  ] as const
                ).map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    onClick={() => setAspectRatio(ar.id)}
                    className={`rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                      aspectRatio === ar.id
                        ? 'border-zinc-100 bg-zinc-100 text-zinc-950'
                        : 'border-zinc-800 bg-[#0A0B0E] text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {ar.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <label htmlFor="visual-style-select" className="block text-sm font-medium text-zinc-200">
                Visual Production Style
              </label>
              <select
                id="visual-style-select"
                value={visualStyle}
                onChange={(e) => setVisualStyle(e.target.value as VisualStylePresetId)}
                className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2.5 text-sm text-zinc-100 focus:border-amber-300/70 focus:outline-none"
              >
                {Object.values(STYLE_PRESETS).map((preset) => (
                  <option key={preset.config.preset} value={preset.config.preset}>
                    {preset.name}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-zinc-400">
                {STYLE_PRESETS[visualStyle].description}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="voiceover-toggle" className="block text-sm font-medium text-zinc-200">
                  Voiceover Narration
                </label>
                <select
                  id="voiceover-toggle"
                  value={voiceoverEnabled ? 'enabled' : 'disabled'}
                  onChange={(e) => setVoiceoverEnabled(e.target.value === 'enabled')}
                  className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2.5 text-sm text-zinc-100"
                >
                  <option value="enabled">Enabled</option>
                  <option value="disabled">Typography & Music Only</option>
                </select>
              </div>

              <div>
                <label htmlFor="music-mood-select" className="block text-sm font-medium text-zinc-200">
                  Music Mood
                </label>
                <select
                  id="music-mood-select"
                  value={musicMood}
                  onChange={(e) => {
                    setMusicMode('manual');
                    setMusicMood(e.target.value as MusicMood);
                  }}
                  className="mt-2 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2.5 text-sm text-zinc-100"
                >
                  {MUSIC_MOODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Optional Advanced Settings */}
          <div className="border-t border-zinc-800/80 pt-4">
            <button
              type="button"
              onClick={() => setAdvancedOpen(!advancedOpen)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200"
            >
              {advancedOpen ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
              Advanced Voice & Direction Settings
            </button>

            {advancedOpen && (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="voice-personality" className="block text-xs font-medium text-zinc-300">
                    Voice Personality
                  </label>
                  <select
                    id="voice-personality"
                    value={voicePersonality}
                    onChange={(e) => {
                      const val = e.target.value as VoicePersonality;
                      setVoicePersonality(val);
                      const found = VOICE_PERSONALITIES.find((v) => v.id === val);
                      if (found) setTtsVoice(found.defaultTtsVoice);
                    }}
                    className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  >
                    {VOICE_PERSONALITIES.map((vp) => (
                      <option key={vp.id} value={vp.id}>
                        {vp.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="creator-tts-model" className="block text-xs font-medium text-zinc-300">
                    Speech Generation Model
                  </label>
                  <select
                    id="creator-tts-model"
                    value={ttsModel}
                    onChange={(e) => setTtsModel(e.target.value as GeminiTtsModel)}
                    className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  >
                    {TTS_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.badge})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="creator-tts-language" className="block text-xs font-medium text-zinc-300">
                    Narration Language
                  </label>
                  <select
                    id="creator-tts-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  >
                    {TTS_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="advanced-notes" className="block text-xs font-medium text-zinc-300">
                    Creative Director Notes
                  </label>
                  <input
                    id="advanced-notes"
                    type="text"
                    value={advancedNotes}
                    onChange={(e) => setAdvancedNotes(e.target.value)}
                    placeholder="e.g. Emphasize quiet reflection before the turning point."
                    className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-red-800/70 bg-red-950/40 px-4 py-3 text-sm text-red-200"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-4">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-zinc-700 px-5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isGenerating}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-100 px-6 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-white disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Developing Story & Storyboard...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                GENERATE STORY
              </>
            )}
          </button>
        </div>
      </form>
    </main>
  );
}
