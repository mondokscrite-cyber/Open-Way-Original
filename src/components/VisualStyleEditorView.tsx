/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import type {
  AspectRatio,
  Project,
  TransitionType,
  VisualStyleConfig,
  VisualStylePresetId,
} from '../types/studio';
import { STYLE_PRESETS } from '../data/assetLibrary';
import { VideoCanvas } from './VideoCanvas';

interface VisualStyleEditorViewProps {
  project: Project;
  onUpdateProject: (updated: Project) => void;
}

export function VisualStyleEditorView({
  project,
  onUpdateProject,
}: VisualStyleEditorViewProps) {
  const [previewSceneId, setPreviewSceneId] = useState<string>(
    project.scenes[Math.min(4, project.scenes.length - 1)]?.id ?? project.scenes[0]?.id ?? ''
  );

  const style = project.visualStyle;

  const updateStyle = (patch: Partial<VisualStyleConfig>) => {
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      visualStyle: { ...style, ...patch },
    });
  };

  const applyPreset = (presetId: VisualStylePresetId) => {
    const preset = STYLE_PRESETS[presetId];
    if (!preset) return;
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      brief: { ...project.brief, visualStyle: presetId },
      visualStyle: { ...preset.config },
    });
  };

  const changeAspectRatio = (aspectRatio: AspectRatio) => {
    const resolution =
      aspectRatio === '9:16'
        ? '1080x1920'
        : aspectRatio === '1:1'
          ? '1080x1080'
          : '1920x1080';
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      brief: { ...project.brief, aspectRatio },
      exportSettings: { ...project.exportSettings, resolution },
    });
  };

  const activeScene =
    project.scenes.find((s) => s.id === previewSceneId) ?? project.scenes[0];

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      <div className="border-b border-zinc-800/80 pb-5">
        <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
          Visual Language & Continuity
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-white">
          Visual Style Editor
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Adjust character treatment, perspective floor, glow, particles, and kinetic typography
          consistently across every scene.
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Live Style Preview */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="style-preview-scene" className="text-xs text-zinc-400">
                Preview Scene:
              </label>
              <select
                id="style-preview-scene"
                value={activeScene?.id ?? ''}
                onChange={(e) => setPreviewSceneId(e.target.value)}
                className="rounded-md border border-zinc-800 bg-[#101216] px-3 py-1.5 text-xs text-zinc-100"
              >
                {project.scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    Scene {s.sceneOrder}: {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-[#101216] p-1">
              {(['16:9', '9:16', '1:1'] as AspectRatio[]).map((ar) => (
                <button
                  key={ar}
                  type="button"
                  onClick={() => changeAspectRatio(ar)}
                  className={`rounded px-2.5 py-1 text-xs font-mono-tabular ${
                    project.brief.aspectRatio === ar
                      ? 'bg-zinc-100 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {ar}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-h-[380px] items-center justify-center rounded-xl border border-zinc-800 bg-[#030405] p-4">
            {activeScene && (
              <VideoCanvas
                project={project}
                frame={activeScene.startFrame + Math.floor(activeScene.durationFrames * 0.6)}
                forceSceneId={activeScene.id}
                forceSceneProgress={0.6}
                className="max-h-[460px] w-auto max-w-full rounded"
                testId="style-live-preview"
              />
            )}
          </div>
        </section>

        {/* Right: Style Presets & Sliders */}
        <section className="space-y-6 lg:col-span-5">
          {/* Unified Style Presets */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5">
            <h2 className="text-sm font-semibold text-white">Unified Style Presets</h2>
            <div className="mt-3 grid grid-cols-1 gap-2">
              {Object.values(STYLE_PRESETS).map((preset) => {
                const isActive = style.preset === preset.config.preset;
                return (
                  <button
                    key={preset.config.preset}
                    type="button"
                    onClick={() => applyPreset(preset.config.preset)}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      isActive
                        ? 'border-amber-300/70 bg-amber-300/10'
                        : 'border-zinc-800/90 bg-[#0A0B0E] hover:border-zinc-700'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{preset.name}</div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">{preset.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fine-Grain Parameters */}
          <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Visual & Motion Controls</h2>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="char-design" className="block text-xs text-zinc-400">
                  Character Design
                </label>
                <select
                  id="char-design"
                  value={style.characterDesign}
                  onChange={(e) =>
                    updateStyle({
                      characterDesign: e.target.value as VisualStyleConfig['characterDesign'],
                    })
                  }
                  className="mt-1 w-full rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="capsule_luminous">Luminous Minimalist</option>
                  <option value="articulated_minimal">Articulated Line Figure</option>
                  <option value="robed_silhouette">Robed Historical Silhouette</option>
                </select>
              </div>

              <div>
                <label htmlFor="trans-style" className="block text-xs text-zinc-400">
                  Default Transition
                </label>
                <select
                  id="trans-style"
                  value={style.transitionStyle}
                  onChange={(e) =>
                    updateStyle({ transitionStyle: e.target.value as TransitionType })
                  }
                  className="mt-1 w-full rounded-md border border-zinc-800 bg-[#0A0B0E] px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  <option value="crossfade">Crossfade</option>
                  <option value="dip_to_black">Dip to Black</option>
                  <option value="light_dissolve">Light Dissolve</option>
                  <option value="cut">Clean Cut</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label htmlFor="grid-toggle" className="text-xs text-zinc-300">
                Perspective Floor Grid
              </label>
              <input
                id="grid-toggle"
                type="checkbox"
                checked={style.gridVisible}
                onChange={(e) => updateStyle({ gridVisible: e.target.checked })}
                className="h-4 w-4 accent-amber-300"
              />
            </div>

            {(
              [
                {
                  id: 'characterScale',
                  label: 'Character Scale',
                  min: 0.65,
                  max: 1.4,
                  step: 0.05,
                  val: style.characterScale,
                },
                {
                  id: 'strokeThickness',
                  label: 'Illustration Stroke Thickness',
                  min: 1.2,
                  max: 4.5,
                  step: 0.1,
                  val: style.strokeThickness,
                },
                {
                  id: 'glowIntensity',
                  label: 'Glow Intensity',
                  min: 0,
                  max: 1.5,
                  step: 0.05,
                  val: style.glowIntensity,
                },
                {
                  id: 'gridPerspectiveStrength',
                  label: 'Grid Perspective Depth',
                  min: 0.5,
                  max: 1.5,
                  step: 0.05,
                  val: style.gridPerspectiveStrength,
                },
                {
                  id: 'particleIntensity',
                  label: 'Atmospheric Particle Density',
                  min: 0,
                  max: 1.4,
                  step: 0.05,
                  val: style.particleIntensity,
                },
                {
                  id: 'typographyScale',
                  label: 'Typography Scale',
                  min: 0.75,
                  max: 1.3,
                  step: 0.05,
                  val: style.typographyScale,
                },
                {
                  id: 'lineAnimationSpeed',
                  label: 'Line & Text Reveal Speed',
                  min: 0.6,
                  max: 1.8,
                  step: 0.1,
                  val: style.lineAnimationSpeed,
                },
                {
                  id: 'cameraMotionIntensity',
                  label: 'Camera Motion Intensity',
                  min: 0,
                  max: 1.5,
                  step: 0.05,
                  val: style.cameraMotionIntensity,
                },
              ] as const
            ).map((ctrl) => (
              <div key={ctrl.id}>
                <div className="flex justify-between text-xs">
                  <label htmlFor={`slider-${ctrl.id}`} className="text-zinc-300">
                    {ctrl.label}
                  </label>
                  <span className="font-mono-tabular text-zinc-400">{ctrl.val.toFixed(2)}</span>
                </div>
                <input
                  id={`slider-${ctrl.id}`}
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={ctrl.val}
                  onChange={(e) =>
                    updateStyle({ [ctrl.id]: parseFloat(e.target.value) } as Partial<VisualStyleConfig>)
                  }
                  className="mt-1 w-full accent-amber-300"
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
