/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import type { Project } from '../types/studio';
import { renderProjectFrame } from '../engine/renderer';

interface VideoCanvasProps {
  project: Project;
  frame: number;
  forceSceneId?: string;
  forceSceneProgress?: number;
  className?: string;
  testId?: string;
}

export function VideoCanvas({
  project,
  frame,
  forceSceneId,
  forceSceneProgress,
  className = '',
  testId,
}: VideoCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const aspect = project.brief.aspectRatio;
  const internalWidth = aspect === '9:16' ? 540 : aspect === '1:1' ? 720 : 960;
  const internalHeight = aspect === '9:16' ? 960 : aspect === '1:1' ? 720 : 540;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderProjectFrame(ctx, project, frame, internalWidth, internalHeight, {
      forceSceneId,
      forceSceneProgress,
    });
  }, [project, frame, forceSceneId, forceSceneProgress, internalWidth, internalHeight]);

  return (
    <canvas
      ref={canvasRef}
      width={internalWidth}
      height={internalHeight}
      data-testid={testId}
      className={`block bg-[#030405] ${className}`}
    />
  );
}
