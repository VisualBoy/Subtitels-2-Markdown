import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Filter,
  Loader2,
  Search,
  Square,
  X,
} from 'lucide-react';
import type {
  DownloadJobMetadata,
  HearingImpairedMode,
  ProviderCredentialStatus,
  SearchFilters,
  SearchSession,
  ShowSuggestion,
  SubtitleSearchResult,
  SubtitleStudioConfig,
} from '../types/subtitle';

interface SearchViewProps {
  config: SubtitleStudioConfig;
  credentialStatus: ProviderCredentialStatus | null;
  sessions: SearchSession[];
  activeSession: SearchSession | null;
  downloadJobs: DownloadJobMetadata[];
  isSearching: boolean;
  searchError: string | null;
  onSearch: (filters: SearchFilters) => Promise<void>;
  onSelectSession: (sessionId: string) => void;
  onDownloadResults: (results: SubtitleSearchResult[], autoMergeAfter?: boolean) => Promise<void>;
  onPreviewResult: (result: SubtitleSearchResult) => Promise<{
    fileName: string;
    previewText: string;
    totalBlocks: number;
    adBlocksRemoved: number;
  }>;
  onOpenConfig: () => void;
}

type SortKey =
  | 'release'
  | 'episode'
  | 'year'
  | 'fps'
  | 'uploader'
  | 'uploadDate'
  | 'language'
  | 'flags'
  | 'sourceMode'
  | 'downloads'
  | 'match';

type SortDirection = 'asc' | 'desc';

const DEFAULT_DESC_KEYS = new Set<SortKey>([
  'match',
  'downloads',
  'year',
  'fps',
  'uploadDate',
]);

const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English (EN)' },
  { value: 'it', label: 'Italian (IT)' },
  { value: 'es', label: 'Spanish (ES)' },
  { value: 'fr', label: 'French (FR)' },
  { value: 'de', label: 'German (DE)' },
  { value: 'pt', label: 'Portuguese (PT)' },
  { value: 'all', label: 'All Languages' },
];

function formatDownloads(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}k`;
  }
  return String(count);
}

function formatEpisodeCode(season: number | null, episode: number | null): string {
  if (season === null && episode === null) return '—';
  const s = season !== null ? `S${String(season).padStart(2, '0')}` : '';
  const e = episode !== null ? `E${String(episode).padStart(2, '0')}` : '';
  return `${s}${e}`;
}

function formatFps(fps: number | null): string {
  if (fps === null || !Number.isFinite(fps) || fps <= 0) return '—';
  return Number(fps.toFixed(3)).toString();
}

function normalizeYear(year: number | null): number | null {
  if (year === null || !Number.isFinite(year) || year <= 0) return null;
  return year;
}

function buildFlagsLabel(item: SubtitleSearchResult): string {
  return [
    item.hearingImpaired ? 'HI' : null,
    item.aiTranslated ? 'AI' : null,
    item.hashMatch ? 'HASH' : null,
  ]
    .filter(Boolean)
    .join('·');
}

function compareNullableNumber(
  a: number | null,
  b: number | null,
  direction: SortDirection,
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return direction === 'asc' ? a - b : b - a;
}

function compareNullableString(
  a: string | null,
  b: string | null,
  direction: SortDirection,
): number {
  const aVal = a?.trim() ?? '';
  const bVal = b?.trim() ?? '';
  if (!aVal && !bVal) return 0;
  if (!aVal) return 1;
  if (!bVal) return -1;
  const cmp = aVal.localeCompare(bVal, undefined, { sensitivity: 'base', numeric: true });
  return direction === 'asc' ? cmp : -cmp;
}

export function SearchView({
  config,
  credentialStatus,
  sessions,
  activeSession,
  downloadJobs,
  isSearching,
  searchError,
  onSearch,
  onSelectSession,
  onDownloadResults,
  onPreviewResult,
  onOpenConfig,
}: SearchViewProps) {
  const [query, setQuery] = useState(
    activeSession?.filters.query ?? 'UFOs Investigating The Unknown',
  );
  const [seasonInput, setSeasonInput] = useState(
    activeSession?.filters.season ? String(activeSession.filters.season) : '',
  );
  const [episodeInput, setEpisodeInput] = useState(
    activeSession?.filters.episode ? String(activeSession.filters.episode) : '',
  );
  const [language, setLanguage] = useState(
    activeSession?.filters.language ?? config.defaultLanguage,
  );
  const [hiMode, setHiMode] = useState<HearingImpairedMode>(
    activeSession?.filters.hearingImpaired ?? config.hearingImpaired,
  );
  const [showAi, setShowAi] = useState(
    activeSession?.filters.showAiTranslated ?? config.showAiTranslated,
  );

  const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: SortDirection }>({
    key: 'match',
    direction: 'desc',
  });
  const [focusedResultId, setFocusedResultId] = useState<string | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [suggestions, setSuggestions] = useState<ShowSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [previewState, setPreviewState] = useState<{
    open: boolean;
    loading: boolean;
    error: string | null;
    fileName: string;
    previewText: string;
    totalBlocks: number;
    adBlocksRemoved: number;
  }>({
    open: false,
    loading: false,
    error: null,
    fileName: '',
    previewText: '',
    totalBlocks: 0,
    adBlocksRemoved: 0,
  });

  const searchWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeSession) return;
    setQuery(activeSession.filters.query);
    setSeasonInput(activeSession.filters.season ? String(activeSession.filters.season) : '');
    setEpisodeInput(activeSession.filters.episode ? String(activeSession.filters.episode) : '');
    setLanguage(activeSession.filters.language);
    setHiMode(activeSession.filters.hearingImpaired);
    setShowAi(activeSession.filters.showAiTranslated);
    setSelectedIds(new Set());
    setIsInspectorOpen(false);
    if (activeSession.results.length > 0) {
      setFocusedResultId(activeSession.results[0].id);
    } else {
      setFocusedResultId(null);
    }
  }, [activeSession]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/subtitles/suggestions?q=${encodeURIComponent(query.trim())}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions?: ShowSuggestion[] };
        if (active && Array.isArray(data.suggestions)) {
          setSuggestions(data.suggestions);
        }
      } catch {
        // Ignore transient suggestion error
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (previewState.open) {
        setPreviewState((prev) => ({ ...prev, open: false }));
        return;
      }
      if (isInspectorOpen) {
        setIsInspectorOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewState.open, isInspectorOpen]);

  const results = activeSession?.results ?? [];

  const handleSortColumn = (key: SortKey) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return {
        key,
        direction: DEFAULT_DESC_KEYS.has(key) ? 'desc' : 'asc',
      };
    });
  };

  const sortedResults = useMemo(() => {
    const copy = results.slice();
    const { key, direction } = sortConfig;

    copy.sort((a, b) => {
      let cmp = 0;

      switch (key) {
        case 'release':
          cmp = compareNullableString(a.releaseName, b.releaseName, direction);
          break;
        case 'episode': {
          const aCode =
            a.season === null && a.episode === null
              ? null
              : (a.season ?? 0) * 1000 + (a.episode ?? 0);
          const bCode =
            b.season === null && b.episode === null
              ? null
              : (b.season ?? 0) * 1000 + (b.episode ?? 0);
          cmp = compareNullableNumber(aCode, bCode, direction);
          break;
        }
        case 'year':
          cmp = compareNullableNumber(normalizeYear(a.year), normalizeYear(b.year), direction);
          break;
        case 'fps':
          cmp = compareNullableNumber(a.fps, b.fps, direction);
          break;
        case 'uploader':
          cmp = compareNullableString(a.uploader, b.uploader, direction);
          break;
        case 'uploadDate':
          cmp = compareNullableString(a.uploadDate, b.uploadDate, direction);
          break;
        case 'language':
          cmp = compareNullableString(a.language, b.language, direction);
          break;
        case 'flags':
          cmp = compareNullableString(buildFlagsLabel(a) || null, buildFlagsLabel(b) || null, direction);
          break;
        case 'sourceMode':
          cmp = compareNullableString(a.sourceMode, b.sourceMode, direction);
          break;
        case 'downloads':
          cmp = compareNullableNumber(a.downloads, b.downloads, direction);
          break;
        case 'match':
        default:
          cmp = compareNullableNumber(a.matchScore, b.matchScore, direction);
          break;
      }

      if (cmp !== 0) return cmp;
      return b.matchScore - a.matchScore || b.downloads - a.downloads;
    });

    return copy;
  }, [results, sortConfig]);

  const focusedResult = useMemo(() => {
    if (sortedResults.length === 0) return null;
    if (!focusedResultId) return sortedResults[0];
    return sortedResults.find((r) => r.id === focusedResultId) ?? sortedResults[0];
  }, [sortedResults, focusedResultId]);

  const focusedIndex = useMemo(() => {
    if (!focusedResult) return -1;
    return sortedResults.findIndex((r) => r.id === focusedResult.id);
  }, [sortedResults, focusedResult]);

  const downloadedResultIds = useMemo(() => {
    const set = new Set<string>();
    for (const job of downloadJobs) {
      if (job.status === 'completed') {
        set.add(job.resultId);
      }
    }
    return set;
  }, [downloadJobs]);

  const submitSearch = async (overrideQuery?: string) => {
    setShowSuggestions(false);
    const parsedSeason = seasonInput.trim() ? Number.parseInt(seasonInput.trim(), 10) : null;
    const parsedEpisode = episodeInput.trim() ? Number.parseInt(episodeInput.trim(), 10) : null;

    await onSearch({
      query: (overrideQuery ?? query).trim(),
      season: parsedSeason && Number.isFinite(parsedSeason) ? parsedSeason : null,
      episode: parsedEpisode && Number.isFinite(parsedEpisode) ? parsedEpisode : null,
      language,
      hearingImpaired: hiMode,
      showAiTranslated: showAi,
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === sortedResults.length && sortedResults.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sortedResults.map((r) => r.id)));
    }
  };

  const openInspector = (id: string) => {
    setFocusedResultId(id);
    setIsInspectorOpen(true);
  };

  const stepInspector = (delta: -1 | 1) => {
    if (sortedResults.length === 0 || focusedIndex < 0) return;
    const nextIdx = focusedIndex + delta;
    if (nextIdx >= 0 && nextIdx < sortedResults.length) {
      setFocusedResultId(sortedResults[nextIdx].id);
    }
  };

  const selectedResultsList = useMemo(
    () => sortedResults.filter((r) => selectedIds.has(r.id)),
    [sortedResults, selectedIds],
  );

  const handleOpenPreview = async (item: SubtitleSearchResult) => {
    setPreviewState({
      open: true,
      loading: true,
      error: null,
      fileName: item.fileName,
      previewText: '',
      totalBlocks: 0,
      adBlocksRemoved: 0,
    });
    try {
      const res = await onPreviewResult(item);
      setPreviewState({
        open: true,
        loading: false,
        error: null,
        fileName: res.fileName,
        previewText: res.previewText,
        totalBlocks: res.totalBlocks,
        adBlocksRemoved: res.adBlocksRemoved,
      });
    } catch (err) {
      setPreviewState((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to preview subtitle.',
      }));
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortConfig.key !== key) {
      return <ArrowUpDown aria-hidden="true" className="h-3 w-3 text-slate-600 group-hover:text-slate-400" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp aria-hidden="true" className="h-3 w-3 text-emerald-400" />
    ) : (
      <ArrowDown aria-hidden="true" className="h-3 w-3 text-emerald-400" />
    );
  };

  const getAriaSort = (key: SortKey): 'ascending' | 'descending' | 'none' => {
    if (sortConfig.key !== key) return 'none';
    return sortConfig.direction === 'asc' ? 'ascending' : 'descending';
  };

  const renderSortableHeader = (
    key: SortKey,
    label: string,
    align: 'left' | 'right' = 'left',
    extraClassName = '',
  ) => {
    const isActive = sortConfig.key === key;
    return (
      <th
        aria-sort={getAriaSort(key)}
        className={`px-2.5 py-2.5 font-mono ${align === 'right' ? 'text-right' : 'text-left'} ${extraClassName}`}
      >
        <button
          type="button"
          onClick={() => handleSortColumn(key)}
          className={`group inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-xs transition-colors focus-visible:outline-none focus-visible:text-emerald-300 ${
            align === 'right' ? 'flex-row-reverse' : ''
          } ${isActive ? 'font-semibold text-emerald-400' : 'font-medium text-slate-400 hover:text-slate-200'}`}
        >
          <span>{label}</span>
          {renderSortIcon(key)}
        </button>
      </th>
    );
  };

  return (
    <section aria-label="Search OpenSubtitles" className="space-y-5">
      {/* Workspace context strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-3 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-200">
            {credentialStatus?.configured ? 'OpenSubtitles REST API' : 'Demo Subtitle Catalog'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Language: {language.toUpperCase()}</span>
          <span aria-hidden="true">·</span>
          <span>UTF-8 {config.forceUtf8 ? 'Enabled' : 'Raw'}</span>
          <span aria-hidden="true">·</span>
          <span>Ad Filter {config.cleanAdsAfterDownload ? 'Active' : 'Off'}</span>
        </div>
        {!credentialStatus?.configured && (
          <button
            type="button"
            onClick={onOpenConfig}
            className="cursor-pointer whitespace-nowrap text-xs font-medium text-emerald-400 underline underline-offset-4 hover:text-emerald-300"
          >
            Configure OpenSubtitles API Key
          </button>
        )}
      </div>

      {/* Search Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitSearch();
        }}
        className="rounded-lg border border-slate-800 bg-[#0e141d] p-4"
      >
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div ref={searchWrapperRef} className="relative lg:col-span-5">
            <label htmlFor="search-query-input" className="mb-1.5 block text-xs font-medium text-slate-400">
              Show, Movie, Episode, or Release Query
            </label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              />
              <input
                id="search-query-input"
                type="text"
                value={query}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="e.g. UFOs Investigating The Unknown, Ancient Aliens, Severance S02E01"
                className="w-full rounded-md border border-slate-700/80 bg-[#090d12] py-2 pl-9 pr-3 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            {showSuggestions && suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Show suggestions"
                className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-md border border-slate-700 bg-[#0e141d] shadow-xl"
              >
                {suggestions.map((sug) => (
                  <button
                    key={sug.title}
                    type="button"
                    onClick={() => {
                      setQuery(sug.title);
                      setShowSuggestions(false);
                      void submitSearch(sug.title);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between border-b border-slate-800/70 px-3 py-2 text-left text-xs hover:bg-slate-800/60 last:border-b-0"
                  >
                    <div>
                      <div className="font-medium text-slate-100">
                        {sug.title}{' '}
                        {sug.year ? (
                          <span className="font-mono text-slate-500">({sug.year})</span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {sug.seasonsCount ? `${sug.seasonsCount} seasons` : 'Series'}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono">{sug.subtitleCount.toLocaleString()}</span> subtitles
                      </div>
                    </div>
                    {sug.imdbId && (
                      <span className="font-mono text-[11px] text-slate-500">{sug.imdbId}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="search-season-input" className="mb-1.5 block text-xs font-medium text-slate-400">
              Season
            </label>
            <input
              id="search-season-input"
              type="number"
              min={1}
              max={99}
              value={seasonInput}
              onChange={(e) => setSeasonInput(e.target.value)}
              placeholder="All"
              className="w-full rounded-md border border-slate-700/80 bg-[#090d12] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="search-episode-input" className="mb-1.5 block text-xs font-medium text-slate-400">
              Episode
            </label>
            <input
              id="search-episode-input"
              type="number"
              min={1}
              max={999}
              value={episodeInput}
              onChange={(e) => setEpisodeInput(e.target.value)}
              placeholder="All"
              className="w-full rounded-md border border-slate-700/80 bg-[#090d12] px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="search-language-select" className="mb-1.5 block text-xs font-medium text-slate-400">
              Language
            </label>
            <select
              id="search-language-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-md border border-slate-700/80 bg-[#090d12] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end lg:col-span-1">
            <button
              type="submit"
              disabled={isSearching}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Search'}
            </button>
          </div>
        </div>

        {/* Filter bar + Recent sessions */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/70 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-300">
            <div className="flex items-center gap-2">
              <Filter aria-hidden="true" className="h-3.5 w-3.5 text-slate-500" />
              <label htmlFor="search-hi-select" className="text-slate-400">
                Hearing Impaired:
              </label>
              <select
                id="search-hi-select"
                value={hiMode}
                onChange={(e) => setHiMode(e.target.value as HearingImpairedMode)}
                className="rounded border border-slate-700 bg-[#090d12] px-2 py-1 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
              >
                <option value="include">Include</option>
                <option value="exclude">Exclude</option>
                <option value="only">Only HI</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={showAi}
                onChange={(e) => setShowAi(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
              />
              <span>Show AI-translated</span>
            </label>
          </div>

          {sessions.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="shrink-0 text-slate-500">Recent searches:</span>
              {sessions.slice(0, 4).map((sess) => {
                const isCurrent = sess.id === activeSession?.id;
                return (
                  <button
                    key={sess.id}
                    type="button"
                    onClick={() => onSelectSession(sess.id)}
                    className={`cursor-pointer whitespace-nowrap shrink-0 rounded border px-2 py-1 font-mono text-[11px] transition-colors ${
                      isCurrent
                        ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
                        : 'border-slate-800 bg-[#090d12] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    {sess.query || 'All Shows'} ({sess.resultCount})
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </form>

      {searchError && (
        <div
          role="alert"
          className="rounded-md border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          {searchError}
        </div>
      )}

      {/* Full-Width Search Results Table */}
      <div className="w-full rounded-lg border border-slate-800 bg-[#0e141d]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-slate-100">Search Results</h2>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {sortedResults.length} matches
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {selectedResultsList.length > 0 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onDownloadResults(selectedResultsList, false)}
                  className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download ({selectedResultsList.length})
                </button>
                <button
                  type="button"
                  onClick={() => void onDownloadResults(selectedResultsList, true)}
                  className="cursor-pointer whitespace-nowrap rounded-md border border-emerald-500/50 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  Download &amp; Merge
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-500">
                Click column headers to sort · Click any row to inspect &amp; preview
              </span>
            )}
          </div>
        </div>

        {isSearching ? (
          <div className="space-y-2 p-4" aria-busy="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-10 animate-pulse rounded border border-slate-800/70 bg-slate-900/50"
              />
            ))}
          </div>
        ) : sortedResults.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-200">
              No subtitle results match the current query and filters.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Try broadening the query (e.g. &ldquo;UFOs&rdquo;, &ldquo;Ancient Aliens&rdquo;, or &ldquo;Severance&rdquo;) or clearing Season/Episode filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('UFOs Investigating The Unknown');
                setSeasonInput('');
                setEpisodeInput('');
                void onSearch({
                  query: 'UFOs Investigating The Unknown',
                  season: null,
                  episode: null,
                  language,
                  hearingImpaired: hiMode,
                  showAiTranslated: showAi,
                });
              }}
              className="mt-4 cursor-pointer rounded-md border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
            >
              Load Sample Season Results
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0b1017] text-slate-400">
                  <th className="w-10 px-3 py-2.5">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      aria-label={
                        selectedIds.size === sortedResults.length
                          ? 'Deselect all results'
                          : 'Select all results'
                      }
                      className="cursor-pointer text-slate-400 hover:text-slate-100"
                    >
                      {selectedIds.size === sortedResults.length && sortedResults.length > 0 ? (
                        <CheckSquare className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                  </th>
                  <th className="w-10 px-2 py-2.5 font-mono text-slate-500">#</th>
                  {renderSortableHeader('release', 'Release')}
                  {renderSortableHeader('episode', 'Ep')}
                  {renderSortableHeader('year', 'Year')}
                  {renderSortableHeader('fps', 'FPS')}
                  {renderSortableHeader('uploader', 'Uploader')}
                  {renderSortableHeader('uploadDate', 'Uploaded')}
                  {renderSortableHeader('language', 'Lang')}
                  {renderSortableHeader('flags', 'Flags')}
                  {renderSortableHeader('sourceMode', 'Source')}
                  {renderSortableHeader('downloads', 'D/L', 'right')}
                  {renderSortableHeader('match', 'Match', 'right', 'pr-3.5')}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {sortedResults.map((item, idx) => {
                  const isInspected = isInspectorOpen && focusedResult?.id === item.id;
                  const isSelected = selectedIds.has(item.id);
                  const isSaved = downloadedResultIds.has(item.id);
                  const flags = buildFlagsLabel(item);

                  return (
                    <tr
                      key={item.id}
                      onClick={() => openInspector(item.id)}
                      className={`cursor-pointer transition-colors ${
                        isInspected
                          ? 'bg-sky-950/45 text-slate-100'
                          : 'text-slate-300 hover:bg-slate-800/35'
                      }`}
                    >
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(item.id);
                        }}
                      >
                        <button
                          type="button"
                          aria-label={`Select ${item.releaseName}`}
                          aria-pressed={isSelected}
                          className="cursor-pointer text-slate-400 hover:text-slate-100"
                        >
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 text-emerald-400" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                      <td className="px-2 py-2.5 font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td
                        title={item.releaseName}
                        className="max-w-[360px] truncate px-2.5 py-2.5 font-mono text-[12px] xl:max-w-[460px]"
                      >
                        <span className="text-slate-100">{item.releaseName}</span>
                        {isSaved && (
                          <span className="ml-2 text-[11px] text-emerald-400">[Saved]</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-slate-300">
                        {formatEpisodeCode(item.season, item.episode)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-slate-400">
                        {normalizeYear(item.year) ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-slate-400">
                        {formatFps(item.fps)}
                      </td>
                      <td
                        title={item.uploader}
                        className="max-w-[130px] truncate whitespace-nowrap px-2.5 py-2.5 font-mono text-slate-300"
                      >
                        {item.uploader}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-slate-400">
                        {item.uploadDate ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-mono uppercase text-slate-300">
                        {item.language}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[11px] text-slate-400">
                        {flags || '—'}
                      </td>
                      <td
                        className={`whitespace-nowrap px-2.5 py-2.5 font-mono text-[11px] ${
                          item.sourceMode === 'live' ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {item.sourceMode === 'live' ? 'Live' : 'Demo'}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono tabular-nums text-slate-300">
                        {formatDownloads(item.downloads)}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          item.matchScore >= 90
                            ? 'text-amber-400'
                            : item.matchScore >= 70
                              ? 'text-amber-300/80'
                              : 'text-slate-400'
                        }`}
                      >
                        {item.matchScore}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Slide-Over Inspector Drawer */}
      {isInspectorOpen && focusedResult && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div
            aria-hidden="true"
            onClick={() => setIsInspectorOpen(false)}
            className="fixed inset-0 bg-black/65 transition-opacity"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Subtitle Inspector"
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-[#0e141d] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5 text-xs text-slate-400">
              <div className="flex items-center gap-2.5">
                <span className="font-semibold tracking-wide text-slate-100">Inspector</span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  Row {focusedIndex + 1} of {sortedResults.length}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => stepInspector(-1)}
                  disabled={focusedIndex <= 0}
                  aria-label="Previous result"
                  className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepInspector(1)}
                  disabled={focusedIndex < 0 || focusedIndex >= sortedResults.length - 1}
                  aria-label="Next result"
                  className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsInspectorOpen(false)}
                  aria-label="Close inspector"
                  className="ml-1 cursor-pointer rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              <div>
                <h3 className="break-all font-mono text-sm font-semibold leading-snug text-slate-100">
                  {focusedResult.releaseName}
                </h3>
                <div className="mt-1.5 text-xs text-amber-400">
                  <span>OpenSubtitles</span>
                  <span className="mx-1.5 text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="uppercase">{focusedResult.language}</span>
                  {focusedResult.episodeTitle ? (
                    <>
                      <span className="mx-1.5 text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-300">{focusedResult.episodeTitle}</span>
                    </>
                  ) : null}
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-y-2.5 border-y border-slate-800/80 py-4 text-xs">
                <dt className="text-slate-400">Show</dt>
                <dd className="text-right font-medium text-slate-200">
                  {focusedResult.showName}
                </dd>

                <dt className="text-slate-400">Season / Episode</dt>
                <dd className="text-right font-mono tabular-nums text-slate-200">
                  {formatEpisodeCode(focusedResult.season, focusedResult.episode)}
                </dd>

                {focusedResult.providerSeason !== undefined &&
                  focusedResult.providerSeason !== null &&
                  (focusedResult.providerSeason !== focusedResult.season ||
                    focusedResult.providerEpisode !== focusedResult.episode) && (
                    <>
                      <dt className="text-slate-400">Provider index</dt>
                      <dd className="text-right font-mono tabular-nums text-amber-300/90">
                        {formatEpisodeCode(
                          focusedResult.providerSeason,
                          focusedResult.providerEpisode ?? null,
                        )}
                      </dd>
                    </>
                  )}

                <dt className="text-slate-400">Year</dt>
                <dd className="text-right font-mono tabular-nums text-slate-200">
                  {normalizeYear(focusedResult.year) ?? '—'}
                </dd>

                <dt className="text-slate-400">FPS</dt>
                <dd className="text-right font-mono tabular-nums text-slate-200">
                  {formatFps(focusedResult.fps)}
                </dd>

                <dt className="text-slate-400">Uploader</dt>
                <dd className="text-right font-mono text-slate-200">
                  {focusedResult.uploader}
                </dd>

                <dt className="text-slate-400">Uploaded</dt>
                <dd className="text-right font-mono tabular-nums text-slate-200">
                  {focusedResult.uploadDate ?? '—'}
                </dd>

                <dt className="text-slate-400">Source</dt>
                <dd
                  className={`text-right font-mono ${
                    focusedResult.sourceMode === 'live' ? 'text-emerald-400' : 'text-slate-300'
                  }`}
                >
                  {focusedResult.sourceMode === 'live' ? 'Live API' : 'Demo Catalog'}
                </dd>

                {focusedResult.imdbId && (
                  <>
                    <dt className="text-slate-400">IMDb ID</dt>
                    <dd className="text-right font-mono text-slate-200">
                      {focusedResult.imdbId}
                    </dd>
                  </>
                )}

                <dt className="text-slate-400">Downloads</dt>
                <dd className="text-right font-mono tabular-nums text-slate-200">
                  {focusedResult.downloads.toLocaleString()}
                </dd>

                <dt className="text-slate-400">Match score</dt>
                <dd className="text-right font-mono font-semibold tabular-nums text-amber-400">
                  {focusedResult.matchScore}
                </dd>

                <dt className="text-slate-400">Hash match</dt>
                <dd className="text-right font-mono text-slate-200">
                  {focusedResult.hashMatch ? 'Yes' : 'No'}
                </dd>

                <dt className="text-slate-400">Flags</dt>
                <dd className="text-right font-mono text-slate-200">
                  HI {focusedResult.hearingImpaired ? 'yes' : 'no'} · AI{' '}
                  {focusedResult.aiTranslated ? 'yes' : 'no'}
                </dd>
              </dl>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsInspectorOpen(false);
                      void onDownloadResults([focusedResult], false);
                    }}
                    className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-emerald-500/60 bg-emerald-600/20 px-3 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600/30"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download SRT
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenPreview(focusedResult)}
                    className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview SRT
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsInspectorOpen(false);
                      void onDownloadResults([focusedResult], true);
                    }}
                    className="cursor-pointer rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
                  >
                    Download &amp; Merge
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSelect(focusedResult.id)}
                    className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-slate-100"
                  >
                    {selectedIds.has(focusedResult.id) ? (
                      <>
                        <CheckSquare className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Selected</span>
                      </>
                    ) : (
                      <>
                        <Square className="h-3.5 w-3.5" />
                        <span>Select Row</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Preview Modal */}
      {previewState.open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Subtitle SRT Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-lg border border-slate-700 bg-[#0e141d]">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="min-w-0 pr-4">
                <h3 className="truncate font-mono text-sm font-semibold text-slate-100">
                  {previewState.fileName}
                </h3>
                {!previewState.loading && !previewState.error && (
                  <p className="mt-0.5 text-xs text-slate-400">
                    {previewState.totalBlocks} cue blocks · {previewState.adBlocksRemoved} ad blocks filtered
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewState((p) => ({ ...p, open: false }))}
                aria-label="Close preview"
                className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {previewState.loading ? (
                <div className="flex items-center gap-2 py-8 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  Fetching and cleaning SRT preview via serverless worker...
                </div>
              ) : previewState.error ? (
                <p className="text-sm text-red-300">{previewState.error}</p>
              ) : (
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300">
                  {previewState.previewText}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
