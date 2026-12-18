/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  History,
  Loader2,
  RefreshCw,
  Save,
} from 'lucide-react';
import type { Project, ScriptureReference } from '../types/studio';
import { auditStoryTheology, validateScriptureReference } from '../engine/scripture';
import { reviseStorySection } from '../services/geminiClient';
import { formatTimecode } from '../engine/timeline';

interface StoryReviewViewProps {
  project: Project;
  onUpdateProject: (updated: Project) => void;
  onProceedToStoryboard: () => void;
}

export function StoryReviewView({
  project,
  onUpdateProject,
  onProceedToStoryboard,
}: StoryReviewViewProps) {
  const [revisingAction, setRevisingAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [versionLabel, setVersionLabel] = useState('');
  const [showVersions, setShowVersions] = useState(false);

  const updateStoryField = (
    field:
      | 'title'
      | 'openingHook'
      | 'centralMessage'
      | 'biblicalFoundationSummary'
      | 'historicalContext'
      | 'storySummary'
      | 'fullNarrationScript',
    value: string
  ) => {
    const nextStoryBase = {
      ...project.story,
      [field]: value,
    };
    const theologicalValidation = auditStoryTheology(nextStoryBase);

    const scriptChanged =
      field === 'fullNarrationScript' &&
      value.trim() !== project.story.fullNarrationScript.trim();

    const nextScenes = scriptChanged
      ? project.scenes.map((scene) =>
          scene.audioClipId ? { ...scene, narrationNeedsRegeneration: true } : scene
        )
      : project.scenes;

    const nextManifest = scriptChanged
      ? (project.audioManifest || []).map((rec) =>
          rec.status === 'approved' ? { ...rec, status: 'stale' as const } : rec
        )
      : project.audioManifest;

    onUpdateProject({
      ...project,
      title: field === 'title' ? value : project.title,
      updatedAt: new Date().toISOString(),
      story: {
        ...nextStoryBase,
        theologicalValidation,
      },
      scenes: nextScenes,
      audioManifest: nextManifest,
    });
  };

  const updateScriptureRef = (idx: number, patch: Partial<ScriptureReference>) => {
    const updatedRefs = project.story.scriptureReferences.map((ref, i) =>
      i === idx ? validateScriptureReference({ ...ref, ...patch }) : ref
    );
    const nextStoryBase = { ...project.story, scriptureReferences: updatedRefs };
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      story: {
        ...nextStoryBase,
        theologicalValidation: auditStoryTheology(nextStoryBase),
      },
    });
  };

  const handleAiRevise = async (
    action:
      | 'regenerate_hook'
      | 'improve_narration'
      | 'adjust_tone'
      | 'strengthen_biblical'
      | 'expand_story'
      | 'shorten_story'
      | 'rewrite_conclusion'
  ) => {
    setErrorMsg(null);
    setRevisingAction(action);
    try {
      const patch = await reviseStorySection(project, action);

      const staleClipIds = new Set<string>();
      const updatedScenes = project.scenes.map((scene) => {
        const match = patch.updatedSceneNarrations?.find(
          (u) => u.sceneOrder === scene.sceneOrder
        );
        if (!match) return scene;
        const nextNarration = match.narrationSegment || scene.narrationSegment;
        const nextCaption = match.onScreenHeadline
          ? match.onScreenHeadline.toUpperCase()
          : scene.onScreenHeadline;
        const narrationChanged =
          nextNarration.trim() !== (scene.narrationText ?? scene.narrationSegment).trim();
        if (narrationChanged && scene.audioClipId) {
          staleClipIds.add(scene.audioClipId);
        }
        return {
          ...scene,
          narrationSegment: nextNarration,
          narrationText: nextNarration,
          onScreenHeadline: nextCaption,
          captionText: nextCaption,
          narrationNeedsRegeneration:
            narrationChanged && scene.audioClipId ? true : scene.narrationNeedsRegeneration,
        };
      });

      const nextManifest = (project.audioManifest || []).map((rec) =>
        staleClipIds.has(rec.id) ? { ...rec, status: 'stale' as const } : rec
      );

      const nextStoryBase = {
        ...project.story,
        openingHook: patch.openingHook ? patch.openingHook.toUpperCase() : project.story.openingHook,
        centralMessage: patch.centralMessage || project.story.centralMessage,
        biblicalFoundationSummary:
          patch.biblicalFoundationSummary || project.story.biblicalFoundationSummary,
        historicalContext: patch.historicalContext || project.story.historicalContext,
        storySummary: patch.storySummary || project.story.storySummary,
        fullNarrationScript: updatedScenes
          .map((s) => s.narrationText ?? s.narrationSegment)
          .join(' '),
      };

      onUpdateProject({
        ...project,
        updatedAt: new Date().toISOString(),
        story: {
          ...nextStoryBase,
          theologicalValidation: auditStoryTheology(nextStoryBase),
        },
        scenes: updatedScenes,
        audioManifest: nextManifest,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Revision request failed.');
    } finally {
      setRevisingAction(null);
    }
  };

  const saveVersionSnapshot = () => {
    const label = versionLabel.trim() || `Snapshot ${project.versions.length + 1}`;
    const nextVersion = {
      versionId: `v-${Date.now()}`,
      createdAt: new Date().toISOString(),
      label,
      story: project.story,
      scenes: project.scenes,
    };
    onUpdateProject({
      ...project,
      versions: [nextVersion, ...project.versions],
    });
    setVersionLabel('');
  };

  const restoreVersion = (versionId: string) => {
    const found = project.versions.find((v) => v.versionId === versionId);
    if (!found) return;
    onUpdateProject({
      ...project,
      title: found.story.title,
      story: found.story,
      scenes: found.scenes,
      updatedAt: new Date().toISOString(),
    });
    setShowVersions(false);
  };

  const validation = project.story.theologicalValidation;
  const passedChecks = validation.checklist.filter((c) => c.passed).length;

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
            Story Development & Biblical Review
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            {project.story.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono-tabular">
            <span>Est. Runtime {formatTimecode(project.totalDurationSec)}</span>
            <span aria-hidden="true">·</span>
            <span>{project.scenes.length} Scenes</span>
            <span aria-hidden="true">·</span>
            <span>
              {passedChecks} of {validation.checklist.length} Theological Checks Passed
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVersions(!showVersions)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Versions ({project.versions.length})
          </button>
          <button
            type="button"
            onClick={onProceedToStoryboard}
            className="rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-white"
          >
            Continue to Storyboard
          </button>
        </div>
      </div>

      {/* Version History Drawer */}
      {showVersions && (
        <section className="mt-6 rounded-xl border border-zinc-800 bg-[#101216] p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-semibold text-white">Saved Draft Versions</h2>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                placeholder="Version label..."
                aria-label="Version snapshot label"
                className="rounded-md border border-zinc-800 bg-[#0A0B0E] px-3 py-1.5 text-xs text-zinc-100"
              />
              <button
                type="button"
                onClick={saveVersionSnapshot}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save Snapshot
              </button>
            </div>
          </div>
          <div className="mt-4 divide-y divide-zinc-800/80">
            {project.versions.map((v) => (
              <div key={v.versionId} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <span className="font-medium text-zinc-200">{v.label}</span>
                  <span className="ml-3 text-zinc-500 font-mono-tabular">
                    {new Date(v.createdAt).toLocaleString()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => restoreVersion(v.versionId)}
                  className="rounded border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Targeted AI Revision Toolbar */}
      <section className="mt-6 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-medium text-zinc-400">Targeted AI Revisions:</span>
        {(
          [
            { id: 'regenerate_hook', label: 'Regenerate Hook' },
            { id: 'improve_narration', label: 'Improve Narration' },
            { id: 'adjust_tone', label: 'Deepen Emotional Tone' },
            { id: 'strengthen_biblical', label: 'Strengthen Biblical Connection' },
            { id: 'expand_story', label: 'Expand Story' },
            { id: 'shorten_story', label: 'Tighten Pacing' },
            { id: 'rewrite_conclusion', label: 'Rewrite Conclusion' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={Boolean(revisingAction)}
            onClick={() => handleAiRevise(item.id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-[#111317] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-600 hover:text-white disabled:opacity-50"
          >
            {revisingAction === item.id ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3 w-3 text-zinc-400" aria-hidden="true" />
            )}
            {item.label}
          </button>
        ))}
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-800/70 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          {errorMsg}
        </div>
      )}

      {/* Two-Column Editorial Workspace */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Editable Story & Script */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-6 space-y-5">
            <div>
              <label htmlFor="review-title" className="block text-xs font-medium text-zinc-400">
                Production Title
              </label>
              <input
                id="review-title"
                type="text"
                value={project.story.title}
                onChange={(e) => updateStoryField('title', e.target.value.toUpperCase())}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2 text-sm font-semibold text-white"
              />
            </div>

            <div>
              <label htmlFor="review-hook" className="block text-xs font-medium text-zinc-400">
                Opening Hook (First 3–5 Seconds)
              </label>
              <input
                id="review-hook"
                type="text"
                value={project.story.openingHook}
                onChange={(e) => updateStoryField('openingHook', e.target.value.toUpperCase())}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2 text-sm font-semibold text-amber-100"
              />
            </div>

            <div>
              <label htmlFor="review-central-msg" className="block text-xs font-medium text-zinc-400">
                Central Christ-Centered Message
              </label>
              <textarea
                id="review-central-msg"
                rows={2}
                value={project.story.centralMessage}
                onChange={(e) => updateStoryField('centralMessage', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2 text-sm text-zinc-100"
              />
            </div>

            <div>
              <label htmlFor="review-summary" className="block text-xs font-medium text-zinc-400">
                Narrative Arc Summary
              </label>
              <textarea
                id="review-summary"
                rows={3}
                value={project.story.storySummary}
                onChange={(e) => updateStoryField('storySummary', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2 text-sm text-zinc-200"
              />
            </div>

            <div>
              <label htmlFor="review-narration" className="block text-xs font-medium text-zinc-400">
                Complete Spoken Narration Script
              </label>
              <textarea
                id="review-narration"
                rows={7}
                value={project.story.fullNarrationScript}
                onChange={(e) => updateStoryField('fullNarrationScript', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3.5 py-2.5 text-sm leading-relaxed text-zinc-100"
              />
            </div>
          </div>
        </div>

        {/* Right: Scripture Integrity & Theological Validation */}
        <div className="space-y-6 lg:col-span-5">
          {/* Biblical Foundation & Context */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Scripture Integrity Engine</h2>
            </div>

            <div>
              <label htmlFor="review-biblical-summary" className="block text-xs font-medium text-zinc-400">
                Biblical Foundation
              </label>
              <input
                id="review-biblical-summary"
                type="text"
                value={project.story.biblicalFoundationSummary}
                onChange={(e) => updateStoryField('biblicalFoundationSummary', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-sm text-zinc-100"
              />
            </div>

            <div>
              <label htmlFor="review-context" className="block text-xs font-medium text-zinc-400">
                Historical & Literary Context
              </label>
              <textarea
                id="review-context"
                rows={3}
                value={project.story.historicalContext}
                onChange={(e) => updateStoryField('historicalContext', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs leading-relaxed text-zinc-200"
              />
            </div>

            <div className="space-y-3 pt-2">
              {project.story.scriptureReferences.map((ref, idx) => (
                <div
                  key={ref.id}
                  className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-3.5 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-amber-200">{ref.displayReference}</span>
                    <span className="text-zinc-400">
                      {ref.translation} · {ref.verificationStatus.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed">{ref.quoteOrParaphrase}</p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label htmlFor={`ref-type-${ref.id}`} className="text-zinc-500">
                      Classification:
                    </label>
                    <select
                      id={`ref-type-${ref.id}`}
                      value={ref.contentType}
                      onChange={(e) =>
                        updateScriptureRef(idx, {
                          contentType: e.target.value as ScriptureReference['contentType'],
                        })
                      }
                      className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200"
                    >
                      <option value="direct_quotation">Direct Quotation</option>
                      <option value="faithful_paraphrase">Faithful Paraphrase</option>
                      <option value="historical_context">Historical Context</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 8-Point Christ-Centered Validation Checklist */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Christ-Centered Message Validation
              </h2>
              <span
                className={`text-xs font-medium ${
                  validation.overallPassed ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {validation.overallPassed ? 'Approved' : 'Needs Review'}
              </span>
            </div>

            {validation.warnings.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-700/60 bg-amber-950/30 p-3 text-xs text-amber-200 space-y-1">
                {validation.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}

            <ul className="mt-4 space-y-2.5">
              {validation.checklist.map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 text-xs">
                  {item.passed ? (
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <p className="font-medium text-zinc-200">{item.question}</p>
                    <p className="text-zinc-500">{item.notes}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </main>
  );
}
