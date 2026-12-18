/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Copy,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  CameraMovement,
  CharacterPose,
  Project,
  Scene,
  SfxCueId,
  TransitionType,
  VisualMetaphorId,
} from '../types/studio';
import { CHARACTER_POSES, SFX_CUES, VISUAL_METAPHORS } from '../data/assetLibrary';
import {
  recalculateTimeline,
  formatTimecode,
  syncScenesToAudio,
} from '../engine/timeline';
import {
  formatScriptureReferenceForSpeech,
  getSceneNarrationText,
  getSceneScriptureRef,
} from '../engine/narration';
import { VideoCanvas } from './VideoCanvas';
import { editSingleSceneWithAI } from '../services/geminiClient';

interface StoryboardEditorViewProps {
  project: Project;
  onUpdateProject: (updated: Project) => void;
  onProceedToPreview: () => void;
}

export function StoryboardEditorView({
  project,
  onUpdateProject,
  onProceedToPreview,
}: StoryboardEditorViewProps) {
  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    project.scenes[0]?.id ?? ''
  );
  const [aiDirection, setAiDirection] = useState('');
  const [isEditingAi, setIsEditingAi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedScene =
    project.scenes.find((s) => s.id === selectedSceneId) ?? project.scenes[0];

  const commitScenes = (
    nextScenes: Scene[],
    staleClipIds?: Set<string>
  ) => {
    const { scenes, totalDurationSec, totalFrames } = recalculateTimeline(nextScenes);
    const nextManifest =
      staleClipIds && staleClipIds.size > 0
        ? (project.audioManifest || []).map((rec) =>
            staleClipIds.has(rec.id) ? { ...rec, status: 'stale' as const } : rec
          )
        : project.audioManifest;

    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      scenes,
      totalDurationSec,
      totalFrames,
      audioManifest: nextManifest,
      story: {
        ...project.story,
        estimatedRuntimeSec: totalDurationSec,
        fullNarrationScript: scenes
          .map((s) => s.narrationText ?? s.narrationSegment)
          .join(' '),
      },
    });
  };

  const updateSelectedScene = (patch: Partial<Scene>, markAudioStale = false) => {
    if (!selectedScene) return;
    const staleClipIds = new Set<string>();
    const next = project.scenes.map((s) => {
      if (s.id !== selectedScene.id) return s;
      const merged: Scene = { ...s, ...patch };
      if (markAudioStale && s.audioClipId) {
        merged.narrationNeedsRegeneration = true;
        staleClipIds.add(s.audioClipId);
      }
      return merged;
    });
    commitScenes(next, staleClipIds);
  };

  const updateSceneMetaphor = (metaphor: VisualMetaphorId) => {
    if (!selectedScene) return;
    const nextBeats = selectedScene.beats.map((b) => ({
      ...b,
      objects:
        metaphor === 'none'
          ? []
          : b.objects.length > 0
            ? b.objects.map((o, idx) => (idx === 0 ? { ...o, metaphor } : o))
            : [
                {
                  id: `${b.id}-obj`,
                  metaphor,
                  x: 0.54,
                  y: 0.62,
                  scale: 1.05,
                },
              ],
    }));
    updateSelectedScene({ metaphor, beats: nextBeats });
  };

  const updatePrimaryPose = (pose: CharacterPose) => {
    if (!selectedScene) return;
    const nextBeats = selectedScene.beats.map((b) => ({
      ...b,
      characters: b.characters.map((c, idx) => (idx === 0 ? { ...c, pose } : c)),
    }));
    updateSelectedScene({ beats: nextBeats });
  };

  const updateBeatText = (beatId: string, onScreenText: string) => {
    if (!selectedScene) return;
    const nextBeats = selectedScene.beats.map((b) =>
      b.id === beatId ? { ...b, onScreenText: onScreenText.toUpperCase() } : b
    );
    const caption = nextBeats[0]?.onScreenText || selectedScene.onScreenHeadline;
    updateSelectedScene({
      beats: nextBeats,
      onScreenHeadline: caption,
      captionText: caption,
    });
  };

  const moveScene = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= project.scenes.length) return;
    const copy = [...project.scenes];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    commitScenes(copy);
  };

  const duplicateScene = (scene: Scene) => {
    const cloneId = `scene-${Date.now()}`;
    const clone: Scene = {
      ...scene,
      id: cloneId,
      title: `${scene.title} (Copy)`,
      beats: scene.beats.map((b, i) => ({ ...b, id: `${cloneId}-b${i + 1}` })),
    };
    const idx = project.scenes.findIndex((s) => s.id === scene.id);
    const copy = [...project.scenes];
    copy.splice(idx + 1, 0, clone);
    commitScenes(copy);
    setSelectedSceneId(cloneId);
  };

  const deleteScene = (sceneId: string) => {
    if (project.scenes.length <= 1) return;
    const remaining = project.scenes.filter((s) => s.id !== sceneId);
    commitScenes(remaining);
    if (selectedSceneId === sceneId && remaining[0]) {
      setSelectedSceneId(remaining[0].id);
    }
  };

  const addNewScene = () => {
    const newId = `scene-${Date.now()}`;
    const newScene: Scene = {
      id: newId,
      sceneOrder: project.scenes.length + 1,
      title: 'New Reflection Scene',
      act: 4,
      shotType: 'emotional_reflection',
      narrativePurpose: 'Deepen the Christ-centered reflection.',
      startTimeSec: 0,
      endTimeSec: 6,
      durationSec: 6,
      startFrame: 0,
      endFrame: 180,
      durationFrames: 180,
      narrationSegment: 'Jesus walks with you through every step of uncertainty.',
      onScreenHeadline: 'JESUS WALKS WITH YOU.',
      visualDescription: 'Glowing human figure standing before an open horizon path.',
      metaphor: 'narrow_path',
      cameraMovement: 'slow_push_in',
      transitionIn: 'crossfade',
      sfxCue: 'soft_whoosh',
      beats: [
        {
          id: `${newId}-b1`,
          beatOrder: 1,
          startOffsetSec: 0,
          durationSec: 6,
          onScreenText: 'JESUS WALKS WITH YOU.',
          emphasisWords: ['JESUS'],
          textAnimation: 'fade_rise',
          composition: 'top_headline_center_symbol',
          characters: [
            {
              id: `${newId}-c1`,
              type: 'ordinary',
              pose: 'walking',
              x: 0.42,
              y: 0.77,
              scale: 1,
              glow: 0.95,
              opacity: 1,
              facing: 'right',
            },
          ],
          objects: [
            {
              id: `${newId}-o1`,
              metaphor: 'narrow_path',
              x: 0.58,
              y: 0.68,
              scale: 1.0,
            },
          ],
          lightIntensity: 0.8,
          stormIntensity: 0,
        },
      ],
    };
    commitScenes([...project.scenes, newScene]);
    setSelectedSceneId(newId);
  };

  const handleAiSceneEdit = async (customInstruction?: string) => {
    if (!selectedScene) return;
    const instruction = (customInstruction ?? aiDirection).trim();
    if (!instruction) return;

    setErrorMsg(null);
    setIsEditingAi(true);
    try {
      const revised = await editSingleSceneWithAI(
        selectedScene,
        `${project.story.title} — ${project.story.centralMessage}`,
        instruction
      );
      const staleClipIds = new Set<string>();
      const narrationChanged =
        (revised.narrationSegment || '').trim() !==
        getSceneNarrationText(selectedScene);
      if (narrationChanged && selectedScene.audioClipId) {
        staleClipIds.add(selectedScene.audioClipId);
      }
      const preservedRevised: Scene = {
        ...revised,
        audioClipId: selectedScene.audioClipId,
        audioDurationSec: selectedScene.audioDurationSec,
        voiceId: selectedScene.voiceId,
        narrationStartOffsetSec: selectedScene.narrationStartOffsetSec,
        narrationTailPauseSec: selectedScene.narrationTailPauseSec,
        narrationNeedsRegeneration:
          narrationChanged && selectedScene.audioClipId
            ? true
            : selectedScene.narrationNeedsRegeneration,
      };
      const next = project.scenes.map((s) =>
        s.id === selectedScene.id ? preservedRevised : s
      );
      commitScenes(next, staleClipIds);
      setAiDirection('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revise scene.');
    } finally {
      setIsEditingAi(false);
    }
  };

  const fitSelectedSceneToAudio = () => {
    if (!selectedScene || !selectedScene.audioDurationSec) return;
    const synced = syncScenesToAudio(
      project.scenes.map((s) => (s.id === selectedScene.id ? s : s)),
      {
        autoExpand: true,
        narrationSpeed: project.audioConfig.narrationSpeed,
      }
    );
    commitScenes(synced.scenes);
  };

  const primaryPose = selectedScene?.beats[0]?.characters[0]?.pose ?? 'standing';

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
            Timeline & Scene Choreography
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            Storyboard Editor
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400 font-mono-tabular">
            <span>{project.scenes.length} Scenes</span>
            <span aria-hidden="true">·</span>
            <span>Total Runtime {formatTimecode(project.totalDurationSec)}</span>
            <span aria-hidden="true">·</span>
            <span>{project.totalFrames} Frames (30 fps)</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={addNewScene}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Scene
          </button>
          <button
            type="button"
            onClick={onProceedToPreview}
            className="rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-white"
          >
            Preview Full Video
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Ordered Timeline List + Live Scene Inspector */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Ordered Scene List */}
        <section aria-label="Scene timeline" className="space-y-3 lg:col-span-5 max-h-[75vh] overflow-y-auto pr-1">
          {project.scenes.map((scene, idx) => {
            const isSelected = scene.id === selectedScene?.id;
            return (
              <div
                key={scene.id}
                className={`rounded-xl border p-3 transition-colors ${
                  isSelected
                    ? 'border-amber-300/70 bg-[#14171D]'
                    : 'border-zinc-800/90 bg-[#101216] hover:border-zinc-700'
                }`}
              >
                <div className="flex gap-3">
                  {/* Live Canvas Thumbnail */}
                  <button
                    type="button"
                    onClick={() => setSelectedSceneId(scene.id)}
                    aria-label={`Select Scene ${scene.sceneOrder}: ${scene.title}`}
                    className="w-32 shrink-0 overflow-hidden rounded-lg border border-zinc-800 bg-[#030405] aspect-video flex items-center justify-center"
                  >
                    <VideoCanvas
                      project={project}
                      frame={scene.startFrame + 15}
                      forceSceneId={scene.id}
                      forceSceneProgress={0.5}
                      className="h-full w-full object-contain"
                    />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 font-mono-tabular">
                      <span>
                        Scene {scene.sceneOrder} · Act {scene.act}
                      </span>
                      <span>
                        {formatTimecode(scene.startTimeSec)}–{formatTimecode(scene.endTimeSec)} (
                        {scene.durationSec.toFixed(1)}s)
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedSceneId(scene.id)}
                      className="mt-1 block w-full text-left font-display text-sm font-semibold text-zinc-100 truncate hover:text-white"
                    >
                      {scene.title}
                    </button>

                    <p className="mt-1 text-xs text-zinc-400 line-clamp-2">
                      {getSceneNarrationText(scene)}
                    </p>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[11px] text-amber-200/80 truncate max-w-[140px]">
                          {VISUAL_METAPHORS.find((m) => m.id === scene.metaphor)?.label || scene.metaphor}
                        </span>
                        {scene.audioClipId && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-mono-tabular ${
                              scene.narrationNeedsRegeneration
                                ? 'bg-amber-950/70 text-amber-200'
                                : 'bg-emerald-950/70 text-emerald-300'
                            }`}
                          >
                            {scene.narrationNeedsRegeneration
                              ? 'Audio Stale'
                              : scene.audioDurationSec
                                ? `${scene.audioDurationSec.toFixed(1)}s VO`
                                : 'VO Ready'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveScene(idx, -1)}
                          aria-label={`Move Scene ${scene.sceneOrder} up`}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === project.scenes.length - 1}
                          onClick={() => moveScene(idx, 1)}
                          aria-label={`Move Scene ${scene.sceneOrder} down`}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateScene(scene)}
                          aria-label={`Duplicate Scene ${scene.sceneOrder}`}
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={project.scenes.length <= 1}
                          onClick={() => deleteScene(scene.id)}
                          aria-label={`Delete Scene ${scene.sceneOrder}`}
                          className="rounded p-1 text-zinc-400 hover:bg-red-950/60 hover:text-red-300 disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        {/* Right: Scene Inspector & Live Preview */}
        {selectedScene && (
          <section className="space-y-5 lg:col-span-7">
            {/* Large Scene Stage */}
            <div className="overflow-hidden rounded-xl border border-zinc-800 bg-[#030405] p-3">
              <div className="mx-auto flex max-h-[340px] items-center justify-center overflow-hidden rounded-lg">
                <VideoCanvas
                  project={project}
                  frame={selectedScene.startFrame + Math.floor(selectedScene.durationFrames * 0.55)}
                  forceSceneId={selectedScene.id}
                  forceSceneProgress={0.55}
                  className="max-h-[330px] w-auto max-w-full rounded"
                  testId="storyboard-scene-preview"
                />
              </div>
            </div>

            {/* Targeted AI Scene Revision Bar */}
            <div className="rounded-xl border border-zinc-800 bg-[#101216] p-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor="scene-ai-direction" className="sr-only">
                  Targeted scene direction
                </label>
                <input
                  id="scene-ai-direction"
                  type="text"
                  value={aiDirection}
                  onChange={(e) => setAiDirection(e.target.value)}
                  placeholder='Direct AI on this scene (e.g., "Make this scene more emotional", "Replace metaphor")...'
                  className="flex-1 rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  disabled={isEditingAi || !aiDirection.trim()}
                  onClick={() => handleAiSceneEdit()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
                >
                  {isEditingAi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Revise Scene
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {[
                  'Make this scene more emotional',
                  'Give Jesus more visual prominence',
                  'Make the text less crowded',
                  'Regenerate this scene completely',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={isEditingAi}
                    onClick={() => handleAiSceneEdit(preset)}
                    className="rounded border border-zinc-800 bg-[#0A0B0E] px-2.5 py-1 text-[11px] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              {errorMsg && (
                <p role="alert" className="mt-2 text-xs text-red-300">
                  {errorMsg}
                </p>
              )}
            </div>

            {/* Granular Scene & Beat Controls */}
            <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="scene-title" className="block text-xs font-medium text-zinc-400">
                    Scene Title
                  </label>
                  <input
                    id="scene-title"
                    type="text"
                    value={selectedScene.title}
                    onChange={(e) => updateSelectedScene({ title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="scene-duration" className="block text-xs font-medium text-zinc-400">
                    Duration (seconds)
                  </label>
                  <input
                    id="scene-duration"
                    type="number"
                    min={2}
                    max={30}
                    step={0.5}
                    value={selectedScene.durationSec}
                    onChange={(e) =>
                      updateSelectedScene({
                        durationSec: Math.max(2, Number(e.target.value) || 4),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-sm font-mono-tabular text-white"
                  />
                </div>
              </div>

              {selectedScene.audioDurationSec && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                    (selectedScene.audioOverrunSec ?? 0) > 0 ||
                    (selectedScene.narrationStartOffsetSec ?? 0.35) +
                      selectedScene.audioDurationSec /
                        Math.max(0.75, project.audioConfig.narrationSpeed || 1) +
                      (selectedScene.narrationTailPauseSec ?? 0.45) >
                      selectedScene.durationSec + 0.05
                      ? 'border-amber-700/60 bg-amber-950/30 text-amber-200'
                      : 'border-zinc-800 bg-[#0A0B0E] text-zinc-300'
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono-tabular">
                    <Volume2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>
                      Audio: {selectedScene.audioDurationSec.toFixed(2)}s · Scene:{' '}
                      {selectedScene.durationSec.toFixed(1)}s
                    </span>
                    {selectedScene.narrationNeedsRegeneration && (
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Text changed — regenerate voice in Audio Studio
                      </span>
                    )}
                  </div>
                  {(selectedScene.audioOverrunSec ?? 0) > 0 ||
                  (selectedScene.narrationStartOffsetSec ?? 0.35) +
                    selectedScene.audioDurationSec /
                      Math.max(0.75, project.audioConfig.narrationSpeed || 1) +
                    (selectedScene.narrationTailPauseSec ?? 0.45) >
                    selectedScene.durationSec + 0.05 ? (
                    <button
                      type="button"
                      onClick={fitSelectedSceneToAudio}
                      className="rounded border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-400/25"
                    >
                      Fit Scene to Audio
                    </button>
                  ) : null}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="scene-narration" className="block text-xs font-medium text-zinc-400">
                    Spoken Narration Text (Preserves Approved Audio Until Regenerated)
                  </label>
                </div>
                <textarea
                  id="scene-narration"
                  rows={2}
                  value={getSceneNarrationText(selectedScene)}
                  onChange={(e) =>
                    updateSelectedScene(
                      {
                        narrationSegment: e.target.value,
                        narrationText: e.target.value,
                      },
                      true
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="scene-scripture-display" className="block text-xs font-medium text-zinc-400">
                    Displayed Scripture Reference
                  </label>
                  <input
                    id="scene-scripture-display"
                    type="text"
                    value={getSceneScriptureRef(selectedScene)}
                    onChange={(e) =>
                      updateSelectedScene({
                        bibleReference: e.target.value || undefined,
                        scriptureReference: e.target.value || undefined,
                      })
                    }
                    placeholder="e.g. MARK 4:35–41"
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="scene-spoken-scripture" className="block text-xs font-medium text-zinc-400">
                      Spoken Scripture Phrasing
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const ref = getSceneScriptureRef(selectedScene);
                        if (ref) {
                          updateSelectedScene(
                            { spokenScriptureText: formatScriptureReferenceForSpeech(ref) },
                            true
                          );
                        }
                      }}
                      className="text-[11px] text-amber-300 hover:underline"
                    >
                      Auto-format from reference
                    </button>
                  </div>
                  <input
                    id="scene-spoken-scripture"
                    type="text"
                    value={selectedScene.spokenScriptureText ?? ''}
                    onChange={(e) =>
                      updateSelectedScene(
                        { spokenScriptureText: e.target.value || undefined },
                        true
                      )
                    }
                    placeholder="e.g. Mark, chapter four, verses thirty-five through forty-one."
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="scene-narration-style" className="block text-xs font-medium text-zinc-400">
                    Scene Delivery Note
                  </label>
                  <input
                    id="scene-narration-style"
                    type="text"
                    value={selectedScene.narrationStyle ?? ''}
                    onChange={(e) =>
                      updateSelectedScene({ narrationStyle: e.target.value || undefined })
                    }
                    placeholder="e.g. quiet reverence"
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label htmlFor="scene-lead-in" className="block text-xs font-medium text-zinc-400">
                    Lead-In Pause (s)
                  </label>
                  <input
                    id="scene-lead-in"
                    type="number"
                    min={0}
                    max={3}
                    step={0.05}
                    value={selectedScene.narrationStartOffsetSec ?? 0.35}
                    onChange={(e) =>
                      updateSelectedScene({
                        narrationStartOffsetSec: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs font-mono-tabular text-zinc-100"
                  />
                </div>
                <div>
                  <label htmlFor="scene-tail-pause" className="block text-xs font-medium text-zinc-400">
                    Tail Pause (s)
                  </label>
                  <input
                    id="scene-tail-pause"
                    type="number"
                    min={0}
                    max={4}
                    step={0.05}
                    value={selectedScene.narrationTailPauseSec ?? 0.45}
                    onChange={(e) =>
                      updateSelectedScene({
                        narrationTailPauseSec: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs font-mono-tabular text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="scene-metaphor" className="block text-xs font-medium text-zinc-400">
                    Visual Metaphor
                  </label>
                  <select
                    id="scene-metaphor"
                    value={selectedScene.metaphor}
                    onChange={(e) => updateSceneMetaphor(e.target.value as VisualMetaphorId)}
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  >
                    {VISUAL_METAPHORS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.category})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="scene-pose" className="block text-xs font-medium text-zinc-400">
                    Primary Character Pose
                  </label>
                  <select
                    id="scene-pose"
                    value={primaryPose}
                    onChange={(e) => updatePrimaryPose(e.target.value as CharacterPose)}
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  >
                    {CHARACTER_POSES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="scene-camera" className="block text-xs font-medium text-zinc-400">
                    Camera Movement
                  </label>
                  <select
                    id="scene-camera"
                    value={selectedScene.cameraMovement}
                    onChange={(e) =>
                      updateSelectedScene({ cameraMovement: e.target.value as CameraMovement })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="static">Static Locked</option>
                    <option value="slow_push_in">Slow Push-In</option>
                    <option value="slow_pull_back">Slow Pull-Back</option>
                    <option value="horizontal_track_right">Track Right</option>
                    <option value="horizontal_track_left">Track Left</option>
                    <option value="focus_object">Focus Object</option>
                    <option value="wide_to_medium">Wide to Medium</option>
                    <option value="subtle_parallax">Subtle Parallax</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="scene-transition" className="block text-xs font-medium text-zinc-400">
                    Transition In
                  </label>
                  <select
                    id="scene-transition"
                    value={selectedScene.transitionIn}
                    onChange={(e) =>
                      updateSelectedScene({ transitionIn: e.target.value as TransitionType })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="crossfade">Crossfade</option>
                    <option value="dip_to_black">Dip to Black</option>
                    <option value="light_dissolve">Light Dissolve</option>
                    <option value="cut">Clean Cut</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="scene-sfx" className="block text-xs font-medium text-zinc-400">
                    Sound Effect Cue
                  </label>
                  <select
                    id="scene-sfx"
                    value={selectedScene.sfxCue}
                    onChange={(e) =>
                      updateSelectedScene({ sfxCue: e.target.value as SfxCueId })
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                  >
                    {SFX_CUES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Beat-level On-Screen Typography */}
              <div className="border-t border-zinc-800/80 pt-4 space-y-3">
                <p className="text-xs font-semibold text-zinc-300">
                  Visual Beats & Kinetic Text ({selectedScene.beats.length})
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {selectedScene.beats.map((beat) => (
                    <div
                      key={beat.id}
                      className="rounded-lg border border-zinc-800/90 bg-[#0A0B0E] p-3"
                    >
                      <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono-tabular">
                        <span>Beat {beat.beatOrder}</span>
                        <span>{beat.durationSec.toFixed(1)}s</span>
                      </div>
                      <input
                        type="text"
                        value={beat.onScreenText}
                        onChange={(e) => updateBeatText(beat.id, e.target.value)}
                        aria-label={`Beat ${beat.beatOrder} on-screen statement`}
                        className="mt-1.5 w-full rounded border border-zinc-800 bg-[#121419] px-2.5 py-1.5 text-xs font-semibold text-white"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
