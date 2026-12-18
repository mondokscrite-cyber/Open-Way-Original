/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Download,
  FileAudio,
  Headphones,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Save,
  Square,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import type {
  AudioAssetRecord,
  AudioTrackSetting,
  DeliveryInstructionId,
  GeminiTtsModel,
  GeminiTtsVoice,
  MusicMood,
  NarrationVersion,
  Project,
  Scene,
  VoicePersonality,
} from '../types/studio';
import {
  DELIVERY_INSTRUCTIONS,
  MUSIC_MOODS,
  TTS_LANGUAGES,
  TTS_MODELS,
  VOICE_PERSONALITIES,
} from '../data/assetLibrary';
import { generateTtsAudio } from '../services/geminiClient';
import {
  base64ToBlob,
  loadAudioClip,
  saveAudioClip,
} from '../services/persistence';
import {
  fetchStudioStatus,
  type StudioSecurityStatus,
} from '../services/studioAuthClient';
import {
  computeAudioWaveformPeaks,
  LiveAudioPlayer,
  renderProjectAudioToWav,
  SingleClipAudioPlayer,
} from '../engine/audioEngine';
import {
  buildSpokenTextForScene,
  computeNarrationTextHash,
  formatScriptureReferenceForSpeech,
  getSceneCaptionText,
  getSceneNarrationText,
  getSceneScriptureRef,
} from '../engine/narration';
import {
  formatTimecode,
  recalculateTimeline,
  syncScenesToAudio,
} from '../engine/timeline';
import { OwnerAccessPanel } from './OwnerAccessPanel';

interface AudioEditorViewProps {
  project: Project;
  onUpdateProject: (updated: Project) => void;
}

const DEFAULT_DELIVERY_IDS: DeliveryInstructionId[] = [
  'natural_storytelling',
  'reverent',
  'clear_pronunciation',
  'appropriate_pauses',
  'no_theatrical_exaggeration',
  'no_robotic_delivery',
];

function measureBlobDurationSec(blob: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : null;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
  });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AudioEditorView({
  project,
  onUpdateProject,
}: AudioEditorViewProps) {
  const [generatingSceneId, setGeneratingSceneId] = useState<string | null>(null);
  const [generatingAll, setGeneratingAll] = useState(false);
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [playingSceneId, setPlayingSceneId] = useState<string | null>(null);
  const [recordingSceneId, setRecordingSceneId] = useState<string | null>(null);
  const [exportingMasterWav, setExportingMasterWav] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [waveforms, setWaveforms] = useState<Record<string, number[]>>({});
  const [isPlayingMix, setIsPlayingMix] = useState(false);
  const [studioStatus, setStudioStatus] = useState<StudioSecurityStatus | null>(null);
  const [rightTab, setRightTab] = useState<'clips' | 'manifest' | 'versions'>('clips');
  const [narrationSnapshotLabel, setNarrationSnapshotLabel] = useState('');

  const playerRef = useRef<LiveAudioPlayer | null>(null);
  const clipPlayerRef = useRef<SingleClipAudioPlayer | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const activeModel: GeminiTtsModel = project.audioConfig.ttsModel || 'gemini-3.8-flash-tts';
  const activeLanguage = project.audioConfig.language || 'en-US';
  const activeDeliveryInstructions: DeliveryInstructionId[] =
    project.audioConfig.deliveryInstructions &&
    project.audioConfig.deliveryInstructions.length > 0
      ? project.audioConfig.deliveryInstructions
      : DEFAULT_DELIVERY_IDS;

  const refreshStudioStatus = useCallback(async () => {
    try {
      const s = await fetchStudioStatus();
      setStudioStatus(s);
    } catch {
      // non-fatal status check
    }
  }, []);

  useEffect(() => {
    void refreshStudioStatus();
  }, [refreshStudioStatus]);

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
    };
  }, [project.id, project.scenes]);

  useEffect(() => {
    return () => {
      playerRef.current?.stop();
      clipPlayerRef.current?.stop();
    };
  }, []);

  const estimatedProjectChars = useMemo(
    () =>
      project.scenes.reduce(
        (sum, s) => sum + buildSpokenTextForScene(s).length,
        0
      ),
    [project.scenes]
  );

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

  const toggleDeliveryInstruction = (id: DeliveryInstructionId) => {
    const exists = activeDeliveryInstructions.includes(id);
    const next = exists
      ? activeDeliveryInstructions.filter((d) => d !== id)
      : [...activeDeliveryInstructions, id];
    updateAudioConfig({ deliveryInstructions: next });
  };

  const updateSceneSpokenFields = (
    sceneId: string,
    patch: Partial<Scene>,
    markStale = true
  ) => {
    const staleClipIds = new Set<string>();
    const nextScenes = project.scenes.map((s) => {
      if (s.id !== sceneId) return s;
      const merged: Scene = { ...s, ...patch };
      if (markStale && s.audioClipId) {
        merged.narrationNeedsRegeneration = true;
        staleClipIds.add(s.audioClipId);
      }
      return merged;
    });

    const nextManifest =
      staleClipIds.size > 0
        ? (project.audioManifest || []).map((rec) =>
            staleClipIds.has(rec.id) ? { ...rec, status: 'stale' as const } : rec
          )
        : project.audioManifest;

    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      scenes: nextScenes,
      audioManifest: nextManifest,
      story: {
        ...project.story,
        fullNarrationScript: nextScenes
          .map((s) => getSceneNarrationText(s))
          .join(' '),
      },
    });
  };

  const computeHashForScene = (
    proj: Project,
    scene: Scene,
    spokenText: string
  ): string => {
    const cfg = proj.audioConfig;
    const model: GeminiTtsModel = cfg.ttsModel || 'gemini-3.8-flash-tts';
    const voice = scene.voiceId || cfg.ttsVoice;
    const instr =
      cfg.deliveryInstructions && cfg.deliveryInstructions.length > 0
        ? cfg.deliveryInstructions
        : DEFAULT_DELIVERY_IDS;
    return computeNarrationTextHash({
      spokenText,
      voiceId: voice,
      language: cfg.language || 'en-US',
      speechModel: model,
      personality: cfg.voicePersonality,
      deliveryInstructions: instr,
      customDeliveryNotes: cfg.customDeliveryNotes,
      sceneNarrationStyle: scene.narrationStyle,
      speakerMode:
        cfg.multiSpeakerEnabled && model === 'gemini-3.8-flash-tts'
          ? 'multi'
          : 'single',
      secondaryVoiceId: cfg.secondaryTtsVoice,
    });
  };

  const upsertManifestRecord = (
    existing: AudioAssetRecord[],
    record: AudioAssetRecord
  ): AudioAssetRecord[] => {
    const withoutOldScene = existing.map((item) =>
      item.sceneId === record.sceneId && item.status === 'approved'
        ? { ...item, status: 'stale' as const }
        : item
    );
    return [record, ...withoutOldScene].slice(0, 60);
  };

  const generateForScene = async (
    baseProject: Project,
    scene: Scene
  ): Promise<{ updatedProject: Project; skipped: boolean }> => {
    const spokenText = buildSpokenTextForScene(scene);
    if (!spokenText.trim()) {
      return { updatedProject: baseProject, skipped: true };
    }

    const cfg = baseProject.audioConfig;
    const speechModel: GeminiTtsModel = cfg.ttsModel || 'gemini-3.8-flash-tts';
    const voiceId = scene.voiceId || cfg.ttsVoice;
    const language = cfg.language || 'en-US';
    const deliveryInstructions =
      cfg.deliveryInstructions && cfg.deliveryInstructions.length > 0
        ? cfg.deliveryInstructions
        : DEFAULT_DELIVERY_IDS;
    const textHash = computeHashForScene(baseProject, scene, spokenText);

    const res = await generateTtsAudio({
      text: spokenText,
      voice: voiceId,
      personality: cfg.voicePersonality,
      model: speechModel,
      language,
      deliveryInstructions,
      customDeliveryNotes: cfg.customDeliveryNotes,
      sceneNarrationStyle: scene.narrationStyle,
      multiSpeakerEnabled: Boolean(cfg.multiSpeakerEnabled),
      secondaryVoice: cfg.secondaryTtsVoice,
      trimSilence: cfg.trimSilence,
      normalize: cfg.normalizeNarration ?? true,
      isPreview: false,
    });

    const blob = base64ToBlob(res.audioBase64, res.mimeType);
    const clipId = `tts-${scene.id}-${Date.now()}`;
    await saveAudioClip(clipId, blob);

    const peaks = await computeAudioWaveformPeaks(blob, 48);
    setWaveforms((prev) => ({ ...prev, [scene.id]: peaks }));

    const filename = `scene-${String(scene.sceneOrder).padStart(2, '0')}-${voiceId.toLowerCase()}.wav`;
    const record: AudioAssetRecord = {
      id: clipId,
      sceneId: scene.id,
      filename,
      sourceType: 'gemini_tts',
      voiceId,
      language,
      speechModel: res.modelUsed || speechModel,
      textHash,
      generationSettings: {
        personality: cfg.voicePersonality,
        deliveryInstructions,
        customDeliveryNotes: cfg.customDeliveryNotes,
        speakerMode:
          cfg.multiSpeakerEnabled && (res.modelUsed || speechModel) === 'gemini-3.8-flash-tts'
            ? 'multi'
            : 'single',
        secondaryVoiceId: cfg.secondaryTtsVoice,
      },
      durationSec: res.durationSec,
      sampleRate: res.sampleRate,
      mimeType: res.mimeType,
      status: 'approved',
      createdAt: new Date().toISOString(),
    };

    const nextScenesRaw = baseProject.scenes.map((s) =>
      s.id === scene.id
        ? {
            ...s,
            audioClipId: clipId,
            audioDurationSec: res.durationSec,
            narrationNeedsRegeneration: false,
          }
        : s
    );

    const synced = syncScenesToAudio(nextScenesRaw, {
      autoExpand: cfg.autoSyncTimelineToAudio ?? true,
      narrationSpeed: cfg.narrationSpeed,
    });

    const nextProject: Project = {
      ...baseProject,
      updatedAt: new Date().toISOString(),
      scenes: synced.scenes,
      totalFrames: synced.totalFrames,
      totalDurationSec: synced.totalDurationSec,
      audioConfig: {
        ...cfg,
        voiceoverEnabled: true,
      },
      audioManifest: upsertManifestRecord(
        baseProject.audioManifest || [],
        record
      ),
    };

    return { updatedProject: nextProject, skipped: false };
  };

  const handleGenerateSceneTts = async (scene: Scene) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setGeneratingSceneId(scene.id);
    try {
      const { updatedProject } = await generateForScene(project, scene);
      onUpdateProject(updatedProject);
      setStatusMsg(
        `Generated narration for Scene ${scene.sceneOrder} (${updatedProject.scenes.find((s) => s.id === scene.id)?.audioDurationSec?.toFixed(2) ?? '?'}s).`
      );
      await refreshStudioStatus();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'TTS generation failed.'
      );
    } finally {
      setGeneratingSceneId(null);
    }
  };

  const handleGenerateAllTts = async (forceRegenerate = false) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setGeneratingAll(true);
    let currentProject = project;
    let generatedCount = 0;
    let cachedCount = 0;

    try {
      for (const scene of currentProject.scenes) {
        const spokenText = buildSpokenTextForScene(scene);
        if (!spokenText.trim()) continue;

        if (!forceRegenerate && scene.audioClipId && !scene.narrationNeedsRegeneration) {
          const targetHash = computeHashForScene(currentProject, scene, spokenText);
          const approvedMatch = (currentProject.audioManifest || []).find(
            (m) =>
              m.id === scene.audioClipId &&
              m.status === 'approved' &&
              m.textHash === targetHash
          );
          if (approvedMatch) {
            const existingBlob = await loadAudioClip(scene.audioClipId);
            if (existingBlob) {
              cachedCount++;
              continue;
            }
          }
        }

        setGeneratingSceneId(scene.id);
        let result;
        try {
          result = await generateForScene(currentProject, scene);
        } catch (firstErr) {
          const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
          if (
            msg.includes('rate') ||
            msg.includes('quota') ||
            msg.includes('429') ||
            msg.includes('503') ||
            msg.includes('timed out') ||
            msg.includes('timeout')
          ) {
            await new Promise((r) => setTimeout(r, 2500));
            result = await generateForScene(currentProject, scene);
          } else {
            throw firstErr;
          }
        }
        const { updatedProject, skipped } = result;
        if (!skipped) {
          generatedCount++;
          currentProject = updatedProject;
          onUpdateProject(currentProject);
          await new Promise((r) => setTimeout(r, 500));
        }
      }

      setStatusMsg(
        `Narration complete: ${generatedCount} generated${cachedCount > 0 ? `, ${cachedCount} unchanged cached clips reused` : ''}. Timeline synchronized (${formatTimecode(currentProject.totalDurationSec)}).`
      );
      await refreshStudioStatus();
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

  const handlePreviewVoice = async () => {
    if (previewingVoice) {
      clipPlayerRef.current?.stop();
      setPreviewingVoice(false);
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);
    setPreviewingVoice(true);
    try {
      const sampleText =
        'Be still, and know that the peace of Christ is stronger than the storm around you.';
      const res = await generateTtsAudio({
        text: sampleText,
        voice: project.audioConfig.ttsVoice,
        personality: project.audioConfig.voicePersonality,
        model: activeModel,
        language: activeLanguage,
        deliveryInstructions: activeDeliveryInstructions,
        customDeliveryNotes: project.audioConfig.customDeliveryNotes,
        trimSilence: project.audioConfig.trimSilence,
        normalize: project.audioConfig.normalizeNarration ?? true,
        isPreview: true,
      });
      const blob = base64ToBlob(res.audioBase64, res.mimeType);
      if (!clipPlayerRef.current) clipPlayerRef.current = new SingleClipAudioPlayer();
      clipPlayerRef.current.play(blob, () => setPreviewingVoice(false));
      setStatusMsg(
        `Previewing ${project.audioConfig.ttsVoice} via ${res.modelUsed} (${res.durationSec.toFixed(2)}s WAV).`
      );
      await refreshStudioStatus();
    } catch (err) {
      setPreviewingVoice(false);
      setErrorMsg(err instanceof Error ? err.message : 'Voice preview failed.');
    }
  };

  const handlePlaySceneClip = async (scene: Scene) => {
    if (playingSceneId === scene.id) {
      clipPlayerRef.current?.stop();
      setPlayingSceneId(null);
      return;
    }
    if (!scene.audioClipId) return;
    const blob = await loadAudioClip(scene.audioClipId);
    if (!blob) {
      setErrorMsg(
        `Audio file for Scene ${scene.sceneOrder} was not found locally. Please regenerate or upload a clip.`
      );
      return;
    }
    playerRef.current?.stop();
    setIsPlayingMix(false);
    if (!clipPlayerRef.current) clipPlayerRef.current = new SingleClipAudioPlayer();
    setPlayingSceneId(scene.id);
    clipPlayerRef.current.play(blob, () => setPlayingSceneId(null));
  };

  const handleDownloadSceneAudio = async (scene: Scene) => {
    if (!scene.audioClipId) return;
    const blob = await loadAudioClip(scene.audioClipId);
    if (!blob) {
      setErrorMsg(`No local audio clip found for Scene ${scene.sceneOrder}.`);
      return;
    }
    const ext = blob.type.includes('mp3')
      ? 'mp3'
      : blob.type.includes('webm')
        ? 'webm'
        : 'wav';
    const filename = `scene-${String(scene.sceneOrder).padStart(2, '0')}-narration.${ext}`;
    triggerBlobDownload(blob, filename);
  };

  const handleDownloadMasterWav = async () => {
    setErrorMsg(null);
    setExportingMasterWav(true);
    try {
      const wavBlob = await renderProjectAudioToWav(project);
      const slug = project.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'the-way-audio';
      triggerBlobDownload(wavBlob, `${slug}-master-mix.wav`);
      setStatusMsg('Exported master mixed WAV (narration + music + ambience + SFX).');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to mix master WAV.'
      );
    } finally {
      setExportingMasterWav(false);
    }
  };

  const handleSyncTimelineNow = () => {
    setErrorMsg(null);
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
    setStatusMsg(
      synced.adjustedSceneIds.length > 0
        ? `Expanded ${synced.adjustedSceneIds.length} scene(s) to fit narration timing (${formatTimecode(synced.totalDurationSec)}).`
        : 'All scene timings already fit their spoken narration clips.'
    );
  };

  const handleFileUpload = async (sceneId: string | 'master', file: File) => {
    setErrorMsg(null);
    const clipId = `upload-${sceneId}-${Date.now()}`;
    await saveAudioClip(clipId, file);
    const measuredDur = await measureBlobDurationSec(file);

    if (sceneId === 'master') {
      updateAudioConfig({ masterNarrationClipId: clipId, voiceoverEnabled: true });
      setStatusMsg(
        `Loaded master narration track "${file.name}"${measuredDur ? ` (${measuredDur.toFixed(1)}s)` : ''}.`
      );
      return;
    }

    const peaks = await computeAudioWaveformPeaks(file, 48);
    setWaveforms((prev) => ({ ...prev, [sceneId]: peaks }));

    const nextScenesRaw = project.scenes.map((s) =>
      s.id === sceneId
        ? {
            ...s,
            audioClipId: clipId,
            audioDurationSec: measuredDur ?? s.audioDurationSec,
            narrationNeedsRegeneration: false,
          }
        : s
    );
    const synced = syncScenesToAudio(nextScenesRaw, {
      autoExpand: project.audioConfig.autoSyncTimelineToAudio ?? true,
      narrationSpeed: project.audioConfig.narrationSpeed,
    });

    const record: AudioAssetRecord = {
      id: clipId,
      sceneId,
      filename: file.name,
      sourceType: 'uploaded',
      voiceId: 'custom',
      language: activeLanguage,
      speechModel: 'custom',
      textHash: 'custom-upload',
      generationSettings: {
        personality: project.audioConfig.voicePersonality,
        deliveryInstructions: activeDeliveryInstructions,
        speakerMode: 'single',
      },
      durationSec: measuredDur ?? 0,
      sampleRate: 44100,
      mimeType: file.type || 'audio/wav',
      status: 'approved',
      createdAt: new Date().toISOString(),
    };

    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      scenes: synced.scenes,
      totalFrames: synced.totalFrames,
      totalDurationSec: synced.totalDurationSec,
      audioConfig: { ...project.audioConfig, voiceoverEnabled: true },
      audioManifest: upsertManifestRecord(project.audioManifest || [], record),
    });
    setStatusMsg(`Attached "${file.name}" to Scene.`);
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
        const measuredDur = await measureBlobDurationSec(blob);
        const peaks = await computeAudioWaveformPeaks(blob, 48);
        setWaveforms((prev) => ({ ...prev, [sceneId]: peaks }));

        const nextScenesRaw = project.scenes.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                audioClipId: clipId,
                audioDurationSec: measuredDur ?? s.audioDurationSec,
                narrationNeedsRegeneration: false,
              }
            : s
        );
        const synced = syncScenesToAudio(nextScenesRaw, {
          autoExpand: project.audioConfig.autoSyncTimelineToAudio ?? true,
          narrationSpeed: project.audioConfig.narrationSpeed,
        });

        const record: AudioAssetRecord = {
          id: clipId,
          sceneId,
          filename: `mic-recording-${sceneId}.webm`,
          sourceType: 'recorded',
          voiceId: 'custom',
          language: activeLanguage,
          speechModel: 'custom',
          textHash: 'mic-recording',
          generationSettings: {
            personality: project.audioConfig.voicePersonality,
            deliveryInstructions: activeDeliveryInstructions,
            speakerMode: 'single',
          },
          durationSec: measuredDur ?? 0,
          sampleRate: 48000,
          mimeType: 'audio/webm',
          status: 'approved',
          createdAt: new Date().toISOString(),
        };

        onUpdateProject({
          ...project,
          updatedAt: new Date().toISOString(),
          scenes: synced.scenes,
          totalFrames: synced.totalFrames,
          totalDurationSec: synced.totalDurationSec,
          audioConfig: { ...project.audioConfig, voiceoverEnabled: true },
          audioManifest: upsertManifestRecord(project.audioManifest || [], record),
        });
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSceneId(sceneId);
    } catch {
      setErrorMsg(
        'Microphone permission unavailable. You can upload an audio file or generate AI voiceover.'
      );
    }
  };

  const toggleMixPreview = async () => {
    if (isPlayingMix) {
      playerRef.current?.stop();
      setIsPlayingMix(false);
      return;
    }
    clipPlayerRef.current?.stop();
    setPlayingSceneId(null);
    if (!playerRef.current) {
      playerRef.current = new LiveAudioPlayer();
    }
    await playerRef.current.start(project, 0);
    setIsPlayingMix(true);
  };

  const handleSaveNarrationSnapshot = () => {
    const label =
      narrationSnapshotLabel.trim() ||
      `${project.audioConfig.ttsVoice} · ${activeModel} (${new Date().toLocaleTimeString()})`;
    const snapshot: NarrationVersion = {
      versionId: `narv-${Date.now()}`,
      createdAt: new Date().toISOString(),
      label,
      voiceId: project.audioConfig.ttsVoice,
      speechModel: activeModel,
      language: activeLanguage,
      personality: project.audioConfig.voicePersonality,
      sceneNarrations: project.scenes.map((s) => ({
        sceneId: s.id,
        narrationText: getSceneNarrationText(s),
        spokenScriptureText: s.spokenScriptureText,
        audioClipId: s.audioClipId,
        audioDurationSec: s.audioDurationSec,
      })),
    };
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      narrationVersions: [snapshot, ...(project.narrationVersions || [])],
    });
    setNarrationSnapshotLabel('');
    setStatusMsg(`Saved narration version "${label}".`);
  };

  const handleRestoreNarrationVersion = (ver: NarrationVersion) => {
    const byId = new Map(ver.sceneNarrations.map((n) => [n.sceneId, n]));
    const nextScenesRaw = project.scenes.map((s) => {
      const match = byId.get(s.id);
      if (!match) return s;
      return {
        ...s,
        narrationSegment: match.narrationText,
        narrationText: match.narrationText,
        spokenScriptureText: match.spokenScriptureText,
        audioClipId: match.audioClipId,
        audioDurationSec: match.audioDurationSec,
        narrationNeedsRegeneration: false,
      };
    });
    const timeline = recalculateTimeline(nextScenesRaw);
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      scenes: timeline.scenes,
      totalFrames: timeline.totalFrames,
      totalDurationSec: timeline.totalDurationSec,
      audioConfig: {
        ...project.audioConfig,
        ttsVoice: ver.voiceId,
        ttsModel: ver.speechModel,
        language: ver.language,
        voicePersonality: ver.personality,
      },
    });
    setStatusMsg(`Restored narration version "${ver.label}".`);
    setRightTab('clips');
  };

  const generatedClipsCount = project.scenes.filter((s) => Boolean(s.audioClipId)).length;
  const staleClipsCount = project.scenes.filter((s) => Boolean(s.narrationNeedsRegeneration)).length;
  const overrunCount = project.scenes.filter((s) => (s.audioOverrunSec ?? 0) > 0).length;
  const narrationTrack =
    project.audioConfig.tracks.find((t) => t.id === 'narration') ?? {
      id: 'narration' as const,
      label: 'Voiceover Narration',
      muted: false,
      volume: 1.0,
      fadeInSec: 0,
      fadeOutSec: 0,
    };

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Header & Top Production Actions */}
      <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
            Multi-Track Audio & Gemini 3.8 Speech Studio
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            Audio Studio
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono-tabular">
            <span>
              {generatedClipsCount} of {project.scenes.length} scene voiceovers attached
            </span>
            <span aria-hidden="true">·</span>
            <span>Runtime {formatTimecode(project.totalDurationSec)}</span>
            {staleClipsCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">{staleClipsCount} stale</span>
              </>
            )}
            {overrunCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">{overrunCount} overrun</span>
              </>
            )}
            {project.audioConfig.masterNarrationClipId && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-300">Master narration track loaded</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={toggleMixPreview}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800"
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
            disabled={exportingMasterWav}
            onClick={handleDownloadMasterWav}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 disabled:opacity-50"
          >
            {exportingMasterWav ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Download Master WAV
          </button>

          <button
            type="button"
            onClick={handleSyncTimelineNow}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Sync Timeline
          </button>

          <button
            type="button"
            disabled={generatingAll}
            onClick={() => void handleGenerateAllTts(false)}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
          >
            {generatingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Generate Complete Narration
          </button>

          <button
            type="button"
            disabled={generatingAll}
            onClick={() => void handleGenerateAllTts(true)}
            title="Bypass cached hashes and regenerate all scenes"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Force Regenerate All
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

      {statusMsg && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-800/60 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200"
        >
          {statusMsg}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Speech Direction Controls + Security/Quota + 6-Track Mixer */}
        <section className="space-y-6 lg:col-span-5">
          {/* Controls A–G & M: Voiceover & Score Direction */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                Speech Direction & Narration Settings
              </h2>
              <button
                type="button"
                role="switch"
                aria-checked={project.audioConfig.voiceoverEnabled}
                onClick={() =>
                  updateAudioConfig({
                    voiceoverEnabled: !project.audioConfig.voiceoverEnabled,
                  })
                }
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  project.audioConfig.voiceoverEnabled
                    ? 'border-emerald-600/60 bg-emerald-950/50 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                }`}
              >
                {project.audioConfig.voiceoverEnabled
                  ? 'Narration Enabled'
                  : 'Narration Disabled'}
              </button>
            </div>

            {/* Speech Model (G) & Language (D) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="audio-tts-model" className="block text-xs text-zinc-400">
                  Speech Model
                </label>
                <select
                  id="audio-tts-model"
                  value={activeModel}
                  onChange={(e) =>
                    updateAudioConfig({ ttsModel: e.target.value as GeminiTtsModel })
                  }
                  className="mt-1 w-full rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-2 text-xs text-zinc-100"
                >
                  {TTS_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.badge})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="audio-tts-language" className="block text-xs text-zinc-400">
                  Language / Locale
                </label>
                <select
                  id="audio-tts-language"
                  value={activeLanguage}
                  onChange={(e) => updateAudioConfig({ language: e.target.value })}
                  className="mt-1 w-full rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-2 text-xs text-zinc-100"
                >
                  {TTS_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Voice Selection (B), Personality (E), Preview Voice (C) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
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
                  className="mt-1 w-full min-w-0 rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-2 text-xs text-zinc-100"
                >
                  {VOICE_PERSONALITIES.map((vp) => (
                    <option key={vp.id} value={vp.id}>
                      {vp.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label htmlFor="audio-tts-voice" className="block text-xs text-zinc-400">
                  Narrator Voice
                </label>
                <select
                  id="audio-tts-voice"
                  value={project.audioConfig.ttsVoice}
                  onChange={(e) =>
                    updateAudioConfig({ ttsVoice: e.target.value as GeminiTtsVoice })
                  }
                  className="mt-1 w-full min-w-0 rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-2 text-xs text-zinc-100"
                >
                  <option value="Charon">Charon (Deep Reflective)</option>
                  <option value="Fenrir">Fenrir (Authoritative)</option>
                  <option value="Zephyr">Zephyr (Calm Pastoral)</option>
                  <option value="Kore">Kore (Expressive Warm)</option>
                  <option value="Puck">Puck (Intimate Conversational)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-[#0A0B0E] px-3 py-2">
              <span className="text-[11px] text-zinc-400">
                Audition current voice, personality & instructions
              </span>
              <button
                type="button"
                onClick={handlePreviewVoice}
                aria-label={previewingVoice ? 'Stop voice preview' : 'Preview selected voice'}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-300/40 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-300/20"
              >
                {previewingVoice ? (
                  <>
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    Stop Preview
                  </>
                ) : (
                  <>
                    <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                    Preview Voice
                  </>
                )}
              </button>
            </div>

            {/* Optional Multi-Speaker Dialogue (gemini-3.8-flash-tts) */}
            <div className="rounded-lg border border-zinc-800/80 bg-[#0A0B0E] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="multi-speaker-toggle"
                  className="flex items-center gap-2 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  <input
                    id="multi-speaker-toggle"
                    type="checkbox"
                    disabled={activeModel !== 'gemini-3.8-flash-tts'}
                    checked={
                      Boolean(project.audioConfig.multiSpeakerEnabled) &&
                      activeModel === 'gemini-3.8-flash-tts'
                    }
                    onChange={(e) =>
                      updateAudioConfig({ multiSpeakerEnabled: e.target.checked })
                    }
                    className="accent-amber-300"
                  />
                  Multi-Speaker Dialogue (Flash TTS)
                </label>
                {activeModel === 'gemini-3.8-flash-tts' &&
                  project.audioConfig.multiSpeakerEnabled && (
                    <select
                      aria-label="Secondary dialogue voice"
                      value={project.audioConfig.secondaryTtsVoice || 'Kore'}
                      onChange={(e) =>
                        updateAudioConfig({
                          secondaryTtsVoice: e.target.value as GeminiTtsVoice,
                        })
                      }
                      className="rounded border border-zinc-700 bg-[#121419] px-2 py-1 text-xs text-zinc-200"
                    >
                      <option value="Kore">2nd Voice: Kore</option>
                      <option value="Zephyr">2nd Voice: Zephyr</option>
                      <option value="Puck">2nd Voice: Puck</option>
                      <option value="Charon">2nd Voice: Charon</option>
                      <option value="Fenrir">2nd Voice: Fenrir</option>
                    </select>
                  )}
              </div>
              <p className="text-[11px] text-zinc-500">
                Format scene lines as <span className="text-zinc-300">Speaker: line</span> (e.g., Narrator / Jesus) to assign distinct voices automatically.
              </p>
            </div>

            {/* F. Delivery Instructions */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-zinc-300">
                Delivery Instructions
              </span>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {DELIVERY_INSTRUCTIONS.map((instr) => {
                  const checked = activeDeliveryInstructions.includes(instr.id);
                  return (
                    <label
                      key={instr.id}
                      className="flex items-center gap-2 rounded border border-zinc-800/80 bg-[#0A0B0E] px-2.5 py-1.5 text-[11px] text-zinc-300 cursor-pointer hover:border-zinc-700"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDeliveryInstruction(instr.id)}
                        className="accent-amber-300"
                      />
                      <span>{instr.label}</span>
                    </label>
                  );
                })}
              </div>
              <input
                type="text"
                aria-label="Custom delivery direction notes"
                value={project.audioConfig.customDeliveryNotes ?? ''}
                onChange={(e) =>
                  updateAudioConfig({ customDeliveryNotes: e.target.value })
                }
                placeholder="Optional custom note (e.g., Soften tone when quoting Jesus)..."
                className="w-full rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>

            {/* M. Narration Volume, Speed, Score Mood & Audio Processing */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-zinc-800/80 pt-3">
              <div>
                <div className="flex justify-between text-xs text-zinc-400">
                  <label htmlFor="master-narration-volume">Narration Volume</label>
                  <span className="font-mono-tabular text-zinc-200">
                    {Math.round(narrationTrack.volume * 100)}%
                  </span>
                </div>
                <input
                  id="master-narration-volume"
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.02}
                  value={narrationTrack.volume}
                  onChange={(e) =>
                    updateTrack('narration', { volume: parseFloat(e.target.value) })
                  }
                  className="mt-2 w-full accent-amber-300"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-zinc-400">
                  <label htmlFor="narration-speed">Narration Speed</label>
                  <span className="font-mono-tabular text-zinc-200">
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
                  className="mt-2 w-full accent-amber-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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

              <div className="grid grid-cols-2 gap-2 pt-4 text-[11px] text-zinc-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={project.audioConfig.autoSyncTimelineToAudio ?? true}
                    onChange={(e) =>
                      updateAudioConfig({ autoSyncTimelineToAudio: e.target.checked })
                    }
                    className="accent-amber-300"
                  />
                  Auto-Sync Scenes
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={project.audioConfig.duckMusicDuringNarration ?? true}
                    onChange={(e) =>
                      updateAudioConfig({ duckMusicDuringNarration: e.target.checked })
                    }
                    className="accent-amber-300"
                  />
                  Duck Music
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={project.audioConfig.trimSilence}
                    onChange={(e) =>
                      updateAudioConfig({ trimSilence: e.target.checked })
                    }
                    className="accent-amber-300"
                  />
                  Trim Silence
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={project.audioConfig.normalizeNarration ?? true}
                    onChange={(e) =>
                      updateAudioConfig({ normalizeNarration: e.target.checked })
                    }
                    className="accent-amber-300"
                  />
                  Normalize WAV
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
              <span className="text-xs text-zinc-300">
                Upload Full Master Narration Track
              </span>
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

          {/* Security, Owner Access & Quota Card */}
          <OwnerAccessPanel
            status={studioStatus}
            estimatedProjectChars={estimatedProjectChars}
            selectedModel={activeModel}
            onStatusUpdated={refreshStudioStatus}
          />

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
                    <span className="text-xs font-medium text-zinc-200">
                      {track.label}
                    </span>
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
                          updateTrack(track.id, {
                            fadeInSec: Number(e.target.value) || 0,
                          })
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
                          updateTrack(track.id, {
                            fadeOutSec: Number(e.target.value) || 0,
                          })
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

        {/* Right: Scene Clips, Audio Asset Manifest, & Narration Versions */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#101216] p-1">
              <button
                type="button"
                onClick={() => setRightTab('clips')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  rightTab === 'clips'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Scene Clips ({project.scenes.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('manifest')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  rightTab === 'manifest'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Audio Manifest ({(project.audioManifest || []).length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('versions')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  rightTab === 'versions'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Narration Versions ({(project.narrationVersions || []).length})
              </button>
            </div>

            <button
              type="button"
              onClick={handleSaveNarrationSnapshot}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-[#101216] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Snapshot Narration
            </button>
          </div>

          {rightTab === 'clips' && (
            <div className="space-y-3 max-h-[85vh] overflow-y-auto pr-1">
              {project.scenes.map((scene) => {
                const peaks = waveforms[scene.id];
                const isBusy = generatingSceneId === scene.id;
                const isRec = recordingSceneId === scene.id;
                const isPlayingClip = playingSceneId === scene.id;
                const captionText = getSceneCaptionText(scene);
                const scriptureRef = getSceneScriptureRef(scene);
                const narrationText = getSceneNarrationText(scene);

                return (
                  <div
                    key={scene.id}
                    className="rounded-xl border border-zinc-800 bg-[#101216] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-zinc-400">
                          <span>
                            Scene {scene.sceneOrder} · {formatTimecode(scene.startTimeSec)}–
                            {formatTimecode(scene.endTimeSec)} ({scene.durationSec.toFixed(1)}s)
                          </span>
                          {scene.audioClipId && !scene.narrationNeedsRegeneration && (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-950/60 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Approved {scene.audioDurationSec ? `${scene.audioDurationSec.toFixed(2)}s` : ''}
                            </span>
                          )}
                          {scene.audioClipId && scene.narrationNeedsRegeneration && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-950/70 px-1.5 py-0.5 text-[10px] text-amber-200">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              Stale (text updated — existing clip preserved)
                            </span>
                          )}
                          {(scene.audioOverrunSec ?? 0) > 0 && (
                            <span className="rounded bg-red-950/70 px-1.5 py-0.5 text-[10px] text-red-200">
                              Overrun +{scene.audioOverrunSec?.toFixed(1)}s
                            </span>
                          )}
                        </div>
                        <h3 className="mt-0.5 text-sm font-semibold text-white">
                          {scene.title}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {scene.audioClipId && (
                          <button
                            type="button"
                            onClick={() => void handlePlaySceneClip(scene)}
                            aria-label={`${isPlayingClip ? 'Stop' : 'Play'} Scene ${scene.sceneOrder} audio`}
                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                              isPlayingClip
                                ? 'border-amber-300 bg-amber-300/20 text-amber-100'
                                : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                            }`}
                          >
                            {isPlayingClip ? (
                              <>
                                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                                Stop
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                                Play
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy || generatingAll}
                          onClick={() => void handleGenerateSceneTts(scene)}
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

                        {scene.audioClipId && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadSceneAudio(scene)}
                            aria-label={`Download Scene ${scene.sceneOrder} WAV audio`}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            WAV
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Separated Displayed Caption vs Spoken Narration */}
                    <div className="space-y-2 rounded-lg border border-zinc-800/80 bg-[#0A0B0E] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                        <span>
                          On-Screen Caption:{' '}
                          <strong className="text-zinc-200 font-medium">
                            {captionText || '—'}
                          </strong>
                        </span>
                        {scriptureRef && (
                          <span className="font-mono-tabular text-amber-200/80">
                            Ref: {scriptureRef}
                          </span>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`audio-spoken-text-${scene.id}`}
                          className="block text-[11px] font-medium text-zinc-400"
                        >
                          Spoken Narration Text
                        </label>
                        <textarea
                          id={`audio-spoken-text-${scene.id}`}
                          rows={2}
                          value={narrationText}
                          onChange={(e) =>
                            updateSceneSpokenFields(scene.id, {
                              narrationSegment: e.target.value,
                              narrationText: e.target.value,
                            })
                          }
                          className="mt-1 w-full rounded border border-zinc-800 bg-[#121419] px-2.5 py-1.5 text-xs text-zinc-100 leading-relaxed"
                        />
                      </div>

                      {(scriptureRef || scene.spokenScriptureText) && (
                        <div>
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor={`audio-spoken-ref-${scene.id}`}
                              className="text-[11px] text-zinc-400"
                            >
                              Spoken Scripture Wording (speaks before narration unless already named)
                            </label>
                            {scriptureRef && !scene.spokenScriptureText && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSceneSpokenFields(scene.id, {
                                    spokenScriptureText:
                                      formatScriptureReferenceForSpeech(scriptureRef),
                                  })
                                }
                                className="text-[11px] text-amber-300 hover:underline"
                              >
                                Format reference for speech
                              </button>
                            )}
                          </div>
                          <input
                            id={`audio-spoken-ref-${scene.id}`}
                            type="text"
                            value={scene.spokenScriptureText ?? ''}
                            onChange={(e) =>
                              updateSceneSpokenFields(scene.id, {
                                spokenScriptureText: e.target.value || undefined,
                              })
                            }
                            placeholder={
                              scriptureRef
                                ? formatScriptureReferenceForSpeech(scriptureRef)
                                : 'Optional spoken Bible reference...'
                            }
                            className="mt-1 w-full rounded border border-zinc-800 bg-[#121419] px-2.5 py-1 text-xs text-zinc-200"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          aria-label={`Scene ${scene.sceneOrder} delivery note`}
                          value={scene.narrationStyle ?? ''}
                          onChange={(e) =>
                            updateSceneSpokenFields(
                              scene.id,
                              { narrationStyle: e.target.value || undefined },
                              false
                            )
                          }
                          placeholder="Optional scene tone (e.g., quiet, reverent pause)..."
                          className="rounded border border-zinc-800 bg-[#121419] px-2.5 py-1 text-[11px] text-zinc-200"
                        />
                        <select
                          aria-label={`Scene ${scene.sceneOrder} voice override`}
                          value={scene.voiceId || project.audioConfig.ttsVoice}
                          onChange={(e) =>
                            updateSceneSpokenFields(
                              scene.id,
                              { voiceId: e.target.value as GeminiTtsVoice },
                              true
                            )
                          }
                          className="rounded border border-zinc-800 bg-[#121419] px-2.5 py-1 text-[11px] text-zinc-200"
                        >
                          <option value="Charon">Voice: Charon</option>
                          <option value="Fenrir">Voice: Fenrir</option>
                          <option value="Zephyr">Voice: Zephyr</option>
                          <option value="Kore">Voice: Kore</option>
                          <option value="Puck">Voice: Puck</option>
                        </select>
                      </div>
                    </div>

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
          )}

          {rightTab === 'manifest' && (
            <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileAudio className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-white">
                    Audio Asset Manifest
                  </h2>
                </div>
                <span className="text-xs text-zinc-400 font-mono-tabular">
                  {(project.audioManifest || []).length} tracked clips
                </span>
              </div>

              {(project.audioManifest || []).length === 0 ? (
                <p className="text-xs text-zinc-400 py-6 text-center">
                  No generated or uploaded scene narration assets tracked yet. Generate narration clips to populate the manifest.
                </p>
              ) : (
                <div className="divide-y divide-zinc-800/80 text-xs">
                  {(project.audioManifest || []).map((rec) => (
                    <div
                      key={rec.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-zinc-100 truncate">
                          {rec.filename}
                        </p>
                        <p className="text-[11px] text-zinc-400 font-mono-tabular">
                          {rec.speechModel} · {rec.voiceId} · {rec.language} ·{' '}
                          {rec.durationSec.toFixed(2)}s · {rec.sampleRate}Hz · #
                          {rec.textHash.slice(0, 8)}
                        </p>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          rec.status === 'approved'
                            ? 'bg-emerald-950/60 text-emerald-300'
                            : rec.status === 'stale'
                              ? 'bg-amber-950/70 text-amber-200'
                              : 'bg-red-950/70 text-red-200'
                        }`}
                      >
                        {rec.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {rightTab === 'versions' && (
            <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <Archive className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-white">
                    Narration Version Snapshots
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={narrationSnapshotLabel}
                    onChange={(e) => setNarrationSnapshotLabel(e.target.value)}
                    placeholder="Snapshot label..."
                    aria-label="Narration version snapshot label"
                    className="rounded-md border border-zinc-800 bg-[#0A0B0E] px-3 py-1.5 text-xs text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={handleSaveNarrationSnapshot}
                    className="rounded-md bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                  >
                    Save
                  </button>
                </div>
              </div>

              {(project.narrationVersions || []).length === 0 ? (
                <p className="text-xs text-zinc-400 py-6 text-center">
                  Save narration snapshots before testing alternate voices, languages, or speech models so you can restore anytime.
                </p>
              ) : (
                <div className="divide-y divide-zinc-800/80 text-xs">
                  {(project.narrationVersions || []).map((ver) => (
                    <div
                      key={ver.versionId}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div>
                        <p className="font-medium text-zinc-100">{ver.label}</p>
                        <p className="text-[11px] text-zinc-400 font-mono-tabular">
                          {ver.voiceId} · {ver.speechModel} · {ver.language} ·{' '}
                          {new Date(ver.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRestoreNarrationVersion(ver)}
                        className="rounded border border-zinc-700 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
