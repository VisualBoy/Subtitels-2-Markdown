import { Settings } from 'lucide-react';
import type { TabId } from '../types/subtitle';

interface HeaderBarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

const NAV_ITEMS: Array<{ id: TabId; label: string; shortcut: string }> = [
  { id: 'search', label: 'Search', shortcut: 'F1' },
  { id: 'queue', label: 'Queue & Merge', shortcut: 'F2' },
  { id: 'library', label: 'Library', shortcut: 'F3' },
];

export function HeaderBar({ activeTab, onSelectTab }: HeaderBarProps) {
  const isConfigActive = activeTab === 'config';

  return (
    <header className="border-b border-slate-800/90 bg-[#0b1017]">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:gap-8 sm:px-6 sm:py-3.5">
        {/* Zone 1: Brand wordmark only */}
        <button
          type="button"
          onClick={() => onSelectTab('search')}
          className="cursor-pointer whitespace-nowrap shrink-0 rounded text-left text-base font-semibold tracking-tight text-slate-100 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:text-lg"
        >
          Subtitle Studio
        </button>

        {/* Zone 2: Operational workspace navigation links */}
        <nav
          aria-label="Primary sections"
          className="flex min-w-0 items-center gap-3 overflow-x-auto sm:gap-6"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`cursor-pointer whitespace-nowrap shrink-0 border-b-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:text-sm ${
                  isActive
                    ? 'border-emerald-500 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>{item.label}</span>
                <span className="ml-1.5 hidden font-mono text-[11px] text-slate-500 md:inline">
                  {item.shortcut}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Global administration (Config F4) */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('config')}
            aria-current={isConfigActive ? 'page' : undefined}
            className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:px-3.5 ${
              isConfigActive
                ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700/80 bg-[#0e141d] text-slate-300 hover:border-slate-600 hover:text-slate-100'
            }`}
          >
            <Settings aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Config</span>
            <span className="hidden font-mono text-[11px] text-slate-500 md:inline">F4</span>
          </button>
        </div>
      </div>
    </header>
  );
}
