/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Film,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { ExportResolution, Project } from '../types/studio';
import { VideoCanvas } from './VideoCanvas';
import { LiveAudioPlayer } from '../engine/audioEngine';
import {
  FPS,
  formatFramesTimecode,
  formatTimecode,
  getTimelinePositionAtFrame,
  syncScenesToAudio,
} from '../engine/timeline';
import {
  buildRenderArtifactManifest,
  getExternalAudioProviderStatus,
  getProductionEngineStatuses,
  prepareOpenMontageContractHandoff,
} from '../engine/productionEngine';
import {
  exportProjectVideo,
  type ExportProgress,
} from '../services/exportService';

interface PreviewExportViewProps {
  project: Project;
  onUpdateProject: (updated: Project) => void;
}

export function PreviewExportView({
  project,
  onUpdateProject,
}: PreviewExportViewProps) {
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportedResult, setExportedResult] = useState<{
    downloadUrl: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const audioPlayerRef = useRef<LiveAudioPlayer | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartWallRef = useRef<number>(0);
  const playStartFrameRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);

  const totalFrames = Math.max(1, project.totalFrames);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      audioPlayerRef.current?.stop();
      return;
    }

    const startAudio = async () => {
      if (!audioPlayerRef.current) audioPlayerRef.current = new LiveAudioPlayer();
      await audioPlayerRef.current.start(project, currentFrame / FPS);
    };
    void startAudio();

    playStartWallRef.current = performance.now();
    playStartFrameRef.current = currentFrame;
    let lastCommittedFrame = currentFrame;

    const tick = (now: number) => {
      const elapsedSec = (now - playStartWallRef.current) / 1000;
      const nextFrame = playStartFrameRef.current + Math.floor(elapsedSec * FPS);
      if (nextFrame >= totalFrames - 1) {
        setCurrentFrame(totalFrames - 1);
        setIsPlaying(false);
        return;
      }
      if (nextFrame !== lastCommittedFrame) {
        lastCommittedFrame = nextFrame;
        setCurrentFrame(nextFrame);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      audioPlayerRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, totalFrames]);

  useEffect(() => {
    return () => {
      audioPlayerRef.current?.stop();
      abortRef.current?.abort();
    };
  }, []);

  const handleTogglePlay = () => {
    if (!isPlaying && currentFrame >= totalFrames - 2) {
      setCurrentFrame(0);
    }
    setIsPlaying((prev) => !prev);
  };

  const handleRestart = () => {
    setIsPlaying(false);
    setCurrentFrame(0);
    setTimeout(() => setIsPlaying(true), 20);
  };

  const handleScrub = (frameVal: number) => {
    const clamped = Math.max(0, Math.min(totalFrames - 1, frameVal));
    if (isPlaying) {
      setIsPlaying(false);
    }
    setCurrentFrame(clamped);
  };

  const handleFullscreen = () => {
    if (stageRef.current?.requestFullscreen) {
      void stageRef.current.requestFullscreen();
    }
  };

  const handleStartExport = async () => {
    setIsPlaying(false);
    setExportError(null);
    setExportedResult(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await exportProjectVideo(
        project,
        (prog) => setExportProgress(prog),
        controller.signal
      );
      setExportedResult(result);
      const manifest = buildRenderArtifactManifest({
        project,
        filename: result.filename,
        sizeBytes: result.sizeBytes,
        rendererKind: 'native_canvas_ffmpeg',
      });
      onUpdateProject({
        ...project,
        status: 'completed',
        updatedAt: new Date().toISOString(),
        renderArtifacts: [manifest, ...(project.renderArtifacts || [])].slice(0, 20),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video export failed.';
      setExportError(msg);
      setExportProgress(null);
    }
  };

  const handleCancelExport = () => {
    abortRef.current?.abort();
    setExportProgress(null);
  };

  const handleFitTimelineToAudio = () => {
    const synced = syncScenesToAudio(project.scenes, {
      autoExpand: true,
      narrationSpeed: project.audioConfig.narrationSpeed,
    });
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      scenes: synced.scenes,
      totalFrames: synced.totalFrames,
      totalDurationSec: synced.totalDurationSec,
    });
  };

  const pos = getTimelinePositionAtFrame(project.scenes, currentFrame);
  const voiceClipsCount = project.scenes.filter((s) => Boolean(s.audioClipId)).length;
  const staleClipsCount = project.scenes.filter((s) => Boolean(s.narrationNeedsRegeneration)).length;
  const overrunCount = project.scenes.filter((s) => (s.audioOverrunSec ?? 0) > 0).length;
  const engines = getProductionEngineStatuses();
  const externalAudio = getExternalAudioProviderStatus(project);
  const openMontageHandoff = prepareOpenMontageContractHandoff(project);
  const audioStatusLabel =
    project.audioConfig.voiceoverEnabled &&
    (project.audioConfig.masterNarrationClipId || voiceClipsCount > 0)
      ? `Spoken Voiceover (${voiceClipsCount}/${project.scenes.length}) + Ducked Score + SFX`
      : 'Cinematic Score + Ambience + SFX Active';

  const isExporting =
    Boolean(exportProgress) &&
    exportProgress?.phase !== 'complete' &&
    exportProgress?.phase !== 'error';

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      <div className="border-b border-zinc-800/80 pb-5">
        <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
          Real-Time Playback & H.264 / AAC Production Render
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-white">
          Final Preview & Export
        </h1>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Interactive Cinema Player */}
        <section className="space-y-4 lg:col-span-8">
          <div
            ref={stageRef}
            className="relative flex min-h-[380px] flex-col items-center justify-center rounded-xl border border-zinc-800 bg-[#030405] p-3"
          >
            <VideoCanvas
              project={project}
              frame={currentFrame}
              className="max-h-[500px] w-auto max-w-full rounded"
              testId="final-preview-canvas"
            />
          </div>

          {/* Player Transport & Scrubber */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-4 space-y-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white transition-colors shrink-0"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={handleRestart}
                aria-label="Restart from beginning"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-700 text-zinc-200 hover:bg-zinc-800 shrink-0"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex-1">
                <label htmlFor="timeline-scrubber" className="sr-only">
                  Video timeline scrubber
                </label>
                <input
                  id="timeline-scrubber"
                  type="range"
                  min={0}
                  max={totalFrames - 1}
                  value={currentFrame}
                  onChange={(e) => handleScrub(parseInt(e.target.value, 10))}
                  className="w-full accent-amber-300"
                />
              </div>

              <span
                data-testid="player-timecode"
                className="text-xs font-mono-tabular text-zinc-300 whitespace-nowrap"
              >
                {formatTimecode(currentFrame / FPS)} / {formatTimecode(project.totalDurationSec)}
              </span>

              <button
                type="button"
                onClick={handleFullscreen}
                aria-label="Fullscreen preview"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-700 text-zinc-200 hover:bg-zinc-800 shrink-0"
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Active Scene & Frame Telemetry */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3 text-xs text-zinc-400">
              <div>
                <span className="text-zinc-200 font-medium">
                  Scene {pos?.scene.sceneOrder ?? 1}: {pos?.scene.title}
                </span>
                {pos?.scene.narrationSegment && (
                  <p className="mt-0.5 text-zinc-400 line-clamp-1">
                    “{pos.scene.narrationSegment}”
                  </p>
                )}
              </div>
              <span className="font-mono-tabular text-zinc-500">
                Frame {currentFrame} / {totalFrames} ({formatFramesTimecode(currentFrame, FPS)})
              </span>
            </div>
          </div>

          {/* Real Playable Exported Video Preview */}
          {exportedResult && (
            <div className="rounded-xl border border-emerald-700/60 bg-[#0F1512] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-emerald-300">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Video Export Complete
                    </h2>
                    <p className="text-xs text-zinc-400 font-mono-tabular">
                      {exportedResult.filename} · {(exportedResult.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                    </p>
                  </div>
                </div>
                <a
                  href={exportedResult.downloadUrl}
                  download={exportedResult.filename}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-300"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download Video File
                </a>
              </div>

              <video
                src={exportedResult.downloadUrl}
                controls
                className="w-full max-h-[340px] rounded-lg border border-zinc-800 bg-black"
              />
            </div>
          )}
        </section>

        {/* Right: Production Specs & Export Controls */}
        <section className="space-y-5 lg:col-span-4">
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Production Summary</h2>
            </div>

            <dl className="divide-y divide-zinc-800/80 text-xs">
              <div className="flex justify-between py-2">
                <dt className="text-zinc-400">Total Duration</dt>
                <dd className="font-mono-tabular text-zinc-100">
                  {formatTimecode(project.totalDurationSec)} ({project.totalDurationSec.toFixed(1)}s)
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-400">Frame Rate</dt>
                <dd className="font-mono-tabular text-zinc-100">30 FPS ({totalFrames} frames)</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-400">Aspect Ratio</dt>
                <dd className="font-mono-tabular text-zinc-100">{project.brief.aspectRatio}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-400">Audio Engine</dt>
                <dd className="text-right text-zinc-100">{audioStatusLabel}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-zinc-400">Speech Provider</dt>
                <dd className="text-right font-mono-tabular text-zinc-200">
                  {externalAudio.activeModel} · {externalAudio.voiceId} ({externalAudio.language})
                </dd>
              </div>
            </dl>

            {(staleClipsCount > 0 || overrunCount > 0 || (project.audioConfig.voiceoverEnabled && voiceClipsCount === 0 && !project.audioConfig.masterNarrationClipId)) && (
              <div className="rounded-lg border border-amber-700/60 bg-amber-950/30 p-3 text-xs text-amber-200 space-y-1.5">
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Narration Readiness Notice</span>
                </div>
                {voiceClipsCount === 0 && !project.audioConfig.masterNarrationClipId && (
                  <p className="text-[11px] text-amber-100/90">
                    No generated voiceover clips attached yet. Visit Audio Studio to synthesize Gemini 3.8 narration before exporting, or export score + SFX now.
                  </p>
                )}
                {staleClipsCount > 0 && (
                  <p className="text-[11px] text-amber-100/90">
                    {staleClipsCount} scene(s) have script edits since voiceover generation. Existing clips remain intact until regenerated.
                  </p>
                )}
                {overrunCount > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-amber-100/90">
                      {overrunCount} scene(s) shorter than narration audio.
                    </span>
                    <button
                      type="button"
                      onClick={handleFitTimelineToAudio}
                      className="rounded border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[11px] font-medium text-amber-100 hover:bg-amber-400/25"
                    >
                      Fit Timeline
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Production Architecture & OpenMontage Readiness */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">
                Production Engine Architecture
              </h2>
            </div>

            <div className="space-y-2 text-xs">
              {engines.map((eng) => (
                <div
                  key={eng.engineKind}
                  className="rounded-lg border border-zinc-800/80 bg-[#0A0B0E] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-zinc-100">{eng.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        eng.active
                          ? 'bg-emerald-950/70 text-emerald-300'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {eng.active ? 'Active' : 'Standby'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400 leading-relaxed">
                    {eng.engineKind === 'openmontage_backend'
                      ? openMontageHandoff.reason
                      : eng.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Export Configuration */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Export Settings</h2>

            <div>
              <label htmlFor="export-resolution" className="block text-xs text-zinc-400">
                Output Resolution
              </label>
              <select
                id="export-resolution"
                value={project.exportSettings.resolution}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    exportSettings: {
                      ...project.exportSettings,
                      resolution: e.target.value as ExportResolution,
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
              >
                {project.brief.aspectRatio === '9:16' ? (
                  <>
                    <option value="1080x1920">1080 × 1920 (Full HD Vertical)</option>
                    <option value="2160x3840">2160 × 3840 (4K Vertical)</option>
                  </>
                ) : project.brief.aspectRatio === '1:1' ? (
                  <>
                    <option value="1080x1080">1080 × 1080 (Full HD Square)</option>
                    <option value="2160x3840">2160 × 2160 (4K Square)</option>
                  </>
                ) : (
                  <>
                    <option value="1920x1080">1920 × 1080 (Full HD 1080p)</option>
                    <option value="3840x2160">3840 × 2160 (4K Ultra HD)</option>
                  </>
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="export-format" className="block text-xs text-zinc-400">
                  Container / Codec
                </label>
                <select
                  id="export-format"
                  value={project.exportSettings.format}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      exportSettings: {
                        ...project.exportSettings,
                        format: e.target.value as 'mp4' | 'webm',
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                >
                  <option value="mp4">MP4 (H.264 + AAC)</option>
                  <option value="webm">WebM (VP9 + Opus)</option>
                </select>
              </div>

              <div>
                <label htmlFor="export-quality" className="block text-xs text-zinc-400">
                  Encoding Quality
                </label>
                <select
                  id="export-quality"
                  value={project.exportSettings.quality}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      exportSettings: {
                        ...project.exportSettings,
                        quality: e.target.value as 'standard' | 'high' | 'master',
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs text-zinc-100"
                >
                  <option value="high">High (CRF 18)</option>
                  <option value="master">Master (CRF 15)</option>
                  <option value="standard">Standard (CRF 22)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="export-filename" className="block text-xs text-zinc-400">
                Output Filename
              </label>
              <input
                id="export-filename"
                type="text"
                value={project.exportSettings.filename}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    exportSettings: {
                      ...project.exportSettings,
                      filename: e.target.value,
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-[#0A0B0E] px-3 py-2 text-xs font-mono-tabular text-zinc-100"
              />
            </div>

            {exportProgress && isExporting && (
              <div className="rounded-lg border border-zinc-800 bg-[#0A0B0E] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-amber-200 font-medium">{exportProgress.message}</span>
                  <span className="font-mono-tabular text-zinc-300">
                    {exportProgress.percent}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-amber-300 transition-all duration-150"
                    style={{ width: `${exportProgress.percent}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCancelExport}
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  <XCircle className="h-3 w-3" aria-hidden="true" />
                  Cancel Render
                </button>
              </div>
            )}

            {exportError && (
              <div
                role="alert"
                className="rounded-lg border border-red-800/70 bg-red-950/40 p-3 text-xs text-red-200"
              >
                {exportError}
              </div>
            )}

            <button
              type="button"
              disabled={isExporting}
              onClick={handleStartExport}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-100 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-white disabled:opacity-60"
            >
              {isExporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Rendering Video...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  EXPORT {project.exportSettings.format.toUpperCase()} VIDEO
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
