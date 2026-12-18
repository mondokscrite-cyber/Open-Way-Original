/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  AudioAssetRecord,
  Project,
  RenderArtifactManifest,
} from '../types/studio';

export type ProductionRendererKind = 'native_canvas_ffmpeg' | 'openmontage_backend';

export interface ProductionEngineStatus {
  engineKind: ProductionRendererKind;
  label: string;
  active: boolean;
  connected: boolean;
  contractVersion: string | null;
  summary: string;
  capabilities: string[];
}

export interface ExternalAudioProviderStatus {
  providerId: 'gemini_tts';
  label: string;
  preferredModel: 'gemini-3.8-flash-tts';
  costEfficientModel: 'gemini-3.8-flash-lite-tts';
  activeModel: string;
  voiceId: string;
  language: string;
  generatedAssetsCount: number;
}

export interface OpenMontageRenderJobContractPlaceholder {
  readonly status: 'awaiting_versioned_contract';
  readonly reason: string;
  readonly projectId: string;
  readonly expectedCapabilities: string[];
}

/**
 * Reports honest production engine boundaries without inventing fictional OpenMontage endpoints.
 * Native Canvas2D + FFmpeg renderer remains active while OpenMontage awaits a versioned contract.
 */
export function getProductionEngineStatuses(): ProductionEngineStatus[] {
  return [
    {
      engineKind: 'native_canvas_ffmpeg',
      label: 'Native Preview & FFmpeg Render Engine',
      active: true,
      connected: true,
      contractVersion: 'v1.0-native',
      summary: 'Deterministic 30 FPS Canvas2D renderer + Web Audio offline mixer + H.264/AAC FFmpeg encoder.',
      capabilities: [
        'realtime_canvas_preview',
        'offline_wav_mix',
        'h264_aac_mp4_export',
        'vp9_opus_webm_export',
      ],
    },
    {
      engineKind: 'openmontage_backend',
      label: 'OpenMontage Production Engine',
      active: false,
      connected: false,
      contractVersion: null,
      summary: 'Interface prepared for future versioned OpenMontage production contract; standby.',
      capabilities: [
        'scene_timeline_manifest_handoff',
        'audio_asset_manifest_handoff',
        'multi_track_render_spec',
      ],
    },
  ];
}

export function getExternalAudioProviderStatus(project: Project): ExternalAudioProviderStatus {
  const assets = (project.audioManifest || []).filter((a) => a.status === 'approved');
  return {
    providerId: 'gemini_tts',
    label: 'Gemini 3.8 Speech Generation (Server-Side)',
    preferredModel: 'gemini-3.8-flash-tts',
    costEfficientModel: 'gemini-3.8-flash-lite-tts',
    activeModel: project.audioConfig.ttsModel || 'gemini-3.8-flash-tts',
    voiceId: project.audioConfig.ttsVoice,
    language: project.audioConfig.language || 'en-US',
    generatedAssetsCount: assets.length,
  };
}

/**
 * Clean application-level adapter stub for OpenMontage handoff once the versioned contract arrives.
 * Never makes speculative calls to non-existent endpoints.
 */
export function prepareOpenMontageContractHandoff(
  project: Project
): OpenMontageRenderJobContractPlaceholder {
  return {
    status: 'awaiting_versioned_contract',
    reason:
      'OpenMontage backend integration requires a versioned production contract from the OpenMontage engineer. Native Canvas2D + FFmpeg export remains active.',
    projectId: project.id,
    expectedCapabilities: [
      'declarative_scene_timeline',
      'scene_audio_asset_manifest',
      'font_and_stroke_style_tokens',
    ],
  };
}

export function buildRenderArtifactManifest(params: {
  project: Project;
  filename: string;
  sizeBytes: number;
  rendererKind?: ProductionRendererKind;
}): RenderArtifactManifest {
  const narrationTrack = params.project.audioConfig.tracks.find((t) => t.id === 'narration');
  const musicTrack = params.project.audioConfig.tracks.find((t) => t.id === 'music');
  const sfxTrack = params.project.audioConfig.tracks.find((t) => t.id === 'sfx');

  const hasSceneClips = params.project.scenes.some((s) => Boolean(s.audioClipId));
  const hasMasterClip = Boolean(params.project.audioConfig.masterNarrationClipId);
  const hasNarration =
    Boolean(params.project.audioConfig.voiceoverEnabled) &&
    !narrationTrack?.muted &&
    (narrationTrack?.volume ?? 1) > 0 &&
    (hasSceneClips || hasMasterClip);

  const audioAssetIds: string[] = (params.project.audioManifest || ([] as AudioAssetRecord[]))
    .map((a) => a.id);

  return {
    artifactId: `render-${Date.now()}`,
    createdAt: new Date().toISOString(),
    rendererKind: params.rendererKind || 'native_canvas_ffmpeg',
    filename: params.filename,
    format: params.project.exportSettings.format,
    resolution: params.project.exportSettings.resolution,
    fps: params.project.exportSettings.fps,
    durationSec: params.project.totalDurationSec,
    sizeBytes: params.sizeBytes,
    hasNarrationTrack: hasNarration,
    hasMusicTrack: !musicTrack?.muted && (musicTrack?.volume ?? 0) > 0,
    hasSfxTrack: !sfxTrack?.muted && (sfxTrack?.volume ?? 0) > 0,
    audioAssetIds,
  };
}
