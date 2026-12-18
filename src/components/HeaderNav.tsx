/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type StudioTab =
  | 'dashboard'
  | 'create'
  | 'review'
  | 'storyboard'
  | 'style'
  | 'audio'
  | 'export';

interface HeaderNavProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  hasActiveProject: boolean;
  activeProjectTitle?: string;
}

export function HeaderNav({
  activeTab,
  onSelectTab,
  hasActiveProject,
  activeProjectTitle,
}: HeaderNavProps) {
  const workspaceTabs: { id: StudioTab; label: string }[] = [
    { id: 'dashboard', label: 'Projects' },
    { id: 'review', label: 'Script' },
    { id: 'storyboard', label: 'Storyboard' },
    { id: 'style', label: 'Visual Style' },
    { id: 'audio', label: 'Audio' },
  ];

  const handlePrimaryCta = () => {
    if (hasActiveProject && activeTab !== 'dashboard') {
      onSelectTab('export');
    } else {
      onSelectTab('create');
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#090A0C]/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Brand wordmark (single line, no clutter) */}
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          className="font-display text-base font-bold tracking-[0.14em] text-zinc-100 whitespace-nowrap shrink-0 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 rounded"
        >
          THE WAY
        </button>

        {/* Zone 2: Clean single-line nav links */}
        <nav aria-label="Studio navigation" className="hidden md:flex items-center gap-6 overflow-x-auto">
          {workspaceTabs.map((tab) => {
            const disabled = !hasActiveProject && tab.id !== 'dashboard';
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelectTab(tab.id)}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                  disabled
                    ? 'cursor-not-allowed text-zinc-600'
                    : isActive
                      ? 'text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-300"
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            disabled={!hasActiveProject}
            onClick={() => onSelectTab('export')}
            className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
              !hasActiveProject
                ? 'cursor-not-allowed text-zinc-600'
                : activeTab === 'export'
                  ? 'text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Preview & Export
            {activeTab === 'export' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-300"
              />
            )}
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {hasActiveProject && activeTab !== 'dashboard' && activeProjectTitle && (
            <span className="hidden lg:inline-block max-w-[200px] truncate text-xs text-zinc-400">
              {activeProjectTitle}
            </span>
          )}
          <button
            type="button"
            onClick={handlePrimaryCta}
            className="rounded-md bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 whitespace-nowrap shrink-0"
          >
            {hasActiveProject && activeTab !== 'dashboard' ? 'Export Video' : 'New Story'}
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="Mobile studio navigation"
        className="flex md:hidden items-center justify-between gap-0.5 overflow-x-auto border-t border-zinc-800/70 px-2 py-1.5"
      >
        {[
          { id: 'dashboard' as StudioTab, label: 'Projects' },
          { id: 'create' as StudioTab, label: 'New' },
          { id: 'review' as StudioTab, label: 'Script' },
          { id: 'storyboard' as StudioTab, label: 'Scenes' },
          { id: 'style' as StudioTab, label: 'Style' },
          { id: 'audio' as StudioTab, label: 'Audio' },
          { id: 'export' as StudioTab, label: 'Export' },
        ].map((tab) => {
          const disabled = !hasActiveProject && tab.id !== 'dashboard' && tab.id !== 'create';
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectTab(tab.id)}
              className={`rounded px-2 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                disabled
                  ? 'text-zinc-600'
                  : isActive
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
