/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AspectRatio, ExportResolution, Project } from '../types/studio';
import { renderProjectFrame } from '../engine/renderer';
import { renderProjectAudioToWav } from '../engine/audioEngine';
import { FPS } from '../engine/timeline';

export interface ExportProgress {
  phase: 'audio' | 'frames' | 'uploading' | 'encoding' | 'complete' | 'error';
  percent: number;
  currentFrame: number;
  totalFrames: number;
  message: string;
}

export function getDimensionsForExport(
  resolution: ExportResolution,
  aspectRatio: AspectRatio
): { width: number; height: number } {
  if (resolution === '3840x2160' || resolution === '2160x3840') {
    if (aspectRatio === '9:16') return { width: 2160, height: 3840 };
    if (aspectRatio === '1:1') return { width: 2160, height: 2160 };
    return { width: 3840, height: 2160 };
  }
  if (aspectRatio === '9:16') return { width: 1080, height: 1920 };
  if (aspectRatio === '1:1') return { width: 1080, height: 1080 };
  return { width: 1920, height: 1080 };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = reader.result as string;
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Canvas frame capture returned null'));
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Renders every integer frame deterministically, mixes multi-track WAV audio offline,
 * and encodes a real H.264/AAC MP4 (or WebM) via the server FFmpeg pipeline.
 */
export async function exportProjectVideo(
  project: Project,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<{ downloadUrl: string; filename: string; mimeType: string; sizeBytes: number }> {
  const { width, height } = getDimensionsForExport(
    project.exportSettings.resolution,
    project.brief.aspectRatio
  );
  const totalFrames = Math.max(FPS, project.totalFrames);

  // 1. Offline Audio Mix
  onProgress({
    phase: 'audio',
    percent: 4,
    currentFrame: 0,
    totalFrames,
    message: 'Mixing narration, score, ambience, and sound effects...',
  });

  const wavBlob = await renderProjectAudioToWav(project);
  if (signal?.aborted) throw new Error('Export cancelled');

  // 2. Initialize server export session
  const initRes = await fetch('/api/export/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      width,
      height,
      fps: FPS,
      totalFrames,
      format: project.exportSettings.format,
      quality: project.exportSettings.quality,
      filename: project.exportSettings.filename || 'the-way-story.mp4',
    }),
    signal,
  });

  if (!initRes.ok) {
    const errBody = await initRes.json().catch(() => ({}));
    throw new Error(errBody.error || `Failed to initialize video encoder (${initRes.status})`);
  }
  const { sessionId } = (await initRes.json()) as { sessionId: string };

  // Upload mixed audio WAV
  onProgress({
    phase: 'uploading',
    percent: 8,
    currentFrame: 0,
    totalFrames,
    message: 'Uploading synchronized stereo audio master...',
  });

  const audioBase64 = await blobToBase64(wavBlob);
  const audioUpload = await fetch(`/api/export/${sessionId}/audio`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioBase64 }),
    signal,
  });
  if (!audioUpload.ok) {
    throw new Error('Failed to upload audio track for encoding.');
  }

  // 3. Deterministic Offscreen Frame Render + Batch Upload
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D rendering context for export.');

  const jpegQuality =
    project.exportSettings.quality === 'master'
      ? 0.96
      : project.exportSettings.quality === 'high'
        ? 0.92
        : 0.85;

  const BATCH_SIZE = 60;
  let batch: { index: number; data: string }[] = [];

  for (let frame = 0; frame < totalFrames; frame++) {
    if (signal?.aborted) throw new Error('Export cancelled');

    renderProjectFrame(ctx, project, frame, width, height);
    const blob = await canvasToJpegBlob(canvas, jpegQuality);
    const b64 = await blobToBase64(blob);
    batch.push({ index: frame, data: b64 });

    if (batch.length >= BATCH_SIZE || frame === totalFrames - 1) {
      const uploadRes = await fetch(`/api/export/${sessionId}/frames`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frames: batch }),
        signal,
      });
      if (!uploadRes.ok) {
        const errData = await uploadRes.json().catch(() => ({}));
        throw new Error(errData.error || `Failed uploading frame batch at frame ${frame}`);
      }
      batch = [];

      const pct = 10 + Math.round(((frame + 1) / totalFrames) * 74);
      onProgress({
        phase: 'frames',
        percent: pct,
        currentFrame: frame + 1,
        totalFrames,
        message: `Rendering frame ${frame + 1} of ${totalFrames} (${width}×${height} @ ${FPS} fps)`,
      });

      // Yield to browser event loop so progress UI remains responsive
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // 4. Finalize FFmpeg H.264 + AAC Encoding
  onProgress({
    phase: 'encoding',
    percent: 88,
    currentFrame: totalFrames,
    totalFrames,
    message: 'Encoding H.264 video & AAC audio stream with FFmpeg...',
  });

  const finRes = await fetch(`/api/export/${sessionId}/finalize`, {
    method: 'POST',
    signal,
  });

  if (!finRes.ok) {
    const errBody = await finRes.json().catch(() => ({}));
    throw new Error(errBody.error || 'FFmpeg finalization failed.');
  }

  const finData = (await finRes.json()) as {
    downloadUrl: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  };

  onProgress({
    phase: 'complete',
    percent: 100,
    currentFrame: totalFrames,
    totalFrames,
    message: 'Export complete. Playable video ready for download.',
  });

  return finData;
}
