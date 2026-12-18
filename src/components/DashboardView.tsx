/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import { Copy, Film, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react';
import type { Project, ProjectStatus } from '../types/studio';
import { VideoCanvas } from './VideoCanvas';
import { formatTimecode } from '../engine/timeline';

interface DashboardViewProps {
  projects: Project[];
  activeProjectId: string;
  onOpenProject: (id: string, goToPreview?: boolean) => void;
  onCreateNew: () => void;
  onRenameProject: (id: string, newTitle: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
}

export function DashboardView({
  projects,
  activeProjectId,
  onOpenProject,
  onCreateNew,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
}: DashboardViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.story.biblicalFoundationSummary.toLowerCase().includes(q) ||
        p.story.centralMessage.toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter]);

  const startRename = (project: Project) => {
    setRenamingId(project.id);
    setRenameDraft(project.title);
  };

  const commitRename = (id: string) => {
    if (renameDraft.trim()) {
      onRenameProject(id, renameDraft.trim().toUpperCase());
    }
    setRenamingId(null);
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:py-10">
      {/* Studio Welcome Banner */}
      <section className="flex flex-col gap-6 border-b border-zinc-800/80 pb-8 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium tracking-widest text-amber-300/90 uppercase">
            Christ-Centered Motion Graphics Studio
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
            Productions & Story Workspace
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Develop Biblically grounded stories centered on Jesus Christ, choreograph minimalist
            motion-graphics scenes, synchronize narration and score, and export frame-accurate MP4 video.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Story Project
        </button>
      </section>

      {/* Search & Status Filter Toolbar */}
      <section className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <label htmlFor="project-search" className="sr-only">
            Search productions
          </label>
          <input
            id="project-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, Scripture, or message..."
            className="w-full rounded-lg border border-zinc-800 bg-[#111317] py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-800/90 bg-[#111317] p-1">
          {(
            [
              { id: 'all', label: 'All Projects' },
              { id: 'ready', label: 'Ready' },
              { id: 'draft', label: 'Drafts' },
              { id: 'completed', label: 'Exported' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* Project Grid */}
      {filtered.length === 0 ? (
        <div className="mt-12 rounded-xl border border-zinc-800 bg-[#111317] px-6 py-16 text-center">
          <Film className="mx-auto h-8 w-8 text-zinc-500" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-zinc-200">
            No matching projects found
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Clear your search filter or start a new Christ-centered story brief.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Story
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => {
            const isActive = project.id === activeProjectId;
            const previewScene = project.scenes[Math.min(4, project.scenes.length - 1)] ?? project.scenes[0];
            const statusText =
              project.status === 'completed'
                ? 'Exported'
                : project.status === 'ready'
                  ? 'Production Ready'
                  : 'Draft';

            return (
              <article
                key={project.id}
                className={`flex flex-col overflow-hidden rounded-xl border bg-[#101216] transition-colors ${
                  isActive ? 'border-amber-300/50' : 'border-zinc-800/90 hover:border-zinc-700'
                }`}
              >
                {/* Miniature Canvas Frame Preview */}
                <div className="relative aspect-video w-full overflow-hidden border-b border-zinc-800/80 bg-[#030405] flex items-center justify-center">
                  {previewScene ? (
                    <VideoCanvas
                      project={project}
                      frame={previewScene.startFrame + 30}
                      forceSceneId={previewScene.id}
                      forceSceneProgress={0.55}
                      className="h-full w-full object-contain"
                    />
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id, true)}
                    aria-label={`Preview ${project.title}`}
                    className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100"
                  >
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950/90 px-3.5 py-2 text-xs font-semibold text-white border border-zinc-700">
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      Preview Video
                    </span>
                  </button>
                </div>

                {/* Project Info */}
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    {/* Quiet unboxed metadata line */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono-tabular">
                      <span>{statusText}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimecode(project.totalDurationSec)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{project.brief.aspectRatio}</span>
                      <span aria-hidden="true">·</span>
                      <span>{project.exportSettings.resolution}</span>
                    </div>

                    {renamingId === project.id ? (
                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(project.id);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          aria-label="New project title"
                          autoFocus
                          className="w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-sm font-semibold text-white focus:border-amber-300 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(project.id)}
                          className="rounded bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-950"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <h2 className="mt-2 font-display text-base font-semibold leading-snug text-zinc-100 line-clamp-2">
                        {project.title}
                      </h2>
                    )}

                    <p className="mt-1.5 text-xs font-medium text-amber-200/85">
                      {project.story.biblicalFoundationSummary}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-400 line-clamp-2">
                      {project.story.centralMessage}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-zinc-800/70 pt-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id, false)}
                        className="rounded-md bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-white transition-colors"
                      >
                        Open Studio
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id, true)}
                        className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
                      >
                        Play
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startRename(project)}
                        aria-label={`Rename ${project.title}`}
                        title="Rename project"
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(project.id)}
                        aria-label={`Duplicate ${project.title}`}
                        title="Duplicate project"
                        className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(project)}
                        aria-label={`Delete ${project.title}`}
                        title="Delete project"
                        className="rounded p-1.5 text-zinc-400 hover:bg-red-950/60 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal for Delete */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#121419] p-6">
            <h3 id="delete-dialog-title" className="text-base font-semibold text-white">
              Delete Project?
            </h3>
            <p className="mt-2 text-sm text-zinc-400">
              Are you sure you want to delete <span className="text-zinc-200">{deleteTarget.title}</span>?
              This removes the storyboard and saved project versions.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteProject(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                Delete Project
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
