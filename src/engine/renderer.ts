/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  CharacterDef,
  ObjectDef,
  Project,
  Scene,
  VisualBeat,
  VisualStyleConfig,
} from '../types/studio';
import { FPS, getTimelinePositionAtFrame } from './timeline';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Particle {
  x: number;
  y: number;
  size: number;
  alpha: number;
  vx: number;
  vy: number;
  phase: number;
}

const PARTICLE_CACHE: Particle[] = (() => {
  const rand = mulberry32(42077);
  const list: Particle[] = [];
  for (let i = 0; i < 140; i++) {
    list.push({
      x: rand(),
      y: rand(),
      size: 0.7 + rand() * 1.8,
      alpha: 0.12 + rand() * 0.45,
      vx: (rand() - 0.5) * 0.004,
      vy: -0.002 - rand() * 0.005,
      phase: rand() * Math.PI * 2,
    });
  }
  return list;
})();

export interface RenderOptions {
  /** Overrides time/frame if rendering a single static scene preview */
  forceSceneId?: string;
  forceSceneProgress?: number;
}

/**
 * Deterministically renders any frame of a Project onto a Canvas2D context.
 * Scales seamlessly across 960x540 preview, 1920x1080 HD, 1080x1920 vertical, 1:1 square, and 4K.
 */
export function renderProjectFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  frameInput: number,
  width: number,
  height: number,
  options?: RenderOptions
): void {
  const style = project.visualStyle;
  const scenes = project.scenes;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Base background
  ctx.fillStyle = style.backgroundColor || '#030405';
  ctx.fillRect(0, 0, width, height);

  if (!scenes.length) {
    ctx.restore();
    return;
  }

  let activeScene: Scene;
  let activeBeat: VisualBeat;
  let sceneProgress: number;
  let beatProgress: number;
  let globalTimeSec: number;

  if (options?.forceSceneId) {
    const found = scenes.find((s) => s.id === options.forceSceneId) ?? scenes[0];
    activeScene = found;
    sceneProgress = clamp01(options.forceSceneProgress ?? 0.45);
    const localSec = sceneProgress * found.durationSec;
    const foundBeat =
      found.beats.find(
        (b, idx) =>
          idx === found.beats.length - 1 ||
          (localSec >= b.startOffsetSec && localSec < b.startOffsetSec + b.durationSec)
      ) ?? found.beats[0];
    activeBeat = foundBeat;
    beatProgress = foundBeat
      ? clamp01((localSec - foundBeat.startOffsetSec) / Math.max(0.1, foundBeat.durationSec))
      : sceneProgress;
    globalTimeSec = found.startTimeSec + localSec;
  } else {
    const pos = getTimelinePositionAtFrame(scenes, frameInput);
    if (!pos) {
      ctx.restore();
      return;
    }
    activeScene = pos.scene;
    activeBeat = pos.beat;
    sceneProgress = pos.sceneProgress;
    beatProgress = pos.beatProgress;
    globalTimeSec = pos.timeSec;
  }

  const unit = Math.min(width, height) / 1080;
  const isVertical = height > width * 1.1;
  const horizonY = isVertical ? height * 0.72 : height * 0.77;

  // Background ambient gradient & subtle light shift
  const lightLevel = activeBeat?.lightIntensity ?? 0.5;
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.42,
    width * 0.04,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78
  );
  const centerGlowAlpha = 0.03 + lightLevel * 0.06;
  bgGrad.addColorStop(0, `rgba(255, 255, 255, ${centerGlowAlpha.toFixed(3)})`);
  bgGrad.addColorStop(0.55, 'rgba(18, 22, 30, 0.25)');
  bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Camera transform calculation
  const cam = computeCameraTransform(
    activeScene.cameraMovement,
    sceneProgress,
    style.cameraMotionIntensity,
    width,
    height
  );

  // 1. Subtle drifting particles
  drawParticles(ctx, globalTimeSec, width, height, style);

  // 2. Apply virtual camera transform for world elements (grid, objects, characters)
  ctx.save();
  ctx.translate(width / 2 + cam.tx, height / 2 + cam.ty);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-width / 2, -height / 2);

  // Perspective grid floor
  if (style.gridVisible) {
    drawPerspectiveGrid(ctx, width, height, horizonY, cam.tx, style, unit);
  } else {
    // Clean subtle horizon ground line even when full perspective grid is off
    ctx.save();
    const grad = ctx.createLinearGradient(width * 0.08, horizonY, width * 0.92, horizonY);
    grad.addColorStop(0, 'rgba(245,245,245,0)');
    grad.addColorStop(0.15, 'rgba(245,245,245,0.28)');
    grad.addColorStop(0.85, 'rgba(245,245,245,0.28)');
    grad.addColorStop(1, 'rgba(245,245,245,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(1, 1.4 * unit);
    ctx.beginPath();
    ctx.moveTo(width * 0.08, horizonY);
    ctx.lineTo(width * 0.92, horizonY);
    ctx.stroke();
    ctx.restore();
  }

  // Storm atmosphere if beat has stormIntensity > 0
  if (activeBeat.stormIntensity > 0.05) {
    drawStormAtmosphere(
      ctx,
      width,
      height,
      horizonY,
      globalTimeSec,
      activeBeat.stormIntensity,
      style,
      unit
    );
  }

  // Symbolic objects
  const animSpeed = style.lineAnimationSpeed || 1;
  const drawProg = easeOutCubic(clamp01(beatProgress * 1.45 * animSpeed));
  for (const obj of activeBeat.objects) {
    drawMetaphorObject(
      ctx,
      obj,
      width,
      height,
      horizonY,
      globalTimeSec,
      drawProg,
      activeBeat.stormIntensity,
      style,
      unit
    );
  }

  // Characters
  for (const char of activeBeat.characters) {
    drawCharacter(
      ctx,
      char,
      width,
      height,
      horizonY,
      globalTimeSec,
      beatProgress,
      style,
      unit
    );
  }

  ctx.restore(); // end camera transform

  // 3. Vignette framing
  if (style.vignetteStrength > 0.02) {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${(style.vignetteStrength * 0.72).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  // 4. Kinetic Typography (stays crisp in screen-space margins)
  drawKineticTypography(
    ctx,
    activeScene,
    activeBeat,
    beatProgress,
    width,
    height,
    isVertical,
    style,
    unit
  );

  // 5. Scene Transition & Ending Fade
  const totalFrames = scenes[scenes.length - 1].endFrame;
  const fadeAlpha = computeTransitionFade(
    activeScene,
    sceneProgress,
    frameInput,
    totalFrames,
    style.transitionStyle
  );
  if (fadeAlpha > 0.005) {
    ctx.fillStyle = `rgba(3, 4, 5, ${fadeAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

function computeCameraTransform(
  movement: Scene['cameraMovement'],
  progress: number,
  intensity: number,
  width: number,
  height: number
): { scale: number; tx: number; ty: number } {
  const t = easeInOutCubic(progress);
  const k = intensity;
  switch (movement) {
    case 'slow_push_in':
      return { scale: 1 + 0.065 * k * t, tx: 0, ty: -height * 0.01 * k * t };
    case 'slow_pull_back':
      return { scale: 1 + 0.065 * k * (1 - t), tx: 0, ty: 0 };
    case 'horizontal_track_right':
      return { scale: 1 + 0.03 * k, tx: -width * 0.035 * k * (t - 0.5), ty: 0 };
    case 'horizontal_track_left':
      return { scale: 1 + 0.03 * k, tx: width * 0.035 * k * (t - 0.5), ty: 0 };
    case 'vertical_track_up':
      return { scale: 1 + 0.03 * k, tx: 0, ty: height * 0.025 * k * t };
    case 'focus_object':
      return { scale: 1 + 0.08 * k * t, tx: -width * 0.015 * k * t, ty: 0 };
    case 'wide_to_medium':
      return { scale: 0.96 + 0.08 * k * t, tx: 0, ty: 0 };
    case 'subtle_parallax':
      return {
        scale: 1 + 0.025 * k,
        tx: Math.sin(t * Math.PI) * width * 0.015 * k,
        ty: 0,
      };
    case 'static':
    default:
      return { scale: 1, tx: 0, ty: 0 };
  }
}

function computeTransitionFade(
  scene: Scene,
  sceneProgress: number,
  globalFrame: number,
  totalFrames: number,
  defaultStyle: VisualStyleConfig['transitionStyle']
): number {
  const trans = scene.transitionIn || defaultStyle;
  let alpha = 0;

  const inFrames = trans === 'cut' ? 0 : trans === 'dip_to_black' ? 14 : 10;
  const sceneElapsedFrames = sceneProgress * scene.durationFrames;
  if (inFrames > 0 && sceneElapsedFrames < inFrames) {
    const p = sceneElapsedFrames / inFrames;
    alpha = Math.max(alpha, 1 - easeOutCubic(p));
  }

  // Final fade out at very end of video (last 22 frames)
  const remaining = totalFrames - 1 - globalFrame;
  if (remaining < 22) {
    const p = 1 - Math.max(0, remaining) / 22;
    alpha = Math.max(alpha, easeInOutCubic(p));
  }

  return clamp01(alpha);
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  width: number,
  height: number,
  style: VisualStyleConfig
): void {
  const count = Math.round(PARTICLE_CACHE.length * clamp01(style.particleIntensity / 1.2));
  if (count <= 0) return;

  ctx.save();
  for (let i = 0; i < count; i++) {
    const p = PARTICLE_CACHE[i];
    const px = ((p.x + p.vx * timeSec + 10) % 1) * width;
    const py = ((p.y + p.vy * timeSec + 10) % 1) * height;
    const twinkle = 0.65 + 0.35 * Math.sin(timeSec * 1.4 + p.phase);
    const alpha = p.alpha * twinkle * Math.min(1, style.particleIntensity);
    ctx.fillStyle = `rgba(245, 245, 245, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, p.size * (width / 1920 + 0.45), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPerspectiveGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  horizonY: number,
  panX: number,
  style: VisualStyleConfig,
  unit: number
): void {
  ctx.save();
  const baseOpacity = clamp01(style.gridOpacity);
  const vanishX = width * 0.5 + panX * 0.15;
  const floorHeight = height - horizonY;

  // Clip below horizon
  ctx.beginPath();
  ctx.rect(-width * 0.2, horizonY, width * 1.4, floorHeight + height * 0.2);
  ctx.clip();

  // Subtle depth gradient on floor
  const floorGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  floorGrad.addColorStop(0, `rgba(255, 255, 255, ${(baseOpacity * 0.08).toFixed(3)})`);
  floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, horizonY, width, floorHeight);

  // Horizontal depth subdivisions (wider toward foreground)
  const hLines = 9;
  for (let i = 0; i <= hLines; i++) {
    const t = i / hLines;
    const y = horizonY + Math.pow(t, 1.85) * floorHeight * 1.05;
    const lineAlpha = baseOpacity * (0.25 + 0.75 * t);
    ctx.strokeStyle = `rgba(235, 238, 245, ${lineAlpha.toFixed(3)})`;
    ctx.lineWidth = (i === 0 ? 1.6 : 1.0) * unit;
    ctx.beginPath();
    ctx.moveTo(-width * 0.1, y);
    ctx.lineTo(width * 1.1, y);
    ctx.stroke();
  }

  // Converging perspective rays
  const cols = 16;
  const spread = width * 1.45 * style.gridPerspectiveStrength;
  for (let i = -cols; i <= cols; i++) {
    const ratio = i / cols;
    const bottomX = vanishX + ratio * spread;
    const edgeFade = Math.max(0.15, 1 - Math.abs(ratio) * 0.7);
    const grad = ctx.createLinearGradient(vanishX, horizonY, bottomX, height);
    grad.addColorStop(0, `rgba(235, 238, 245, ${(baseOpacity * 0.15 * edgeFade).toFixed(3)})`);
    grad.addColorStop(1, `rgba(235, 238, 245, ${(baseOpacity * 0.9 * edgeFade).toFixed(3)})`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.0 * unit;
    ctx.beginPath();
    ctx.moveTo(vanishX, horizonY);
    ctx.lineTo(bottomX, height * 1.05);
    ctx.stroke();
  }

  ctx.restore();
}

function drawStormAtmosphere(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  horizonY: number,
  timeSec: number,
  stormIntensity: number,
  style: VisualStyleConfig,
  unit: number
): void {
  ctx.save();
  const count = Math.round(14 * stormIntensity);
  ctx.strokeStyle = `rgba(245, 245, 245, ${(0.08 + stormIntensity * 0.12).toFixed(3)})`;
  ctx.lineWidth = 1.2 * unit;

  for (let i = 0; i < count; i++) {
    const seed = (i * 0.173 + timeSec * (0.45 + stormIntensity * 0.4)) % 1;
    const sx = ((i * 0.29 + 0.1) % 1) * width;
    const sy = height * 0.18 + seed * (horizonY - height * 0.15);
    const len = (40 + (i % 4) * 28) * unit;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - len * 0.65, sy + len * 0.55);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCharacter(
  ctx: CanvasRenderingContext2D,
  char: CharacterDef,
  width: number,
  height: number,
  horizonY: number,
  timeSec: number,
  beatProgress: number,
  style: VisualStyleConfig,
  unit: number
): void {
  const cx =
    char.moveTargetX !== undefined
      ? (char.x + (char.moveTargetX - char.x) * easeInOutCubic(beatProgress)) * width
      : char.x * width;
  const baseY =
    char.y !== undefined
      ? char.y <= 0.78 && Math.abs(char.y - 0.77) < 0.03
        ? horizonY
        : char.y * height
      : horizonY;

  const scale = char.scale * style.characterScale * unit;
  const isJesus = char.type === 'jesus';
  const isGiant = char.type === 'giant';
  const isDisciple = char.type === 'disciple';

  ctx.save();
  ctx.globalAlpha = clamp01(char.opacity);

  const glowRadius = (12 + char.glow * 24 * style.glowIntensity) * unit;
  const mainColor = isJesus
    ? style.accentColor === '#E5E7EB'
      ? '#FFFFFF'
      : style.accentColor
    : isDisciple
      ? '#D0D4DC'
      : style.primaryColor;

  // Ground shadow / luminous puddle under figure
  ctx.save();
  const shadowGrad = ctx.createRadialGradient(cx, baseY, 2 * scale, cx, baseY, 44 * scale);
  shadowGrad.addColorStop(
    0,
    `rgba(255, 255, 255, ${(0.18 * char.glow * style.glowIntensity).toFixed(3)})`
  );
  shadowGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 2 * scale, 42 * scale, 10 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Dotted path trail behind walking character
  if (char.pose === 'walking' || char.pose === 'following_path') {
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 245, 245, 0.35)';
    ctx.lineWidth = 2.5 * scale;
    ctx.setLineDash([10 * scale, 10 * scale]);
    ctx.beginPath();
    ctx.moveTo(cx - 190 * scale, baseY);
    ctx.lineTo(cx - 26 * scale, baseY);
    ctx.stroke();
    ctx.restore();
  }

  ctx.shadowColor = mainColor;
  ctx.shadowBlur = glowRadius;

  if (isJesus) {
    drawJesusFigure(ctx, cx, baseY, scale, char, timeSec, mainColor, style);
  } else if (style.characterDesign === 'articulated_minimal' && !isGiant) {
    drawArticulatedFigure(ctx, cx, baseY, scale, char, timeSec, mainColor);
  } else {
    drawCapsuleFigure(ctx, cx, baseY, scale, char, timeSec, mainColor);
  }

  // Subtle character label underneath (skip inside boats so hull lines stay clean)
  if (char.label && char.y > 0.72) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = isJesus ? '#F5F5F5' : 'rgba(212, 216, 224, 0.78)';
    ctx.font = `600 ${Math.round(16 * scale)}px "DM Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(char.label.toUpperCase(), cx, baseY + 28 * scale);
  }

  ctx.restore();
}

function drawCapsuleFigure(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  scale: number,
  char: CharacterDef,
  timeSec: number,
  color: string
): void {
  const breathe = Math.sin(timeSec * 2.2) * 1.5 * scale;
  const walkBob =
    char.pose === 'walking' || char.pose === 'running' || char.pose === 'following_path'
      ? Math.abs(Math.sin(timeSec * 6)) * 4 * scale
      : 0;
  const dir = char.facing === 'left' ? -1 : char.facing === 'right' ? 1 : 0;

  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  if (char.pose === 'kneeling' || char.pose === 'praying') {
    // Kneeling capsule posture (matches reference-02 praying figure)
    const bodyW = 36 * scale;
    const bodyH = 54 * scale;
    const yTop = baseY - bodyH;

    // Kneeling base
    ctx.beginPath();
    ctx.roundRect(cx - bodyW / 2 - 4 * scale, baseY - 16 * scale, bodyW + 14 * scale, 16 * scale, 8 * scale);
    ctx.fill();

    // Slightly leaned torso
    ctx.save();
    ctx.translate(cx, baseY - 10 * scale);
    ctx.rotate(dir * 0.1);
    ctx.beginPath();
    ctx.roundRect(-bodyW / 2, -bodyH + 10 * scale, bodyW, bodyH - 8 * scale, [18 * scale, 18 * scale, 6 * scale, 6 * scale]);
    ctx.fill();

    // Folded praying hands silhouette
    ctx.lineWidth = 4 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(dir * 12 * scale, -bodyH * 0.45);
    ctx.lineTo(dir * 26 * scale, -bodyH * 0.62);
    ctx.stroke();

    // Head
    ctx.beginPath();
    ctx.arc(dir * 4 * scale, -bodyH - 12 * scale, 13 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (char.pose === 'praying') {
      // Subtle radiating lines like reference-02
      ctx.save();
      ctx.strokeStyle = 'rgba(245,245,245,0.45)';
      ctx.lineWidth = 1.4 * scale;
      for (let i = 0; i < 9; i++) {
        const angle = -Math.PI * 0.85 + (i / 8) * Math.PI * 0.7;
        const r1 = 38 * scale;
        const r2 = 62 * scale;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r1, yTop - 10 * scale + Math.sin(angle) * r1);
        ctx.lineTo(cx + Math.cos(angle) * r2, yTop - 10 * scale + Math.sin(angle) * r2);
        ctx.stroke();
      }
      ctx.restore();
    }
    return;
  }

  if (char.pose === 'sitting' || char.pose === 'falling') {
    const bodyW = 36 * scale;
    const bodyH = 50 * scale;
    ctx.beginPath();
    ctx.roundRect(cx - bodyW / 2, baseY - bodyH, bodyW, bodyH, [18 * scale, 18 * scale, 8 * scale, 8 * scale]);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx + dir * 2 * scale, baseY - bodyH - 17 * scale, 13 * scale, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Upright capsule figure (iconic reference-02 silhouette)
  const bodyW = 40 * scale;
  const bodyH = 74 * scale;
  const topY = baseY - bodyH - walkBob + breathe;

  ctx.beginPath();
  ctx.roundRect(
    cx - bodyW / 2,
    topY,
    bodyW,
    bodyH - walkBob * 0.3,
    [20 * scale, 20 * scale, 10 * scale, 10 * scale]
  );
  ctx.fill();

  // Subtle head tilt if looking upward/downward
  const headOffsetY =
    char.pose === 'looking_upward'
      ? -22 * scale
      : char.pose === 'looking_downward'
        ? -14 * scale
        : -18 * scale;
  const headOffsetX = dir * 3 * scale;

  ctx.beginPath();
  ctx.arc(cx + headOffsetX, topY + headOffsetY, 14 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Reaching arm if pose === 'reaching' or 'reaching_other' or 'carrying'
  if (char.pose === 'reaching' || char.pose === 'reaching_other') {
    ctx.lineWidth = 4.5 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + dir * 10 * scale, topY + 22 * scale);
    ctx.lineTo(cx + (dir || 1) * 42 * scale, topY + 4 * scale);
    ctx.stroke();
  }
}

function drawArticulatedFigure(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  scale: number,
  char: CharacterDef,
  timeSec: number,
  color: string
): void {
  const dir = char.facing === 'left' ? -1 : 1;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 4.2 * scale;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const stride =
    char.pose === 'walking' || char.pose === 'running'
      ? Math.sin(timeSec * (char.pose === 'running' ? 10 : 6)) * 16 * scale
      : 10 * scale;

  const hipY = baseY - 40 * scale;
  const shoulderY = baseY - 82 * scale;
  const headY = baseY - 102 * scale;

  // Legs
  ctx.beginPath();
  if (char.pose === 'kneeling' || char.pose === 'praying') {
    ctx.moveTo(cx, hipY + 14 * scale);
    ctx.lineTo(cx - dir * 14 * scale, baseY - 4 * scale);
    ctx.lineTo(cx - dir * 28 * scale, baseY - 4 * scale);
  } else {
    ctx.moveTo(cx, hipY);
    ctx.lineTo(cx - stride, baseY);
    ctx.moveTo(cx, hipY);
    ctx.lineTo(cx + stride, baseY);
  }
  ctx.stroke();

  // Torso
  ctx.beginPath();
  ctx.moveTo(cx, hipY);
  ctx.lineTo(cx + dir * 2 * scale, shoulderY);
  ctx.stroke();

  // Arms
  ctx.beginPath();
  if (char.pose === 'reaching' || char.pose === 'looking_upward') {
    ctx.moveTo(cx, shoulderY + 6 * scale);
    ctx.lineTo(cx + dir * 28 * scale, shoulderY - 18 * scale);
  } else if (char.pose === 'praying') {
    ctx.moveTo(cx, shoulderY + 8 * scale);
    ctx.lineTo(cx + dir * 18 * scale, shoulderY + 18 * scale);
    ctx.lineTo(cx + dir * 22 * scale, shoulderY + 4 * scale);
  } else {
    ctx.moveTo(cx, shoulderY + 6 * scale);
    ctx.lineTo(cx - stride * 0.7, hipY + 4 * scale);
    ctx.moveTo(cx, shoulderY + 6 * scale);
    ctx.lineTo(cx + stride * 0.7, hipY + 4 * scale);
  }
  ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.arc(cx + dir * 2 * scale, headY, 12 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function drawJesusFigure(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  scale: number,
  char: CharacterDef,
  timeSec: number,
  color: string,
  style: VisualStyleConfig
): void {
  const breathe = Math.sin(timeSec * 1.8) * 1.2 * scale;
  const dir = char.facing === 'left' ? -1 : char.facing === 'right' ? 1 : 0;

  // Reverent radial halo rings behind Jesus
  ctx.save();
  const haloY = baseY - 104 * scale + breathe;
  const haloGrad = ctx.createRadialGradient(cx, haloY, 4 * scale, cx, haloY, 72 * scale);
  haloGrad.addColorStop(0, `rgba(255, 250, 235, ${(0.28 * style.glowIntensity).toFixed(3)})`);
  haloGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(cx, haloY, 72 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 250, 238, 0.35)';
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.arc(cx, haloY, 26 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Dignified flowing robe silhouette (historical outer mantle + tunic)
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  const isSeated = char.pose === 'sitting';
  const robeHeight = isSeated ? 64 * scale : 96 * scale;
  const topY = baseY - robeHeight + breathe;

  // Flowing robe body (tapered shoulders widening gently to hem)
  ctx.beginPath();
  ctx.moveTo(cx - 16 * scale, topY + 12 * scale);
  ctx.quadraticCurveTo(cx, topY, cx + 16 * scale, topY + 12 * scale);
  ctx.lineTo(cx + 28 * scale, baseY);
  ctx.quadraticCurveTo(cx, baseY + 3 * scale, cx - 28 * scale, baseY);
  ctx.closePath();
  ctx.fill();

  // Subtle draped mantle line across chest for historical distinction
  ctx.strokeStyle = style.backgroundColor || '#030405';
  ctx.lineWidth = 2.0 * scale;
  ctx.beginPath();
  ctx.moveTo(cx - 14 * scale, topY + 18 * scale);
  ctx.quadraticCurveTo(cx + 2 * scale, topY + 42 * scale, cx + 22 * scale, baseY - 10 * scale);
  ctx.stroke();

  // Outstretched commanding/welcoming arm when reaching
  if (char.pose === 'reaching' || char.pose === 'standing') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 5 * scale;
    ctx.lineCap = 'round';
    const reachDir = dir !== 0 ? dir : -1;
    if (char.pose === 'reaching') {
      ctx.beginPath();
      ctx.moveTo(cx + reachDir * 10 * scale, topY + 24 * scale);
      ctx.lineTo(cx + reachDir * 44 * scale, topY + 12 * scale);
      ctx.stroke();
    }
  }

  // Head
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, topY - 14 * scale, 13.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMetaphorObject(
  ctx: CanvasRenderingContext2D,
  obj: ObjectDef,
  width: number,
  height: number,
  horizonY: number,
  timeSec: number,
  drawProg: number,
  stormIntensity: number,
  style: VisualStyleConfig,
  unit: number
): void {
  if (obj.metaphor === 'none') return;

  const ox = obj.x * width;
  const oy = Math.abs(obj.y - 0.77) < 0.03 ? horizonY : obj.y * height;
  const s = obj.scale * unit;

  ctx.save();
  ctx.strokeStyle = style.primaryColor;
  ctx.fillStyle = style.primaryColor;
  ctx.lineWidth = style.strokeThickness * unit;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = style.primaryColor;
  ctx.shadowBlur = 10 * style.glowIntensity * unit;

  switch (obj.metaphor) {
    case 'cross_rays': {
      // Expanding radial rays behind the cross
      const rayCount = 28;
      const maxR = 290 * s * drawProg;
      ctx.save();
      ctx.strokeStyle = `rgba(245, 245, 245, ${(0.22 * drawProg).toFixed(3)})`;
      ctx.lineWidth = 1.2 * unit;
      ctx.shadowBlur = 0;
      for (let i = 0; i < rayCount; i++) {
        const angle = (i / rayCount) * Math.PI * 2 + timeSec * 0.03;
        const innerR = 38 * s;
        const outerR = innerR + maxR * (0.7 + 0.3 * Math.sin(i * 1.7 + timeSec * 0.8));
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(angle) * innerR, oy - 30 * s + Math.sin(angle) * innerR);
        ctx.lineTo(ox + Math.cos(angle) * outerR, oy - 30 * s + Math.sin(angle) * outerR);
        ctx.stroke();
      }
      ctx.restore();

      // Cross drawn cleanly with fine glowing lines
      const vLen = 220 * s * clamp01(drawProg * 1.2);
      const hLen = 136 * s * clamp01((drawProg - 0.2) * 1.3);
      ctx.lineWidth = (style.strokeThickness + 3.2) * unit;
      ctx.beginPath();
      ctx.moveTo(ox, oy + 95 * s);
      ctx.lineTo(ox, oy + 95 * s - vLen);
      ctx.stroke();

      if (hLen > 0) {
        ctx.beginPath();
        ctx.moveTo(ox - hLen / 2, oy - 48 * s);
        ctx.lineTo(ox + hLen / 2, oy - 48 * s);
        ctx.stroke();
      }
      break;
    }

    case 'storm_waves': {
      const calmFactor = obj.stateVariant === 'calm' ? 0.1 : Math.max(0.2, stormIntensity);
      const waveAmp = (10 + 34 * calmFactor) * s;
      for (let layer = 0; layer < 3; layer++) {
        const yBase = horizonY - 8 * s + layer * 14 * s;
        const alpha = (0.75 - layer * 0.2) * drawProg;
        ctx.strokeStyle = `rgba(245, 245, 245, ${alpha.toFixed(3)})`;
        ctx.lineWidth = (2.2 - layer * 0.4) * unit;
        ctx.beginPath();
        for (let x = 0; x <= width; x += 18) {
          const norm = x / width;
          const phase = timeSec * (2.6 - layer * 0.4) + layer * 1.6;
          const wy = yBase + Math.sin(norm * Math.PI * 6 + phase) * waveAmp * (1 - layer * 0.2);
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
      break;
    }

    case 'boat_sea': {
      const isCalm = obj.stateVariant === 'calm';
      const effectiveStorm = isCalm ? 0.04 : Math.max(0.25, stormIntensity);
      const waveAmp = (4 + 24 * effectiveStorm) * s;
      const tilt = isCalm ? 0 : Math.sin(timeSec * 2.1) * 0.08 * effectiveStorm;

      // Sea waves across screen
      for (let layer = 0; layer < 3; layer++) {
        const yBase = horizonY - 10 * s + layer * 15 * s;
        ctx.strokeStyle = `rgba(245, 245, 245, ${(0.8 - layer * 0.22).toFixed(3)})`;
        ctx.lineWidth = (2.4 - layer * 0.5) * unit;
        ctx.beginPath();
        for (let x = 0; x <= width; x += 16) {
          const norm = x / width;
          const wy =
            yBase +
            Math.sin(norm * Math.PI * 5.5 + timeSec * (isCalm ? 0.8 : 2.8) + layer) *
              waveAmp *
              (1 - layer * 0.25);
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }

      // Calm expanding ring when Jesus speaks peace
      if (isCalm) {
        const pulse = (timeSec * 0.5) % 1;
        ctx.save();
        ctx.strokeStyle = `rgba(245, 245, 245, ${(0.35 * (1 - pulse)).toFixed(3)})`;
        ctx.lineWidth = 1.4 * unit;
        ctx.beginPath();
        ctx.ellipse(ox, oy - 35 * s, (120 + pulse * 260) * s, (30 + pulse * 60) * s, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Minimalist wooden boat hull
      ctx.save();
      ctx.translate(ox, oy - 22 * s);
      ctx.rotate(tilt);
      ctx.fillStyle = style.backgroundColor || '#030405';
      ctx.strokeStyle = style.primaryColor;
      ctx.lineWidth = 3 * unit;
      ctx.beginPath();
      ctx.moveTo(-200 * s, -24 * s);
      ctx.lineTo(200 * s, -24 * s);
      ctx.quadraticCurveTo(155 * s, 34 * s, 108 * s, 36 * s);
      ctx.lineTo(-108 * s, 36 * s);
      ctx.quadraticCurveTo(-155 * s, 34 * s, -200 * s, -24 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Boat plank accent line
      ctx.lineWidth = 1.4 * unit;
      ctx.strokeStyle = 'rgba(245,245,245,0.45)';
      ctx.beginPath();
      ctx.moveTo(-165 * s, 2 * s);
      ctx.lineTo(165 * s, 2 * s);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'question_rings': {
      // Concentric circles + glowing ? (matches reference-02)
      for (let r = 1; r <= 4; r++) {
        const radius = (48 + r * 26) * s * drawProg;
        const rot = timeSec * (r % 2 === 0 ? 0.35 : -0.25);
        ctx.save();
        ctx.strokeStyle = `rgba(245, 245, 245, ${(0.45 - r * 0.08).toFixed(3)})`;
        ctx.lineWidth = 1.4 * unit;
        ctx.beginPath();
        ctx.ellipse(ox, oy, radius, radius * 0.92, rot, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.font = `800 ${Math.round(92 * s)}px "Montserrat", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(245,245,245,${drawProg.toFixed(3)})`;
      ctx.fillText('?', ox, oy + 4 * s);
      break;
    }

    case 'staircase': {
      // Ascending staircase + concentric rings at top (matches reference-02)
      const steps = 6;
      const stepW = 58 * s;
      const stepH = 38 * s;
      const startX = ox - (steps * stepW) / 2;
      const startY = horizonY;

      // Concentric destination rings at top right
      const topX = startX + steps * stepW;
      const topY = startY - steps * stepH;
      ctx.save();
      ctx.shadowBlur = 0;
      for (let r = 1; r <= 3; r++) {
        ctx.strokeStyle = `rgba(245,245,245,${(0.28 - r * 0.06).toFixed(3)})`;
        ctx.lineWidth = 1.2 * unit;
        ctx.beginPath();
        ctx.arc(topX - 20 * s, topY + 20 * s, r * 42 * s * drawProg, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      const visibleSteps = steps * drawProg;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      for (let i = 0; i < steps; i++) {
        if (i > visibleSteps) break;
        const frac = clamp01(visibleSteps - i);
        const sx = startX + i * stepW;
        const sy = startY - i * stepH;
        ctx.lineTo(sx, sy - stepH * frac);
        if (frac > 0.5) {
          ctx.lineTo(sx + stepW * clamp01((frac - 0.5) * 2), sy - stepH);
        }
      }
      ctx.stroke();
      break;
    }

    case 'mountain_flag': {
      // Giant mountain peak with summit flag (matches reference-02)
      const baseW = 460 * s;
      const peakH = 260 * s * drawProg;
      ctx.beginPath();
      ctx.moveTo(ox - baseW / 2, horizonY);
      ctx.lineTo(ox - 20 * s, horizonY - peakH);
      ctx.lineTo(ox + 95 * s, horizonY - peakH * 0.45);
      ctx.lineTo(ox + 160 * s, horizonY - peakH * 0.72);
      ctx.lineTo(ox + baseW / 2, horizonY);
      ctx.stroke();

      if (drawProg > 0.7) {
        const flagY = horizonY - peakH;
        ctx.beginPath();
        ctx.moveTo(ox - 20 * s, flagY);
        ctx.lineTo(ox - 20 * s, flagY - 46 * s);
        ctx.lineTo(ox + 18 * s, flagY - 34 * s);
        ctx.lineTo(ox - 20 * s, flagY - 22 * s);
        ctx.stroke();
      }
      break;
    }

    case 'giant_silhouette': {
      const giantScale = 2.4 * s * drawProg;
      ctx.fillStyle = 'rgba(215, 220, 230, 0.9)';
      ctx.beginPath();
      ctx.roundRect(ox - 34 * giantScale, horizonY - 82 * giantScale, 68 * giantScale, 82 * giantScale, [
        34 * giantScale,
        34 * giantScale,
        12 * giantScale,
        12 * giantScale,
      ]);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ox, horizonY - 104 * giantScale, 20 * giantScale, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'bills_past_due':
    case 'receipt_paid': {
      const boxW = 190 * s;
      const boxH = 120 * s;
      const stack = obj.metaphor === 'bills_past_due' ? 3 : 1;
      for (let i = stack - 1; i >= 0; i--) {
        const dx = ox - boxW / 2 - i * 16 * s;
        const dy = oy - boxH / 2 - i * 16 * s;
        ctx.fillStyle = style.backgroundColor || '#030405';
        ctx.fillRect(dx, dy, boxW * drawProg, boxH);
        ctx.strokeRect(dx, dy, boxW * drawProg, boxH);
      }
      if (drawProg > 0.6) {
        ctx.font = `700 ${Math.round(22 * s)}px "Montserrat", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = style.primaryColor;
        ctx.fillText(
          obj.label || (obj.metaphor === 'bills_past_due' ? 'PAST DUE' : 'RECEIPT'),
          ox,
          oy + 8 * s
        );
      }
      break;
    }

    case 'broken_chains': {
      const gap = (obj.stateVariant === 'broken' ? 42 : 42 * drawProg) * s;
      ctx.lineWidth = 5 * unit;
      // Left links
      ctx.beginPath();
      ctx.roundRect(ox - 130 * s - gap, oy - 18 * s, 70 * s, 36 * s, 18 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(ox - 78 * s - gap, oy - 18 * s, 60 * s, 36 * s, 18 * s);
      ctx.stroke();
      // Right links
      ctx.beginPath();
      ctx.roundRect(ox + 18 * s + gap, oy - 18 * s, 60 * s, 36 * s, 18 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(ox + 60 * s + gap, oy - 18 * s, 70 * s, 36 * s, 18 * s);
      ctx.stroke();
      break;
    }

    case 'closed_box':
    case 'open_door_light':
    case 'empty_tomb': {
      const w = 150 * s;
      const h = 190 * s;
      if (obj.metaphor === 'empty_tomb') {
        ctx.beginPath();
        ctx.arc(ox, horizonY - 50 * s, 80 * s, Math.PI, 0);
        ctx.lineTo(ox + 80 * s, horizonY);
        ctx.lineTo(ox - 80 * s, horizonY);
        ctx.closePath();
        ctx.stroke();
        // Rolled stone
        ctx.beginPath();
        ctx.arc(ox + 115 * s, horizonY - 46 * s, 46 * s, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeRect(ox - w / 2, horizonY - h, w * drawProg, h);
        if (obj.metaphor === 'open_door_light') {
          const beam = ctx.createLinearGradient(ox, horizonY - h, ox, horizonY);
          beam.addColorStop(0, 'rgba(255,255,255,0.35)');
          beam.addColorStop(1, 'rgba(255,255,255,0.06)');
          ctx.fillStyle = beam;
          ctx.fillRect(ox - w * 0.45, horizonY - h + 4 * s, w * 0.9, h - 4 * s);
        }
      }
      break;
    }

    case 'narrow_path':
    case 'crossroads': {
      // Perspective glowing pathway leading to horizon light
      ctx.save();
      const grad = ctx.createLinearGradient(ox, horizonY, ox, horizonY + 180 * s);
      grad.addColorStop(0, 'rgba(245, 245, 245, 0.75)');
      grad.addColorStop(1, 'rgba(245, 245, 245, 0.1)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.6 * unit;
      ctx.beginPath();
      ctx.moveTo(ox - 16 * s, horizonY);
      ctx.lineTo(ox - 120 * s, horizonY + 190 * s);
      ctx.moveTo(ox + 16 * s, horizonY);
      ctx.lineTo(ox + 120 * s, horizonY + 190 * s);
      ctx.stroke();

      // Horizon destination light orb
      const orbGrad = ctx.createRadialGradient(ox, horizonY - 12 * s, 2, ox, horizonY - 12 * s, 80 * s);
      orbGrad.addColorStop(0, 'rgba(255,255,255,0.55)');
      orbGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(ox, horizonY - 12 * s, 80 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'lamp_darkness': {
      const lampY = oy - 20 * s;
      // Warm soft light cone
      const cone = ctx.createRadialGradient(ox, lampY, 4 * s, ox, lampY, 210 * s * drawProg);
      cone.addColorStop(0, 'rgba(255, 248, 225, 0.48)');
      cone.addColorStop(0.5, 'rgba(255, 248, 225, 0.12)');
      cone.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.arc(ox, lampY, 210 * s * drawProg, 0, Math.PI * 2);
      ctx.fill();

      // Minimalist lantern outline
      ctx.strokeRect(ox - 18 * s, lampY - 26 * s, 36 * s, 52 * s);
      ctx.beginPath();
      ctx.arc(ox, lampY, 7 * s, 0, Math.PI * 2);
      ctx.fillStyle = style.primaryColor;
      ctx.fill();
      break;
    }

    case 'cracked_heart_restored': {
      const hr = 78 * s * drawProg;
      ctx.beginPath();
      ctx.moveTo(ox, oy + hr * 0.75);
      ctx.bezierCurveTo(ox - hr * 1.4, oy - hr * 0.1, ox - hr * 0.7, oy - hr * 1.05, ox, oy - hr * 0.35);
      ctx.bezierCurveTo(ox + hr * 0.7, oy - hr * 1.05, ox + hr * 1.4, oy - hr * 0.1, ox, oy + hr * 0.75);
      ctx.stroke();
      break;
    }

    case 'growing_seed_tree': {
      const h = 175 * s * drawProg;
      ctx.beginPath();
      ctx.moveTo(ox, horizonY);
      ctx.lineTo(ox, horizonY - h);
      if (drawProg > 0.4) {
        ctx.moveTo(ox, horizonY - h * 0.55);
        ctx.lineTo(ox - 46 * s, horizonY - h * 0.82);
        ctx.moveTo(ox, horizonY - h * 0.68);
        ctx.lineTo(ox + 48 * s, horizonY - h * 0.92);
      }
      ctx.stroke();
      break;
    }

    case 'balance_scale': {
      const tilt = Math.sin(timeSec * 1.4) * 0.12;
      ctx.beginPath();
      ctx.moveTo(ox - 60 * s, horizonY);
      ctx.lineTo(ox + 60 * s, horizonY);
      ctx.moveTo(ox, horizonY);
      ctx.lineTo(ox, horizonY - 150 * s);
      ctx.stroke();
      ctx.save();
      ctx.translate(ox, horizonY - 150 * s);
      ctx.rotate(tilt);
      ctx.beginPath();
      ctx.moveTo(-120 * s, 0);
      ctx.lineTo(120 * s, 0);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'pray_work_divider': {
      ctx.beginPath();
      ctx.moveTo(ox, height * 0.35);
      ctx.lineTo(ox, horizonY + 40 * s);
      ctx.stroke();
      break;
    }

    case 'spotlight_beam': {
      const beamGrad = ctx.createLinearGradient(ox, height * 0.18, ox, horizonY);
      beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
      beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0.03)');
      ctx.fillStyle = beamGrad;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(ox - 24 * s, height * 0.18);
      ctx.lineTo(ox + 24 * s, height * 0.18);
      ctx.lineTo(ox + 95 * s, horizonY);
      ctx.lineTo(ox - 95 * s, horizonY);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'water_walk_ripple': {
      for (let i = 0; i < 3; i++) {
        const p = ((timeSec * 0.45 + i * 0.33) % 1);
        ctx.strokeStyle = `rgba(245,245,245,${(0.6 * (1 - p)).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(ox, horizonY, (32 + p * 120) * s, (8 + p * 28) * s, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'clock_time': {
      const r = 74 * s;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.stroke();
      const angle = timeSec * 1.4;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(angle) * r * 0.72, oy + Math.sin(angle) * r * 0.72);
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(angle * 0.15) * r * 0.48, oy + Math.sin(angle * 0.15) * r * 0.48);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function drawKineticTypography(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  beat: VisualBeat,
  beatProgress: number,
  width: number,
  height: number,
  isVertical: boolean,
  style: VisualStyleConfig,
  unit: number
): void {
  const rawText = (beat.onScreenText || scene.onScreenHeadline || '').trim().toUpperCase();
  if (!rawText) return;

  const animSpeed = style.lineAnimationSpeed || 1;
  const t = easeOutCubic(clamp01(beatProgress * 3.2 * animSpeed));

  ctx.save();
  const baseFontPx = Math.round(
    (isVertical ? 54 : 68) * style.typographyScale * unit
  );
  ctx.font = `800 ${baseFontPx}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const maxLineW = width * (isVertical ? 0.86 : 0.82);
  const lines = wrapText(ctx, rawText, maxLineW);
  const lineHeight = baseFontPx * 1.18;
  const topY = height * style.textTopMargin + (1 - t) * 18 * unit;

  // Word-by-word reveal support
  const allWords = rawText.split(/\s+/);
  const visibleWordCount =
    beat.textAnimation === 'word_by_word'
      ? Math.max(1, Math.ceil(allWords.length * clamp01(beatProgress * 1.9 * animSpeed)))
      : allWords.length;

  let globalWordIdx = 0;
  const emphasisSet = new Set((beat.emphasisWords || []).map((w) => w.toUpperCase()));

  lines.forEach((line, lineIdx) => {
    const lineAlpha =
      beat.textAnimation === 'line_by_line'
        ? easeOutCubic(clamp01((beatProgress * 2.2 - lineIdx * 0.28) * animSpeed))
        : t;
    if (lineAlpha <= 0.01) return;

    const words = line.split(' ');
    const spaceW = ctx.measureText(' ').width;
    const totalW = words.reduce((acc, w, idx) => acc + ctx.measureText(w).width + (idx > 0 ? spaceW : 0), 0);
    let cursorX = width / 2 - totalW / 2;
    const ly = topY + lineIdx * lineHeight;

    ctx.textAlign = 'left';
    for (const word of words) {
      const wWidth = ctx.measureText(word).width;
      const cleanWord = word.replace(/[.,!?;:'"()]/g, '');
      const isEmphasized = emphasisSet.has(cleanWord);
      const isVisible = globalWordIdx < visibleWordCount;
      globalWordIdx++;

      if (isVisible) {
        ctx.save();
        ctx.globalAlpha = lineAlpha;
        ctx.fillStyle = isEmphasized ? '#FFFFFF' : style.primaryColor;
        ctx.shadowColor = isEmphasized ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.28)';
        ctx.shadowBlur = (isEmphasized ? 20 : 10) * style.glowIntensity * unit;
        ctx.fillText(word, cursorX, ly);

        if (isEmphasized && beat.textAnimation === 'underline_emphasis') {
          const ulProg = easeOutCubic(clamp01((beatProgress - 0.12) * 2.5));
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 3 * unit;
          ctx.beginPath();
          ctx.moveTo(cursorX, ly + baseFontPx * 1.04);
          ctx.lineTo(cursorX + wWidth * ulProg, ly + baseFontPx * 1.04);
          ctx.stroke();
        }
        ctx.restore();
      }

      cursorX += wWidth + spaceW;
    }
  });

  // Sub-text / Scripture reference cleanly positioned under headline
  const scriptureLabel = beat.subText || scene.bibleReference;
  if (scriptureLabel) {
    const subAlpha = easeOutCubic(clamp01((beatProgress - 0.08) * 3.0));
    ctx.save();
    ctx.globalAlpha = subAlpha * 0.78;
    ctx.textAlign = 'center';
    const subSize = Math.round(20 * style.typographyScale * unit);
    ctx.font = `600 ${subSize}px "DM Sans", sans-serif`;
    ctx.fillStyle = style.secondaryColor || '#A1A8B3';
    const subY = topY + lines.length * lineHeight + 12 * unit;
    const spaced = scriptureLabel.toUpperCase().split('').join(' ');
    ctx.fillText(spaced, width / 2, subY);
    ctx.restore();
  }

  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}
