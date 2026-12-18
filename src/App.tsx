/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import type { Project } from './types/studio';
import { hydrateProject, loadProjects, saveProjects } from './services/persistence';
import { HeaderNav, type StudioTab } from './components/HeaderNav';
import { DashboardView } from './components/DashboardView';
import { StoryCreatorView } from './components/StoryCreatorView';
import { StoryReviewView } from './components/StoryReviewView';
import { StoryboardEditorView } from './components/StoryboardEditorView';
import { VisualStyleEditorView } from './components/VisualStyleEditorView';
import { AudioEditorView } from './components/AudioEditorView';
import { PreviewExportView } from './components/PreviewExportView';

export default function App() {
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string>(
    () => loadProjects()[0]?.id ?? ''
  );
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'export';
    return 'dashboard';
  });

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  const updateProject = (updated: Project) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleOpenProject = (id: string, goToPreview = false) => {
    setActiveProjectId(id);
    setActiveTab(goToPreview ? 'export' : 'review');
  };

  const handleProjectCreated = (created: Project) => {
    const hydrated = hydrateProject(created);
    setProjects((prev) => [hydrated, ...prev]);
    setActiveProjectId(hydrated.id);
    setActiveTab('review');
  };

  const handleRenameProject = (id: string, newTitle: string) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              title: newTitle,
              updatedAt: new Date().toISOString(),
              story: { ...p.story, title: newTitle },
            }
          : p
      )
    );
  };

  const handleDuplicateProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    const now = new Date().toISOString();
    const copy: Project = {
      ...target,
      id: `proj-${Date.now()}`,
      title: `${target.title} (COPY)`,
      createdAt: now,
      updatedAt: now,
      status: 'draft',
    };
    setProjects((prev) => [copy, ...prev]);
  };

  const handleDeleteProject = (id: string) => {
    const next = projects.filter((p) => p.id !== id);
    setProjects(next);
    if (activeProjectId === id) {
      setActiveProjectId(next[0]?.id ?? '');
      if (next.length === 0) setActiveTab('dashboard');
    }
  };

  return (
    <div className="min-h-screen bg-[#090A0C] text-[#F4F4F5] flex flex-col">
      <HeaderNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        hasActiveProject={Boolean(activeProject)}
        activeProjectTitle={activeProject?.title}
      />

      <div className="flex-1">
        {activeTab === 'dashboard' && (
          <DashboardView
            projects={projects}
            activeProjectId={activeProjectId}
            onOpenProject={handleOpenProject}
            onCreateNew={() => setActiveTab('create')}
            onRenameProject={handleRenameProject}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
          />
        )}

        {activeTab === 'create' && (
          <StoryCreatorView
            onProjectCreated={handleProjectCreated}
            onCancel={() => setActiveTab('dashboard')}
          />
        )}

        {activeTab === 'review' && activeProject && (
          <StoryReviewView
            project={activeProject}
            onUpdateProject={updateProject}
            onProceedToStoryboard={() => setActiveTab('storyboard')}
          />
        )}

        {activeTab === 'storyboard' && activeProject && (
          <StoryboardEditorView
            project={activeProject}
            onUpdateProject={updateProject}
            onProceedToPreview={() => setActiveTab('export')}
          />
        )}

        {activeTab === 'style' && activeProject && (
          <VisualStyleEditorView
            project={activeProject}
            onUpdateProject={updateProject}
          />
        )}

        {activeTab === 'audio' && activeProject && (
          <AudioEditorView
            project={activeProject}
            onUpdateProject={updateProject}
          />
        )}

        {activeTab === 'export' && activeProject && (
          <PreviewExportView
            project={activeProject}
            onUpdateProject={updateProject}
          />
        )}
      </div>
    </div>
  );
}
