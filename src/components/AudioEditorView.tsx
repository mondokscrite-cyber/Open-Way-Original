/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Mic,
  Pause,
  Play,
  Square,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import type {
  AudioTrackSetting,
  GeminiTtsVoice,
  MusicMood,
  Project,
  VoicePersonality,
} from '../types/studio';
import { MUSIC_MOODS, VOICE_PERSONALITIES } from '../data/assetLibrary';
import { generateTtsAudio } from '../services/geminiClient';
import {
  base64ToBlob,
  loadAudioClip,
  saveAudioClip,
} from '../services/persistence';
import {
  computeAudioWaveformPeaks,
  LiveAudioPlayer,
} from '../engine/audioEngine';
import { formatTimecode } from '../engine/timeline';

interface AudioEditorViewProps {
  project: Project;
  onUpdateProject: (updated: Project) => void;
}

export function AudioEditorView({
  project,
  onUpdateProject,
}: AudioEditorViewProps) {
  const [generatingSceneId, setGeneratingSceneId] = useState<string | null>(null);
  const [generatingAll, setGeneratingAll] = useState(false);
  const [recordingSceneId, setRecordingSceneId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [waveforms, setWaveforms] = useState<Record<string, number[]>>({});
  const [isPlayingMix, setIsPlayingMix] = useState(false);

  const playerRef = useRef<LiveAudioPlayer | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const next: Record<string, number[]> = {};
      for (const scene of project.scenes) {
        if (scene.audioClipId) {
          const blob = await loadAudioClip(scene.audioClipId);
          if (blob) {
            next[scene.id] = await computeAudioWaveformPeaks(blob, 48);
          }
        }
      }
      if (mounted) setWaveforms(next);
    })();
    return () => {
      mounted = false;
      playerRef.current?.stop();
    };
  }, [project.id, project.scenes]);

  const updateAudioConfig = (patch: Partial<Project['audioConfig']>) => {
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      audioConfig: { ...project.audioConfig, ...patch },
    });
  };

  const updateTrack = (
    trackId: AudioTrackSetting['id'],
    patch: Partial<AudioTrackSetting>
  ) => {
    const nextTracks = project.audioConfig.tracks.map((t) =>
      t.id === trackId ? { ...t, ...patch } : t
    );
    updateAudioConfig({ tracks: nextTracks });
  };

  const handleGenerateSceneTts = async (sceneId: string, text: string) => {
    setErrorMsg(null);
    setGeneratingSceneId(sceneId);
    try {
      const { audioBase64, mimeType } = await generateTtsAudio(
        text,
        project.audioConfig.ttsVoice,
        project.audioConfig.voicePersonality
      );
      const blob = base64ToBlob(audioBase64, mimeType);
      const clipId = `tts-${sceneId}-${Date.now()}`;
      await saveAudioClip(clipId, blob);

      const peaks = await computeAudioWaveformPeaks(blob, 48);
      setWaveforms((prev) => ({ ...prev, [sceneId]: peaks }));

      const nextScenes = project.scenes.map((s) =>
        s.id === sceneId ? { ...s, audioClipId: clipId } : s
      );
      onUpdateProject({
        ...project,
        updatedAt: new Date().toISOString(),
        scenes: nextScenes,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'TTS generation failed.'
      );
    } finally {
      setGeneratingSceneId(null);
    }
  };

  const handleGenerateAllTts = async () => {
    setErrorMsg(null);
    setGeneratingAll(true);
    let currentProject = project;
    try {
      for (const scene of currentProject.scenes) {
        if (!scene.narrationSegment.trim()) continue;
        setGeneratingSceneId(scene.id);
        const { audioBase64, mimeType } = await generateTtsAudio(
          scene.narrationSegment,
          currentProject.audioConfig.ttsVoice,
          currentProject.audioConfig.voicePersonality
        );
        const blob = base64ToBlob(audioBase64, mimeType);
        const clipId = `tts-${scene.id}-${Date.now()}`;
        await saveAudioClip(clipId, blob);
        const peaks = await computeAudioWaveformPeaks(blob, 48);
        setWaveforms((prev) => ({ ...prev, [scene.id]: peaks }));

        currentProject = {
          ...currentProject,
          updatedAt: new Date().toISOString(),
          scenes: currentProject.scenes.map((s) =>
            s.id === scene.id ? { ...s, audioClipId: clipId } : s
          ),
        };
        onUpdateProject(currentProject);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Voiceover generation interrupted. Completed scenes were preserved.'
      );
    } finally {
      setGeneratingSceneId(null);
      setGeneratingAll(false);
    }
  };

  const handleFileUpload = async (sceneId: string | 'master', file: File) => {
    setErrorMsg(null);
    const clipId = `upload-${sceneId}-${Date.now()}`;
    await saveAudioClip(clipId, file);
    if (sceneId === 'master') {
      updateAudioConfig({ masterNarrationClipId: clipId, voiceoverEnabled: true });
    } else {
      const peaks = await computeAudioWaveformPeaks(file, 48);
      setWaveforms((prev) => ({ ...prev, [sceneId]: peaks }));
      onUpdateProject({
        ...project,
        updatedAt: new Date().toISOString(),
        scenes: project.scenes.map((s) =>
          s.id === sceneId ? { ...s, audioClipId: clipId } : s
        ),
      });
    }
  };

  const toggleRecording = async (sceneId: string) => {
    if (recordingSceneId === sceneId) {
      mediaRecorderRef.current?.stop();
      setRecordingSceneId(null);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
        const clipId = `rec-${sceneId}-${Date.now()}`;
        await saveAudioClip(clipId, blob);
        const peaks = await computeAudioWaveformPeaks(blob, 48);
        setWaveforms((prev) => ({ ...prev, [sceneId]: peaks }));
        onUpdateProject({
          ...project,
          updatedAt: new Date().toISOString(),
          scenes: project.scenes.map((s) =>
            s.id === sceneId ? { ...s, audioClipId: clipId } : s
          ),
        });
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSceneId(sceneId);
    } catch {
      setErrorMsg('Microphone permission unavailable. You can upload an audio file or generate AI voiceover.');
    }
  };

  const toggleMixPreview = async () => {
    if (isPlayingMix) {
      playerRef.current?.stop();
      setIsPlayingMix(false);
      return;
    }
    if (!playerRef.current) {
      playerRef.current = new LiveAudioPlayer();
    }
    await playerRef.current.start(project, 0);
    setIsPlayingMix(true);
  };

  const generatedClipsCount = project.scenes.filter((s) => Boolean(s.audioClipId)).length;

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
            Multi-Track Audio & Voiceover
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            Audio Studio
          </h1>
          <p className="mt-1 text-xs text-zinc-400 font-mono-tabular">
            {generatedClipsCount} of {project.scenes.length} scene voiceovers attached
            {project.audioConfig.masterNarrationClipId ? ' · Master narration track loaded' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={toggleMixPreview}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800"
          >
            {isPlayingMix ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Stop Audio Mix
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Audition Full Mix
              </>
            )}
          </button>
          <button
            type="button"
            disabled={generatingAll}
            onClick={handleGenerateAllTts}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
          >
            {generatingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Generate All Scene Voiceovers
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-800/70 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          {errorMsg}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Track Mixer & Music Settings */}
        <section className="space-y-6 lg:col-span-5">
          {/* Voice & Music Global Controls */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Voiceover & Score Direction</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="audio-voice-persona" className="block text-xs text-zinc-400">
                  Voice Personality
                </label>
                <select
                  id="audio-voice-persona"
                  value={project.audioConfig.voicePersonality}
                  onChange={(e) =>
                    updateAudioConfig({
                      voicePersonality: e.target.value as VoicePersonality,
                    })
                  }
                  className="mt-1 w-full rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-2 text-xs text-zinc-100"
                >
                  {VOICE_PERSONALITIES.map((vp) => (
                    <option key={vp.id} value={vp.id}>
                      {vp.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="audio-tts-voice" className="block text-xs text-zinc-400">
                  Narrator Voice
                </label>
                <select
                  id="audio-tts-voice"
                  value={project.audioConfig.ttsVoice}
                  onChange={(e) =>
                    updateAudioConfig({ ttsVoice: e.target.value as GeminiTtsVoice })
                  }
                  className="mt-1 w-full rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-2 text-xs text-zinc-100"
                >
                  <option value="Charon">Charon (Deep Reflective)</option>
                  <option value="Fenrir">Fenrir (Authoritative)</option>
                  <option value="Zephyr">Zephyr (Calm Pastoral)</option>
                  <option value="Kore">Kore (Expressive Warm)</option>
                  <option value="Puck">Puck (Intimate Conversational)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="audio-music-mood" className="block text-xs text-zinc-400">
                  Background Score Mood
                </label>
                <select
                  id="audio-music-mood"
                  value={project.audioConfig.musicMood}
                  onChange={(e) =>
                    updateAudioConfig({ musicMood: e.target.value as MusicMood })
                  }
                  className="mt-1 w-full rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-2 text-xs text-zinc-100"
                >
                  {MUSIC_MOODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between text-xs text-zinc-400">
                  <label htmlFor="narration-speed">Narration Speed</label>
                  <span className="font-mono-tabular">
                    {project.audioConfig.narrationSpeed.toFixed(2)}×
                  </span>
                </div>
                <input
                  id="narration-speed"
                  type="range"
                  min={0.85}
                  max={1.2}
                  step={0.05}
                  value={project.audioConfig.narrationSpeed}
                  onChange={(e) =>
                    updateAudioConfig({ narrationSpeed: parseFloat(e.target.value) })
                  }
                  className="mt-2.5 w-full accent-amber-300"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
              <span className="text-xs text-zinc-300">Upload Full Narration Track (WAV/MP3)</span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload File
                <input
                  type="file"
                  accept="audio/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileUpload('master', file);
                  }}
                />
              </label>
            </div>
          </div>

          {/* 6-Track Mixer */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">6-Track Audio Mixer</h2>
            <div className="space-y-3.5">
              {project.audioConfig.tracks.map((track) => (
                <div
                  key={track.id}
                  className="rounded-lg border border-zinc-800/80 bg-[#0A0B0E] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-200">{track.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono-tabular text-zinc-400">
                        {Math.round(track.volume * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => updateTrack(track.id, { muted: !track.muted })}
                        aria-label={`${track.muted ? 'Unmute' : 'Mute'} ${track.label}`}
                        className={`rounded p-1 ${
                          track.muted
                            ? 'bg-red-950/60 text-red-300'
                            : 'text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        {track.muted ? (
                          <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.2}
                    step={0.02}
                    value={track.volume}
                    aria-label={`${track.label} volume`}
                    onChange={(e) =>
                      updateTrack(track.id, { volume: parseFloat(e.target.value) })
                    }
                    className="mt-2 w-full accent-amber-300"
                  />
                  <div className="mt-2 grid grid-cols-2 gap-3 text-[11px] text-zinc-500">
                    <label className="flex items-center justify-between">
                      <span>Fade In (s)</span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step={0.5}
                        value={track.fadeInSec}
                        onChange={(e) =>
                          updateTrack(track.id, { fadeInSec: Number(e.target.value) || 0 })
                        }
                        className="w-14 rounded border border-zinc-800 bg-[#121419] px-1.5 py-0.5 text-right font-mono-tabular text-zinc-200"
                      />
                    </label>
                    <label className="flex items-center justify-between">
                      <span>Fade Out (s)</span>
                      <input
                        type="number"
                        min={0}
                        max={6}
                        step={0.5}
                        value={track.fadeOutSec}
                        onChange={(e) =>
                          updateTrack(track.id, { fadeOutSec: Number(e.target.value) || 0 })
                        }
                        className="w-14 rounded border border-zinc-800 bg-[#121419] px-1.5 py-0.5 text-right font-mono-tabular text-zinc-200"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Scene-by-Scene Narration Clips & Waveforms */}
        <section className="space-y-3 lg:col-span-7">
          <h2 className="text-sm font-semibold text-white">
            Scene Narration Clips & Waveforms
          </h2>
          <div className="space-y-3 max-h-[76vh] overflow-y-auto pr-1">
            {project.scenes.map((scene) => {
              const peaks = waveforms[scene.id];
              const isBusy = generatingSceneId === scene.id;
              const isRec = recordingSceneId === scene.id;

              return (
                <div
                  key={scene.id}
                  className="rounded-xl border border-zinc-800 bg-[#101216] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono-tabular text-zinc-400">
                        Scene {scene.sceneOrder} · {formatTimecode(scene.startTimeSec)}–
                        {formatTimecode(scene.endTimeSec)}
                      </span>
                      <h3 className="text-sm font-semibold text-white">{scene.title}</h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy || generatingAll}
                        onClick={() =>
                          handleGenerateSceneTts(scene.id, scene.narrationSegment)
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Wand2 className="h-3 w-3" aria-hidden="true" />
                        )}
                        {scene.audioClipId ? 'Regenerate Voice' : 'Generate Voice'}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleRecording(scene.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                          isRec
                            ? 'border-red-500 bg-red-950/60 text-red-200'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                        }`}
                      >
                        {isRec ? (
                          <>
                            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Mic className="h-3 w-3" aria-hidden="true" />
                            Record
                          </>
                        )}
                      </button>

                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800">
                        <Upload className="h-3 w-3" aria-hidden="true" />
                        Upload
                        <input
                          type="file"
                          accept="audio/*"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleFileUpload(scene.id, f);
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed">
                    “{scene.narrationSegment}”
                  </p>

                  {/* Waveform or honest status */}
                  {peaks ? (
                    <div
                      aria-label={`Waveform for Scene ${scene.sceneOrder}`}
                      className="flex h-10 items-center gap-[2px] rounded-md border border-zinc-800/80 bg-[#08090C] px-2"
                    >
                      {peaks.map((pk, idx) => (
                        <span
                          key={idx}
                          style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                          className="flex-1 rounded-sm bg-amber-300/80"
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-500">
                      Text script ready — generate AI voiceover, record, or upload WAV/MP3 for spoken narration. Music, ambience, and SFX remain active.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
