import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getStoredObject, triggerBrowserDownload } from '../lib/objectStore';
import { countWords, estimateTokenCount } from '../lib/srtCleaner';
import type {
  ChunkSplitMode,
  DownloadJobMetadata,
  MergedMarkdownMetadata,
  ProcessingTaskState,
  SeasonHeadingFormat,
  SubtitleStudioConfig,
} from '../types/subtitle';

interface QueueMergeViewProps {
  config: SubtitleStudioConfig;
  downloadJobs: DownloadJobMetadata[];
  mergedFiles: MergedMarkdownMetadata[];
  taskState: ProcessingTaskState;
  isMerging: boolean;
  mergeError: string | null;
  onDismissTask: () => void;
  onUploadLocalSrts: (files: FileList) => Promise<void>;
  onMergeSeasons: (options: {
    showName?: string;
    season?: number;
    intervalSeconds: number;
    cleanAds: boolean;
    headingFormat: SeasonHeadingFormat;
    includeYamlFrontmatter: boolean;
    normalizeSpeakersAndHi: boolean;
    chunkSplitMode: ChunkSplitMode;
    generateAiSummaryToc: boolean;
  }) => Promise<MergedMarkdownMetadata[]>;
  onDeleteJob: (jobId: string) => void;
  onClearFailedJobs: () => void;
  onGoToSearch: () => void;
}

interface SeasonGroup {
  key: string;
  showName: string;
  season: number;
  jobs: DownloadJobMetadata[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getNotebookLmBudgetStatus(wordCount: number): {
  label: string;
  toneClass: string;
} {
  if (wordCount > 400000) {
    return {
      label: 'Near 500k word limit · split required',
      toneClass: 'text-red-400',
    };
  }
  if (wordCount > 100000) {
    return {
      label: 'Large source · chunk split advised',
      toneClass: 'text-amber-400',
    };
  }
  return {
    label: 'Optimal for NotebookLM',
    toneClass: 'text-emerald-400',
  };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface RenderedTokenResult {
  nodes: ReactNode;
  matchCount: number;
}

function renderFormattedMarkdown(
  content: string,
  searchQuery: string,
  activeMatchIndex: number,
): RenderedTokenResult {
  if (!content) {
    return { nodes: null, matchCount: 0 };
  }

  const trimmedQuery = searchQuery.trim();
  const queryRegex = trimmedQuery ? new RegExp(`(${escapeRegExp(trimmedQuery)})`, 'gi') : null;
  let matchCounter = 0;

  const highlightText = (text: string, keyPrefix: string): ReactNode => {
    if (!queryRegex) return text;
    const parts = text.split(queryRegex);
    if (parts.length === 1) return text;
    return parts.map((part, idx) => {
      if (idx % 2 === 1) {
        const currentIdx = matchCounter;
        matchCounter += 1;
        const isCurrent = currentIdx === activeMatchIndex;
        return (
          <mark
            key={`${keyPrefix}-m-${currentIdx}`}
            data-md-match={currentIdx}
            className={
              isCurrent
                ? 'rounded-xs bg-amber-400 px-0.5 font-semibold text-slate-950'
                : 'rounded-xs bg-emerald-500/30 px-0.5 text-emerald-100'
            }
          >
            {part}
          </mark>
        );
      }
      return part;
    });
  };

  const lines = content.split('\n');
  let inFrontmatter = false;

  const lineNodes = lines.map((line, lineIdx) => {
    if (lineIdx === 0 && line.trim() === '---') {
      inFrontmatter = true;
      return (
        <div key={lineIdx} className="text-slate-500">
          {highlightText(line, `l-${lineIdx}`)}
        </div>
      );
    }

    if (inFrontmatter) {
      if (line.trim() === '---') {
        inFrontmatter = false;
      }
      return (
        <div key={lineIdx} className="text-slate-400">
          {highlightText(line, `l-${lineIdx}`)}
        </div>
      );
    }

    if (line.startsWith('# ')) {
      return (
        <div key={lineIdx} className="font-semibold text-emerald-300">
          {highlightText(line, `l-${lineIdx}`)}
        </div>
      );
    }

    if (line.startsWith('## ')) {
      return (
        <div key={lineIdx} className="mt-1 font-semibold text-sky-300">
          {highlightText(line, `l-${lineIdx}`)}
        </div>
      );
    }

    // Highlight **[HH:MM:00]** timestamps and **[Speaker]**: labels inside transcript lines
    const tokenRegex = /(\*\*\[\d{2}:\d{2}:\d{2}\]\*\*|\*\*\[[^\]\n]{1,36}\]\*\*:)/g;
    const segments = line.split(tokenRegex);

    if (segments.length === 1) {
      return (
        <div key={lineIdx}>
          {line.length === 0 ? '\u00A0' : highlightText(line, `l-${lineIdx}`)}
        </div>
      );
    }

    return (
      <div key={lineIdx}>
        {segments.map((seg, segIdx) => {
          if (/^\*\*\[\d{2}:\d{2}:\d{2}\]\*\*$/.test(seg)) {
            return (
              <span key={segIdx} className="font-semibold text-amber-300">
                {highlightText(seg, `l-${lineIdx}-s-${segIdx}`)}
              </span>
            );
          }
          if (/^\*\*\[[^\]\n]{1,36}\]\*\*:$/.test(seg)) {
            return (
              <span key={segIdx} className="font-semibold text-sky-300">
                {highlightText(seg, `l-${lineIdx}-s-${segIdx}`)}
              </span>
            );
          }
          return (
            <span key={segIdx}>
              {highlightText(seg, `l-${lineIdx}-s-${segIdx}`)}
            </span>
          );
        })}
      </div>
    );
  });

  return { nodes: lineNodes, matchCount: matchCounter };
}

export function QueueMergeView({
  config,
  downloadJobs,
  mergedFiles,
  taskState,
  isMerging,
  mergeError,
  onDismissTask,
  onUploadLocalSrts,
  onMergeSeasons,
  onDeleteJob,
  onClearFailedJobs,
  onGoToSearch,
}: QueueMergeViewProps) {
  const [intervalSeconds, setIntervalSeconds] = useState(config.mergeIntervalSeconds);
  const [cleanAds, setCleanAds] = useState(config.cleanAdsAfterDownload);
  const [headingFormat, setHeadingFormat] = useState<SeasonHeadingFormat>(
    config.seasonHeadingFormat,
  );
  const [includeYamlFrontmatter, setIncludeYamlFrontmatter] = useState(
    config.includeYamlFrontmatter,
  );
  const [normalizeSpeakersAndHi, setNormalizeSpeakersAndHi] = useState(
    config.normalizeSpeakersAndHi,
  );
  const [chunkSplitMode, setChunkSplitMode] = useState<ChunkSplitMode>(config.chunkSplitMode);
  const [generateAiSummaryToc, setGenerateAiSummaryToc] = useState(config.generateAiSummaryToc);

  // Top Download Jobs console collapsed by default so workspace stays in viewport
  const [jobsExpanded, setJobsExpanded] = useState(false);

  // Accordion collapse state per season key
  const [collapsedSeasons, setCollapsedSeasons] = useState<Record<string, boolean>>({});
  const [ungroupedExpanded, setUngroupedExpanded] = useState(false);

  // Tabbed & minimizable Markdown preview state
  const [openTabIds, setOpenTabIds] = useState<string[]>(() =>
    mergedFiles.slice(0, 6).map((m) => m.id),
  );
  const [activeMarkdownMeta, setActiveMarkdownMeta] = useState<MergedMarkdownMetadata | null>(
    mergedFiles[0] ?? null,
  );
  const [markdownContent, setMarkdownContent] = useState<string>('');
  const [loadingMd, setLoadingMd] = useState(false);
  const [copied, setCopied] = useState(false);
  const [previewMinimized, setPreviewMinimized] = useState(false);

  // Full-text search inside Markdown viewer
  const [mdSearchQuery, setMdSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const mdViewerRef = useRef<HTMLDivElement>(null);
  const knownMergedIdsRef = useRef<Set<string>>(new Set(mergedFiles.map((m) => m.id)));

  const completedJobs = useMemo(
    () => downloadJobs.filter((j) => j.status === 'completed' && j.objectKey),
    [downloadJobs],
  );
  const failedJobsCount = useMemo(
    () => downloadJobs.filter((j) => j.status === 'failed').length,
    [downloadJobs],
  );

  const seasonGroups = useMemo<SeasonGroup[]>(() => {
    const map = new Map<string, SeasonGroup>();
    for (const job of completedJobs) {
      if (job.season === null || job.episode === null) continue;
      const key = `${job.showName}::${job.season}`;
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          showName: job.showName,
          season: job.season,
          jobs: [],
        };
        map.set(key, group);
      }
      group.jobs.push(job);
    }

    const list = Array.from(map.values());
    for (const g of list) {
      g.jobs.sort((a, b) => (a.episode ?? 0) - (b.episode ?? 0));
    }
    return list.sort((a, b) => a.showName.localeCompare(b.showName) || a.season - b.season);
  }, [completedJobs]);

  const ungroupedJobs = useMemo(
    () => completedJobs.filter((j) => j.season === null || j.episode === null),
    [completedJobs],
  );

  const loadMarkdownPreview = async (meta: MergedMarkdownMetadata) => {
    setActiveMarkdownMeta(meta);
    setPreviewMinimized(false);
    setOpenTabIds((prev) => (prev.includes(meta.id) ? prev : [meta.id, ...prev]));
    setLoadingMd(true);
    try {
      const obj = await getStoredObject(meta.objectKey);
      setMarkdownContent(obj?.content ?? 'Markdown artifact not found in Object Storage.');
    } finally {
      setLoadingMd(false);
    }
  };

  // Sync open tabs when new merged files are created or old ones deleted
  useEffect(() => {
    const existingIds = new Set(mergedFiles.map((m) => m.id));
    const newlyCreated = mergedFiles.filter((m) => !knownMergedIdsRef.current.has(m.id));
    knownMergedIdsRef.current = existingIds;

    setOpenTabIds((prev) => {
      const kept = prev.filter((id) => existingIds.has(id));
      const added = newlyCreated.map((m) => m.id);
      const merged = [...added, ...kept.filter((id) => !added.includes(id))];
      if (merged.length === 0 && mergedFiles.length > 0 && prev.length === 0) {
        return mergedFiles.slice(0, 6).map((m) => m.id);
      }
      return merged;
    });

    if (newlyCreated.length > 0) {
      void loadMarkdownPreview(newlyCreated[0]);
    } else if (
      mergedFiles.length > 0 &&
      (!activeMarkdownMeta || !existingIds.has(activeMarkdownMeta.id))
    ) {
      void loadMarkdownPreview(mergedFiles[0]);
    } else if (mergedFiles.length === 0) {
      setActiveMarkdownMeta(null);
      setMarkdownContent('');
    }
  }, [mergedFiles]);

  // Auto-scroll processing log to newest entry while running
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [taskState.logs.length]);

  // Keep active search match within bounds and scroll into view
  const renderedMarkdown = useMemo(
    () => renderFormattedMarkdown(markdownContent, mdSearchQuery, activeMatchIdx),
    [markdownContent, mdSearchQuery, activeMatchIdx],
  );

  useEffect(() => {
    setActiveMatchIdx(0);
  }, [mdSearchQuery, activeMarkdownMeta?.id]);

  useEffect(() => {
    if (!mdSearchQuery.trim() || renderedMarkdown.matchCount === 0 || !mdViewerRef.current) {
      return;
    }
    const container = mdViewerRef.current;
    const clampedIdx = Math.min(activeMatchIdx, renderedMarkdown.matchCount - 1);
    const el = container.querySelector<HTMLElement>(
      `mark[data-md-match="${clampedIdx}"]`,
    );
    if (el) {
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const targetTop =
        container.scrollTop + (elRect.top - containerRect.top) - container.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: 'smooth',
      });
    }
  }, [activeMatchIdx, mdSearchQuery, renderedMarkdown.matchCount]);

  const openTabs = useMemo(
    () =>
      openTabIds
        .map((id) => mergedFiles.find((m) => m.id === id))
        .filter((m): m is MergedMarkdownMetadata => Boolean(m)),
    [openTabIds, mergedFiles],
  );

  const closedTabsCount = Math.max(0, mergedFiles.length - openTabs.length);

  const handleCloseTab = (tabId: string) => {
    const remainingIds = openTabIds.filter((id) => id !== tabId);
    setOpenTabIds(remainingIds);
    if (activeMarkdownMeta?.id === tabId) {
      const nextMeta = mergedFiles.find((m) => remainingIds.includes(m.id)) ?? null;
      if (nextMeta) {
        void loadMarkdownPreview(nextMeta);
      } else {
        setActiveMarkdownMeta(null);
        setMarkdownContent('');
      }
    }
  };

  const handleRestoreTabs = () => {
    const allIds = mergedFiles.map((m) => m.id);
    setOpenTabIds(allIds);
    if (!activeMarkdownMeta && mergedFiles[0]) {
      void loadMarkdownPreview(mergedFiles[0]);
    }
  };

  const handleRunMerge = async (target?: { showName: string; season: number }) => {
    const created = await onMergeSeasons({
      showName: target?.showName,
      season: target?.season,
      intervalSeconds,
      cleanAds,
      headingFormat,
      includeYamlFrontmatter,
      normalizeSpeakersAndHi,
      chunkSplitMode,
      generateAiSummaryToc,
    });
    if (created.length > 0) {
      await loadMarkdownPreview(created[0]);
    }
  };

  const handleDownloadMarkdown = async (meta: MergedMarkdownMetadata) => {
    const obj = await getStoredObject(meta.objectKey);
    if (!obj) return;
    triggerBrowserDownload(meta.fileName, obj.content, 'text/markdown');
  };

  const handleCopyMarkdown = async () => {
    if (!markdownContent) return;
    try {
      await navigator.clipboard.writeText(markdownContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-focused frame
    }
  };

  const toggleSeasonCollapse = (key: string) => {
    setCollapsedSeasons((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const allCollapsed =
    seasonGroups.length > 0 && seasonGroups.every((g) => Boolean(collapsedSeasons[g.key]));

  const toggleAllSeasons = () => {
    if (allCollapsed) {
      setCollapsedSeasons({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of seasonGroups) {
        next[g.key] = true;
      }
      setCollapsedSeasons(next);
    }
  };

  const showTaskPanel = taskState.active || taskState.logs.length > 0;
  const progressPct =
    taskState.total > 0
      ? Math.min(100, Math.round((taskState.completed / taskState.total) * 100))
      : 0;

  // Live metrics for active Markdown document
  const activeWordCount = useMemo(() => {
    if (activeMarkdownMeta?.wordCount !== undefined) return activeMarkdownMeta.wordCount;
    return markdownContent ? countWords(markdownContent) : 0;
  }, [activeMarkdownMeta, markdownContent]);

  const activeCharCount = useMemo(() => {
    if (activeMarkdownMeta?.charCount !== undefined) return activeMarkdownMeta.charCount;
    return markdownContent.length;
  }, [activeMarkdownMeta, markdownContent]);

  const activeTokenCount = useMemo(() => {
    if (activeMarkdownMeta?.estimatedTokens !== undefined) {
      return activeMarkdownMeta.estimatedTokens;
    }
    return estimateTokenCount(markdownContent, activeWordCount);
  }, [activeMarkdownMeta, markdownContent, activeWordCount]);

  const budgetStatus = getNotebookLmBudgetStatus(activeWordCount);

  return (
    <section aria-label="Download Queue and Season Markdown Merger" className="space-y-4">
      {/* 1. Compact Collapsible Download Jobs Console (Top) */}
      <div className="rounded-lg border border-slate-800 bg-[#0d141f]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setJobsExpanded((prev) => !prev)}
            aria-expanded={jobsExpanded}
            className="flex cursor-pointer items-center gap-2 text-left text-xs font-semibold text-slate-200 hover:text-white"
          >
            {jobsExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span>Download Jobs Console</span>
          </button>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-slate-400">
            <span>{downloadJobs.length} total</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400">{completedJobs.length} completed</span>
            {failedJobsCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-red-400">{failedJobsCount} failed</span>
                <button
                  type="button"
                  onClick={onClearFailedJobs}
                  className="cursor-pointer rounded border border-red-500/40 px-2 py-0.5 text-[11px] font-medium text-red-300 hover:bg-red-950/40"
                >
                  Clear Failed
                </button>
              </>
            )}
            {ungroupedJobs.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400">{ungroupedJobs.length} ungrouped</span>
              </>
            )}
          </div>
        </div>

        {jobsExpanded && (
          <div className="border-t border-slate-800">
            {downloadJobs.length === 0 ? (
              <p className="px-4 py-5 text-center text-xs text-slate-500">
                No subtitle download jobs recorded yet.
              </p>
            ) : (
              <div className="max-h-56 divide-y divide-slate-800/60 overflow-y-auto">
                {downloadJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between gap-3 px-4 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[12px] text-slate-200">
                        {job.fileName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {job.sourceType ? `${job.sourceType} · ` : ''}
                        {job.status === 'completed'
                          ? `Cleaned ${job.adBlocksRemoved} ad cues · ${formatBytes(job.sizeBytes)}`
                          : job.status === 'failed'
                            ? job.errorMessage || 'Download failed'
                            : 'Downloading & cleaning...'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`font-mono text-[11px] font-medium uppercase ${
                          job.status === 'completed'
                            ? 'text-emerald-400'
                            : job.status === 'failed'
                              ? 'text-red-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {job.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteJob(job.id)}
                        aria-label={`Delete job ${job.fileName}`}
                        className="cursor-pointer text-slate-500 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Live Processing Task & Activity Log */}
      {showTaskPanel && (
        <div
          aria-live="polite"
          className="rounded-lg border border-slate-700/90 bg-[#0d141f] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {taskState.active ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              ) : taskState.phase === 'completed_with_errors' ? (
                <AlertCircle className="h-4 w-4 text-amber-400" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              )}
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  {taskState.mode === 'download_and_merge'
                    ? 'Download & Season Merge Pipeline'
                    : taskState.mode === 'merge'
                      ? 'Season Markdown Merge'
                      : 'Subtitle Download Queue'}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-slate-300">
                  {taskState.currentLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
              <span className="text-slate-300">
                {taskState.completed} / {taskState.total} processed
              </span>
              <span className="text-emerald-400">{taskState.succeeded} ok</span>
              {taskState.failed > 0 && (
                <span className="text-red-400">{taskState.failed} failed</span>
              )}
              {!taskState.active && (
                <button
                  type="button"
                  onClick={onDismissTask}
                  aria-label="Clear task log"
                  className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {taskState.total > 0 && (
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all duration-200 ${
                  taskState.phase === 'completed_with_errors'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          {taskState.logs.length > 0 && (
            <div
              ref={logContainerRef}
              className="mt-3 max-h-36 overflow-y-auto rounded border border-slate-800 bg-[#090d12] p-3 font-mono text-[11px] leading-relaxed"
            >
              {taskState.logs.map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.level === 'error'
                      ? 'text-red-300'
                      : entry.level === 'success'
                        ? 'text-emerald-300'
                        : 'text-slate-400'
                  }
                >
                  <span className="mr-2 text-slate-600">[{entry.timestamp}]</span>
                  <span>{entry.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. Merge Options & Multi-Source Action Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-[#0e141d] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <label htmlFor="merge-interval-select" className="text-slate-400">
                Interval:
              </label>
              <select
                id="merge-interval-select"
                value={intervalSeconds}
                onChange={(e) => setIntervalSeconds(Number.parseInt(e.target.value, 10) || 60)}
                className="rounded border border-slate-700 bg-[#090d12] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value={30}>30s</option>
                <option value={60}>60s</option>
                <option value={120}>120s</option>
                <option value={300}>300s</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="merge-heading-select" className="text-slate-400">
                Heading:
              </label>
              <select
                id="merge-heading-select"
                value={headingFormat}
                onChange={(e) => setHeadingFormat(e.target.value as SeasonHeadingFormat)}
                className="rounded border border-slate-700 bg-[#090d12] px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="season_en">Season XX (EN)</option>
                <option value="stagione_it">Stagione XX (IT)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="merge-split-select" className="text-slate-400">
                Chunk Split:
              </label>
              <select
                id="merge-split-select"
                value={chunkSplitMode}
                onChange={(e) => setChunkSplitMode(e.target.value as ChunkSplitMode)}
                className="rounded border border-slate-700 bg-[#090d12] px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="none">Single file / season</option>
                <option value="ep_4">4 episodes / file</option>
                <option value="ep_6">6 episodes / file</option>
                <option value="ep_8">8 episodes / file</option>
                <option value="auto_50k">Auto-split (&gt;50k words)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".srt"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onUploadLocalSrts(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Local .SRT
            </button>

            <button
              type="button"
              disabled={isMerging || seasonGroups.length === 0}
              onClick={() => void handleRunMerge()}
              className="flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isMerging ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Layers className="h-3.5 w-3.5" />
              )}
              Clean &amp; Merge All Seasons ({seasonGroups.length})
            </button>
          </div>
        </div>

        {/* NotebookLM Ingestion Enrichment Toggles */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-800/80 pt-2.5 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={cleanAds}
              onChange={(e) => setCleanAds(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
            />
            <span>Strip ads &amp; HTML</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={normalizeSpeakersAndHi}
              onChange={(e) => setNormalizeSpeakersAndHi(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
            />
            <span>Normalize speakers &amp; strip HI/SFX</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeYamlFrontmatter}
              onChange={(e) => setIncludeYamlFrontmatter(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
            />
            <span>YAML frontmatter</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={generateAiSummaryToc}
              onChange={(e) => setGenerateAiSummaryToc(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
            />
            <span>AI Executive Summary &amp; TOC</span>
          </label>
        </div>
      </div>

      {mergeError && (
        <div
          role="alert"
          className="rounded-md border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          {mergeError}
        </div>
      )}

      {/* 4. Balanced 2-Column Workspace: Left (Seasons Ready to Merge) | Right (Merged Season Markdown) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column: Collapsible Season Accordions */}
        <div className="rounded-lg border border-slate-800 bg-[#0e141d] lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Seasons Ready to Merge
              </h2>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                {seasonGroups.length} season{seasonGroups.length === 1 ? '' : 's'} ·{' '}
                {completedJobs.length - ungroupedJobs.length} episode
                {completedJobs.length - ungroupedJobs.length === 1 ? '' : 's'}
              </p>
            </div>

            {seasonGroups.length > 1 && (
              <button
                type="button"
                onClick={toggleAllSeasons}
                className="cursor-pointer rounded border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                {allCollapsed ? 'Expand all' : 'Collapse all'}
              </button>
            )}
          </div>

          {seasonGroups.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm font-medium text-slate-200">
                No season episodes queued in Object Storage yet.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Download episode subtitles from Search or import local .srt files.
              </p>
              <button
                type="button"
                onClick={onGoToSearch}
                className="mt-4 cursor-pointer rounded-md border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
              >
                Go to Search
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {seasonGroups.map((group) => {
                const isCollapsed = Boolean(collapsedSeasons[group.key]);
                return (
                  <div key={group.key} className="p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => toggleSeasonCollapse(group.key)}
                        aria-expanded={!isCollapsed}
                        className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-slate-100">
                            {group.showName}
                          </h3>
                          <p className="mt-0.5 font-mono text-xs text-slate-400">
                            Season {String(group.season).padStart(2, '0')} · {group.jobs.length}{' '}
                            episode{group.jobs.length === 1 ? '' : 's'}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={isMerging}
                        onClick={() =>
                          void handleRunMerge({ showName: group.showName, season: group.season })
                        }
                        className="cursor-pointer whitespace-nowrap rounded-md border border-emerald-500/50 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        Merge Season {String(group.season).padStart(2, '0')}
                      </button>
                    </div>

                    {!isCollapsed && (
                      <ul className="mt-3 space-y-1.5">
                        {group.jobs.map((job) => (
                          <li
                            key={job.id}
                            className="flex items-center justify-between gap-2 rounded bg-[#090d12] px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="font-mono font-semibold text-amber-400">
                                E{String(job.episode ?? 0).padStart(2, '0')}
                              </span>
                              <span className="truncate font-mono text-[11px] text-slate-300">
                                {job.fileName}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2 text-[11px] text-slate-500">
                              {job.sourceType && job.sourceType !== 'OpenSubtitles' && (
                                <span className="font-mono text-sky-400">{job.sourceType}</span>
                              )}
                              <span className="font-mono tabular-nums">
                                {formatBytes(job.sizeBytes)}
                              </span>
                              <button
                                type="button"
                                onClick={() => onDeleteJob(job.id)}
                                aria-label={`Remove ${job.fileName}`}
                                className="cursor-pointer text-slate-500 hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {ungroupedJobs.length > 0 && (
            <div className="border-t border-slate-800 px-4 py-3">
              <button
                type="button"
                onClick={() => setUngroupedExpanded((v) => !v)}
                aria-expanded={ungroupedExpanded}
                className="flex w-full cursor-pointer items-center justify-between text-xs text-slate-400 hover:text-slate-200"
              >
                <span>
                  {ungroupedJobs.length} ungrouped file(s) without SxxExx metadata
                </span>
                {ungroupedExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
              {ungroupedExpanded && (
                <ul className="mt-2 space-y-1">
                  {ungroupedJobs.map((job) => (
                    <li
                      key={job.id}
                      className="flex items-center justify-between gap-2 rounded bg-[#090d12] px-2.5 py-1 text-[11px] text-slate-400"
                    >
                      <span className="truncate font-mono">{job.fileName}</span>
                      <button
                        type="button"
                        onClick={() => onDeleteJob(job.id)}
                        aria-label={`Remove ungrouped ${job.fileName}`}
                        className="cursor-pointer text-slate-500 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Tabbed, Minimizable & Searchable Merged Season Markdown */}
        <div className="rounded-lg border border-slate-800 bg-[#0e141d] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Merged Season Markdown
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                NotebookLM-ready transcripts grouped by Show &amp; Season, persisted in Object Storage.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {mergedFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPreviewMinimized((v) => !v)}
                  aria-expanded={!previewMinimized}
                  aria-label={previewMinimized ? 'Expand Markdown preview' : 'Minimize Markdown preview'}
                  className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  {previewMinimized ? (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" />
                      Expand
                    </>
                  ) : (
                    <>
                      <Minimize2 className="h-3.5 w-3.5" />
                      Minimize
                    </>
                  )}
                </button>
              )}

              {activeMarkdownMeta && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyMarkdown()}
                    className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadMarkdown(activeMarkdownMeta)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .MD
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Closeable Top Tabs for Generated Markdown Files */}
          {mergedFiles.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-[#0b1017] px-4 py-2">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
                {openTabs.map((file) => {
                  const isSelected = activeMarkdownMeta?.id === file.id;
                  return (
                    <div
                      key={file.id}
                      className={`flex shrink-0 items-center rounded border font-mono text-xs transition-colors ${
                        isSelected
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-800 bg-[#090d12] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void loadMarkdownPreview(file)}
                        className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span>{file.fileName}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCloseTab(file.id)}
                        aria-label={`Close tab ${file.fileName}`}
                        className="cursor-pointer border-l border-slate-800/80 px-1.5 py-1.5 text-slate-500 hover:text-slate-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
                {openTabs.length === 0 && (
                  <span className="py-1 text-xs text-slate-500">All preview tabs closed.</span>
                )}
              </div>

              {closedTabsCount > 0 && (
                <button
                  type="button"
                  onClick={handleRestoreTabs}
                  className="shrink-0 cursor-pointer rounded border border-slate-700 px-2 py-1 font-mono text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  Show all ({mergedFiles.length})
                </button>
              )}
            </div>
          )}

          {previewMinimized && activeMarkdownMeta ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-xs text-slate-400">
              <span className="text-slate-200">{activeMarkdownMeta.fileName}</span>
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                <span>{activeWordCount.toLocaleString()} words</span>
                <span aria-hidden="true">·</span>
                <span>~{activeTokenCount.toLocaleString()} tokens</span>
                <span aria-hidden="true">·</span>
                <span className={budgetStatus.toneClass}>{budgetStatus.label}</span>
              </div>
            </div>
          ) : activeMarkdownMeta ? (
            <div className="p-4">
              {/* NotebookLM Source Budgeting & Metadata Strip */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-2.5 font-mono text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-200">
                    {activeMarkdownMeta.fileName}
                  </span>
                  {activeMarkdownMeta.hasYamlFrontmatter && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-400">YAML</span>
                    </>
                  )}
                  {activeMarkdownMeta.hasAiSummary && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400">AI Summary</span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
                  <span>{activeMarkdownMeta.episodeCount} eps</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeWordCount.toLocaleString()} words</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeCharCount.toLocaleString()} chars</span>
                  <span aria-hidden="true">·</span>
                  <span>~{activeTokenCount.toLocaleString()} tokens</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(activeMarkdownMeta.sizeBytes)}</span>
                  <span aria-hidden="true">·</span>
                  <span className={budgetStatus.toneClass}>{budgetStatus.label}</span>
                </div>
              </div>

              {/* Full-Text Search Bar */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                  />
                  <input
                    type="text"
                    value={mdSearchQuery}
                    onChange={(e) => setMdSearchQuery(e.target.value)}
                    placeholder="Search transcript, speaker, or keyword..."
                    aria-label="Search merged Markdown"
                    className="w-full rounded-md border border-slate-700 bg-[#090d12] py-1.5 pl-8 pr-7 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                  />
                  {mdSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setMdSearchQuery('')}
                      aria-label="Clear Markdown search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-slate-500 hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {mdSearchQuery.trim() && (
                  <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-slate-400">
                    <span>
                      {renderedMarkdown.matchCount > 0
                        ? `${activeMatchIdx + 1} / ${renderedMarkdown.matchCount}`
                        : '0 matches'}
                    </span>
                    <button
                      type="button"
                      disabled={renderedMarkdown.matchCount === 0}
                      onClick={() =>
                        setActiveMatchIdx((prev) =>
                          prev <= 0 ? renderedMarkdown.matchCount - 1 : prev - 1,
                        )
                      }
                      aria-label="Previous match"
                      className="cursor-pointer rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={renderedMarkdown.matchCount === 0}
                      onClick={() =>
                        setActiveMatchIdx((prev) =>
                          prev >= renderedMarkdown.matchCount - 1 ? 0 : prev + 1,
                        )
                      }
                      aria-label="Next match"
                      className="cursor-pointer rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {loadingMd ? (
                <div className="flex items-center gap-2 py-12 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  Loading Markdown from Object Storage...
                </div>
              ) : (
                <div
                  ref={mdViewerRef}
                  tabIndex={0}
                  aria-label="Merged Markdown Document Viewer"
                  className="max-h-[540px] overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-slate-800/80 bg-[#090d12] p-4 font-mono text-xs leading-relaxed text-slate-200 focus:border-slate-700 focus:outline-none"
                >
                  {renderedMarkdown.nodes ||
                    'Select a merged Markdown tab above to load its contents from Object Storage.'}
                </div>
              )}
            </div>
          ) : (
            <div className="px-6 py-16 text-center">
              <p className="text-sm font-medium text-slate-200">
                {mergedFiles.length > 0
                  ? 'Select or restore a Markdown tab above to inspect it.'
                  : 'No merged Markdown documents generated yet.'}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Download episode .srt subtitles or import local .srt files, then click &ldquo;Merge Season&rdquo; to generate a NotebookLM-ready Markdown file.
              </p>
            </div>
          )}
        </div>
      </div>

    </section>
  );
}
