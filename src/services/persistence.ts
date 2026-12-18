/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Project } from '../types/studio';
import { createDefaultDemoProject } from '../data/defaultDemoProject';

const PROJECTS_STORAGE_KEY = 'the_way_studio_projects_v1';
const DB_NAME = 'the_way_studio_media_db';
const DB_VERSION = 1;
const AUDIO_STORE = 'audio_clips';

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveAudioClip(clipId: string, blob: Blob): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, 'readwrite');
      tx.objectStore(AUDIO_STORE).put(blob, clipId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio clip'));
    });
    db.close();
  } catch (err) {
    console.warn('Could not persist audio clip to IndexedDB:', err);
  }
}

export async function loadAudioClip(clipId: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, 'readonly');
      const req = tx.objectStore(AUDIO_STORE).get(clipId);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to load audio clip'));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteAudioClip(clipId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE, 'readwrite');
      tx.objectStore(AUDIO_STORE).delete(clipId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete audio clip'));
    });
    db.close();
  } catch {
    // ignore cleanup failures
  }
}

export function hydrateProject(project: Project): Project {
  const defaultDelivery: NonNullable<Project['audioConfig']['deliveryInstructions']> = [
    'natural_storytelling',
    'reverent',
    'clear_pronunciation',
    'appropriate_pauses',
    'no_theatrical_exaggeration',
    'no_robotic_delivery',
  ];

  const voice = project.audioConfig?.ttsVoice || project.brief?.ttsVoice || 'Charon';

  const scenes = (project.scenes || []).map((scene) => {
    const captionText = scene.captionText ?? scene.onScreenHeadline;
    const narrationText = scene.narrationText ?? scene.narrationSegment;
    const scriptureReference = scene.scriptureReference ?? scene.bibleReference;
    return {
      ...scene,
      captionText,
      narrationText,
      scriptureReference,
      voiceId: scene.voiceId || voice,
      narrationStartOffsetSec: scene.narrationStartOffsetSec ?? 0.35,
      narrationTailPauseSec: scene.narrationTailPauseSec ?? 0.45,
    };
  });

  return {
    ...project,
    scenes,
    audioConfig: {
      ...project.audioConfig,
      ttsModel: project.audioConfig?.ttsModel || 'gemini-3.8-flash-tts',
      language: project.audioConfig?.language || 'en-US',
      deliveryInstructions:
        project.audioConfig?.deliveryInstructions && project.audioConfig.deliveryInstructions.length > 0
          ? project.audioConfig.deliveryInstructions
          : defaultDelivery,
      autoSyncTimelineToAudio: project.audioConfig?.autoSyncTimelineToAudio ?? true,
      normalizeNarration: project.audioConfig?.normalizeNarration ?? true,
      duckMusicDuringNarration: project.audioConfig?.duckMusicDuringNarration ?? true,
      multiSpeakerEnabled: project.audioConfig?.multiSpeakerEnabled ?? false,
      secondaryTtsVoice: project.audioConfig?.secondaryTtsVoice || 'Kore',
    },
    audioManifest: project.audioManifest || [],
    narrationVersions: project.narrationVersions || [],
    renderArtifacts: project.renderArtifacts || [],
  };
}

export function loadProjects(): Project[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) {
      const demo = hydrateProject(createDefaultDemoProject());
      saveProjects([demo]);
      return [demo];
    }
    const parsed = JSON.parse(raw) as Project[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const demo = hydrateProject(createDefaultDemoProject());
      saveProjects([demo]);
      return [demo];
    }
    return parsed.map(hydrateProject);
  } catch {
    const demo = hydrateProject(createDefaultDemoProject());
    return [demo];
  }
}

export function saveProjects(projects: Project[]): void {
  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
  } catch (err) {
    console.warn('Failed to write projects to localStorage:', err);
  }
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}
