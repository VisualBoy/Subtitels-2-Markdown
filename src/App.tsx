import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConfigView } from './components/ConfigView';
import { HeaderBar } from './components/HeaderBar';
import { LibraryView } from './components/LibraryView';
import { QueueMergeView } from './components/QueueMergeView';
import { SearchView } from './components/SearchView';
import {
  deleteStoredObject,
  getStoredObject,
  putStoredObject,
} from './lib/objectStore';
import { cleanSrtContent, parseSubtitleFilename } from './lib/srtCleaner';
import {
  loadConfig,
  loadDownloadJobs,
  loadMergedFiles,
  loadSearchSessions,
  saveConfig,
  saveDownloadJobs,
  saveMergedFiles,
  saveSearchSessions,
} from './lib/storage';
import type {
  ChunkSplitMode,
  DownloadJobMetadata,
  MergedMarkdownMetadata,
  ProcessingTaskState,
  ProviderCredentialStatus,
  SearchFilters,
  SearchSession,
  SeasonHeadingFormat,
  SourceOriginType,
  SubtitleSearchResult,
  SubtitleStudioConfig,
  TabId,
  TaskLogEntry,
} from './types/subtitle';

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

function nowTimeLabel(): string {
  return new Date().toTimeString().slice(0, 8);
}

async function computeSha256(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return String(text.length);
}

async function parseApiJson<T>(res: Response, endpointLabel: string): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 120);
    throw new Error(
      `${endpointLabel} returned HTTP ${res.status} (non-JSON): ${snippet || res.statusText}`,
    );
  }
}

const INITIAL_TASK_STATE: ProcessingTaskState = {
  active: false,
  mode: 'download',
  phase: 'idle',
  total: 0,
  completed: 0,
  succeeded: 0,
  failed: 0,
  currentLabel: '',
  logs: [],
};

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('search');
  const [config, setConfig] = useState<SubtitleStudioConfig>(() => loadConfig());
  const [credentialStatus, setCredentialStatus] = useState<ProviderCredentialStatus | null>(null);

  const [sessions, setSessions] = useState<SearchSession[]>(() => loadSearchSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    () => loadSearchSessions()[0]?.id ?? null,
  );

  const [downloadJobs, setDownloadJobs] = useState<DownloadJobMetadata[]>(() =>
    loadDownloadJobs(),
  );
  const [mergedFiles, setMergedFiles] = useState<MergedMarkdownMetadata[]>(() =>
    loadMergedFiles(),
  );

  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isMerging, setIsMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [activityNotice, setActivityNotice] = useState<string | null>(null);
  const [taskState, setTaskState] = useState<ProcessingTaskState>(INITIAL_TASK_STATE);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId],
  );

  const showToast = useCallback((msg: string) => {
    setActivityNotice(msg);
    setTimeout(() => {
      setActivityNotice((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const appendTaskLog = useCallback((level: TaskLogEntry['level'], message: string) => {
    const entry: TaskLogEntry = {
      id: createId('log'),
      timestamp: nowTimeLabel(),
      level,
      message,
    };
    setTaskState((prev) => ({
      ...prev,
      logs: [...prev.logs, entry].slice(-80),
    }));
  }, []);

  const performSearch = useCallback(
    async (filters: SearchFilters) => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const res = await fetch('/api/subtitles/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(filters),
        });
        const data = await parseApiJson<{
          results?: SubtitleSearchResult[];
          sourceMode?: 'live' | 'demo';
          error?: string;
        }>(res, 'Search API');

        if (!res.ok) {
          throw new Error(data.error || 'Subtitle search failed.');
        }

        const newSession: SearchSession = {
          id: createId('sess'),
          query: filters.query,
          filters,
          resultCount: data.results?.length ?? 0,
          sourceMode: data.sourceMode ?? 'demo',
          createdAt: new Date().toISOString(),
          results: data.results ?? [],
        };

        const sessionKey = `${filters.query.trim().toLowerCase()}|${filters.language}|${filters.season ?? ''}|${filters.episode ?? ''}`;
        setSessions((prev) => {
          const deduped = prev.filter(
            (s) =>
              `${s.query.trim().toLowerCase()}|${s.filters.language}|${s.filters.season ?? ''}|${s.filters.episode ?? ''}` !==
              sessionKey,
          );
          const next = [newSession, ...deduped].slice(0, 12);
          saveSearchSessions(next);
          return next;
        });
        setActiveSessionId(newSession.id);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Unable to reach search API.');
      } finally {
        setIsSearching(false);
      }
    },
    [],
  );

  // Fetch server-side credential status & run initial search if no session exists
  useEffect(() => {
    void fetch('/api/config/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((status: ProviderCredentialStatus | null) => {
        if (status) setCredentialStatus(status);
      })
      .catch(() => {});

    if (loadSearchSessions().length === 0) {
      void performSearch({
        query: 'UFOs Investigating The Unknown',
        season: null,
        episode: null,
        language: config.defaultLanguage,
        hearingImpaired: config.hearingImpaired,
        showAiTranslated: config.showAiTranslated,
      });
    }
  }, [config.defaultLanguage, config.hearingImpaired, config.showAiTranslated, performSearch]);

  // F1-F4 keyboard shortcuts matching the studio workbench
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        setActiveTab('search');
      } else if (e.key === 'F2') {
        e.preventDefault();
        setActiveTab('queue');
      } else if (e.key === 'F3') {
        e.preventDefault();
        setActiveTab('library');
      } else if (e.key === 'F4') {
        e.preventDefault();
        setActiveTab('config');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSaveConfig = (next: SubtitleStudioConfig) => {
    setConfig(next);
    saveConfig(next);
  };

  const runMergeOnJobs = useCallback(
    async (
      jobsSource: DownloadJobMetadata[],
      options: {
        showName?: string;
        season?: number;
        intervalSeconds: number;
        cleanAds: boolean;
        headingFormat: SeasonHeadingFormat;
        includeYamlFrontmatter: boolean;
        normalizeSpeakersAndHi: boolean;
        chunkSplitMode: ChunkSplitMode;
        generateAiSummaryToc: boolean;
      },
      manageStandaloneTask: boolean,
    ): Promise<MergedMarkdownMetadata[]> => {
      setIsMerging(true);
      setMergeError(null);

      if (manageStandaloneTask) {
        setTaskState({
          active: true,
          mode: 'merge',
          phase: 'merging',
          total: 1,
          completed: 0,
          succeeded: 0,
          failed: 0,
          currentLabel: 'Cleaning SRTs and grouping by Show & Season...',
          logs: [
            {
              id: createId('log'),
              timestamp: nowTimeLabel(),
              level: 'info',
              message: 'Starting season Markdown merge...',
            },
          ],
        });
      }

      try {
        const eligibleJobs = jobsSource.filter((j) => {
          if (j.status !== 'completed' || !j.objectKey) return false;
          if (options.showName && j.showName !== options.showName) return false;
          if (options.season !== undefined && j.season !== options.season) return false;
          return true;
        });

        if (eligibleJobs.length === 0) {
          throw new Error('No downloaded subtitles available for season merging.');
        }

        const items = [];
        for (const job of eligibleJobs) {
          const obj = await getStoredObject(job.objectKey!);
          if (!obj) continue;
          items.push({
            fileName: job.fileName,
            content: obj.content,
            showName: job.showName,
            season: job.season,
            episode: job.episode,
            sourceType: (job.sourceType ?? 'OpenSubtitles') as SourceOriginType,
          });
        }

        if (items.length === 0) {
          throw new Error('Subtitle blobs could not be loaded from Object Storage.');
        }

        const res = await fetch('/api/merge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items,
            options: {
              intervalSeconds: options.intervalSeconds,
              cleanAds: options.cleanAds,
              adsPatterns: config.adsPatterns,
              headingFormat: options.headingFormat,
              includeYamlFrontmatter: options.includeYamlFrontmatter,
              normalizeSpeakersAndHi: options.normalizeSpeakersAndHi,
              chunkSplitMode: options.chunkSplitMode,
            },
          }),
        });

        const data = await parseApiJson<{
          outputs?: Array<{
            fileName: string;
            showName: string;
            season: number;
            episodeCount: number;
            episodeNumbers: number[];
            episodeRangeLabel: string;
            paragraphCount: number;
            wordCount: number;
            charCount: number;
            estimatedTokens: number;
            hasYamlFrontmatter: boolean;
            sourceType: SourceOriginType;
            markdown: string;
            objectKey: string;
            sizeBytes: number;
            sha256: string;
          }>;
          skipped?: string[];
          error?: string;
        }>(res, 'Merge API');

        if (!res.ok || !data.outputs) {
          throw new Error(data.error || 'Season Markdown merge failed.');
        }

        const now = new Date().toISOString();
        const createdMetas: MergedMarkdownMetadata[] = [];

        for (const out of data.outputs) {
          let finalMarkdown = out.markdown;
          let finalWordCount = out.wordCount;
          let finalCharCount = out.charCount;
          let finalTokens = out.estimatedTokens;
          let finalSizeBytes = out.sizeBytes;
          let finalSha256 = out.sha256;
          let hasAiSummary = false;

          if (options.generateAiSummaryToc) {
            setTaskState((prev) => ({
              ...prev,
              phase: 'enriching',
              currentLabel: `Generating AI Executive Summary & TOC for ${out.fileName}...`,
            }));
            appendTaskLog(
              'info',
              `Requesting web-grounded Gemini AI Summary & TOC for ${out.fileName} (metadata only)...`,
            );

            try {
              const sumRes = await fetch('/api/merge/summarize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  showName: out.showName,
                  season: out.season,
                  episodeNumbers: out.episodeNumbers,
                  sourceType: out.sourceType,
                  markdown: out.markdown,
                }),
              });
              const sumData = await parseApiJson<{
                markdown?: string;
                wordCount?: number;
                charCount?: number;
                estimatedTokens?: number;
                sizeBytes?: number;
                sha256?: string;
                groundingSources?: Array<{ title: string; uri: string }>;
                error?: string;
              }>(sumRes, 'AI Summary API');

              if (sumRes.ok && sumData.markdown) {
                finalMarkdown = sumData.markdown;
                finalWordCount = sumData.wordCount ?? out.wordCount;
                finalCharCount = sumData.charCount ?? finalMarkdown.length;
                finalTokens = sumData.estimatedTokens ?? out.estimatedTokens;
                finalSizeBytes = sumData.sizeBytes ?? out.sizeBytes;
                finalSha256 = sumData.sha256 ?? out.sha256;
                hasAiSummary = true;
                const srcCount = sumData.groundingSources?.length ?? 0;
                appendTaskLog(
                  'success',
                  `Enriched ${out.fileName} with web-grounded AI Summary & TOC (${srcCount} web source${srcCount === 1 ? '' : 's'}).`,
                );
              } else {
                appendTaskLog(
                  'info',
                  `AI Summary skipped for ${out.fileName}: ${sumData.error || 'unavailable'}`,
                );
              }
            } catch (aiErr) {
              appendTaskLog(
                'info',
                `AI Summary skipped for ${out.fileName}: ${aiErr instanceof Error ? aiErr.message : 'unavailable'}`,
              );
            }
          }

          await putStoredObject({
            key: out.objectKey,
            fileName: out.fileName,
            mimeType: 'text/markdown',
            content: finalMarkdown,
            sizeBytes: finalSizeBytes,
            sha256: finalSha256,
            createdAt: now,
          });

          createdMetas.push({
            id: createId('md'),
            fileName: out.fileName,
            objectKey: out.objectKey,
            showName: out.showName,
            season: out.season,
            episodeCount: out.episodeCount,
            episodeNumbers: out.episodeNumbers,
            episodeRangeLabel: out.episodeRangeLabel,
            paragraphCount: out.paragraphCount,
            wordCount: finalWordCount,
            charCount: finalCharCount,
            estimatedTokens: finalTokens,
            sizeBytes: finalSizeBytes,
            intervalSeconds: options.intervalSeconds,
            hasYamlFrontmatter: out.hasYamlFrontmatter,
            hasAiSummary,
            sourceType: out.sourceType,
            createdAt: now,
          });

          appendTaskLog(
            'success',
            `Generated ${out.fileName} (${out.episodeCount} episodes, ${finalWordCount.toLocaleString()} words, ~${finalTokens.toLocaleString()} tokens)`,
          );
        }

        if (data.skipped && data.skipped.length > 0) {
          appendTaskLog(
            'info',
            `Skipped ${data.skipped.length} file(s) without recognizable SxxExx metadata.`,
          );
        }

        setMergedFiles((prev) => {
          const mergedKeys = new Set(createdMetas.map((m) => m.objectKey));
          const remaining = prev.filter((p) => !mergedKeys.has(p.objectKey));
          const next = [...createdMetas, ...remaining];
          saveMergedFiles(next);
          return next;
        });

        if (manageStandaloneTask) {
          setTaskState((prev) => ({
            ...prev,
            active: false,
            phase: 'completed',
            completed: 1,
            succeeded: createdMetas.length,
            currentLabel: `Generated ${createdMetas.length} Markdown file(s).`,
          }));
        }

        showToast(
          `Generated ${createdMetas.length} season Markdown file${createdMetas.length === 1 ? '' : 's'}.`,
        );
        return createdMetas;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Season merge failed.';
        setMergeError(msg);
        appendTaskLog('error', `Merge error: ${msg}`);
        if (manageStandaloneTask) {
          setTaskState((prev) => ({
            ...prev,
            active: false,
            phase: 'completed_with_errors',
            completed: 1,
            failed: 1,
            currentLabel: msg,
          }));
        }
        return [];
      } finally {
        setIsMerging(false);
      }
    },
    [appendTaskLog, config.adsPatterns, showToast],
  );

  const handleMergeSeasons = useCallback(
    async (options: {
      showName?: string;
      season?: number;
      intervalSeconds: number;
      cleanAds: boolean;
      headingFormat: SeasonHeadingFormat;
      includeYamlFrontmatter: boolean;
      normalizeSpeakersAndHi: boolean;
      chunkSplitMode: ChunkSplitMode;
      generateAiSummaryToc: boolean;
    }): Promise<MergedMarkdownMetadata[]> => {
      return runMergeOnJobs(downloadJobs, options, true);
    },
    [downloadJobs, runMergeOnJobs],
  );

  const handleDownloadResults = async (
    resultsToDownload: SubtitleSearchResult[],
    autoMergeAfter = false,
  ) => {
    if (resultsToDownload.length === 0) return;

    // Immediately switch to Queue & Merge so user sees live progress & task log
    setActiveTab('queue');
    setMergeError(null);

    setTaskState({
      active: true,
      mode: autoMergeAfter ? 'download_and_merge' : 'download',
      phase: 'downloading',
      total: resultsToDownload.length,
      completed: 0,
      succeeded: 0,
      failed: 0,
      currentLabel: `Preparing ${resultsToDownload.length} subtitle download(s)...`,
      logs: [
        {
          id: createId('log'),
          timestamp: nowTimeLabel(),
          level: 'info',
          message: `Queued ${resultsToDownload.length} subtitle(s)${autoMergeAfter ? ' for download & season Markdown merge' : ''}.`,
        },
      ],
    });

    const newJobs: DownloadJobMetadata[] = resultsToDownload.map((res) => ({
      id: createId('job'),
      resultId: res.id,
      releaseName: res.releaseName,
      fileName: res.fileName,
      showName: res.showName,
      season: res.season,
      episode: res.episode,
      language: res.language,
      status: 'downloading',
      objectKey: null,
      sizeBytes: 0,
      adBlocksRemoved: 0,
      utf8Normalized: config.forceUtf8,
      createdAt: new Date().toISOString(),
    }));

    setDownloadJobs((prev) => {
      const next = [...newJobs, ...prev];
      saveDownloadJobs(next);
      return next;
    });

    const completedJobsBatch: DownloadJobMetadata[] = [];
    let succeededCount = 0;
    let failedCount = 0;

    for (let i = 0; i < resultsToDownload.length; i += 1) {
      const item = resultsToDownload[i];
      const job = newJobs[i];

      setTaskState((prev) => ({
        ...prev,
        currentLabel: `Downloading ${i + 1} of ${resultsToDownload.length}: ${item.fileName}`,
      }));
      appendTaskLog('info', `Fetching ${item.fileName}...`);

      try {
        const res = await fetch('/api/subtitles/download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            downloadHandle: item.downloadHandle,
            cleanAds: config.cleanAdsAfterDownload,
            forceUtf8: config.forceUtf8,
            adsPatterns: config.adsPatterns,
            showName: item.showName,
            season: item.season,
            episode: item.episode,
          }),
        });

        const data = await parseApiJson<{
          fileName?: string;
          objectKey?: string;
          cleanedSrt?: string;
          adBlocksRemoved?: number;
          utf8Normalized?: boolean;
          sizeBytes?: number;
          sha256?: string;
          remainingDownloads?: number | null;
          error?: string;
        }>(res, 'Download API');

        if (!res.ok || !data.cleanedSrt || !data.objectKey) {
          throw new Error(data.error || `Download failed (HTTP ${res.status}).`);
        }

        const completedAt = new Date().toISOString();
        await putStoredObject({
          key: data.objectKey,
          fileName: data.fileName || item.fileName,
          mimeType: 'application/x-subrip',
          content: data.cleanedSrt,
          sizeBytes: data.sizeBytes ?? data.cleanedSrt.length,
          sha256: data.sha256 ?? '',
          createdAt: completedAt,
        });

        const finishedJob: DownloadJobMetadata = {
          ...job,
          fileName: data.fileName || item.fileName,
          status: 'completed',
          objectKey: data.objectKey,
          sizeBytes: data.sizeBytes ?? data.cleanedSrt.length,
          adBlocksRemoved: data.adBlocksRemoved ?? 0,
          utf8Normalized: data.utf8Normalized ?? config.forceUtf8,
          completedAt,
        };
        completedJobsBatch.push(finishedJob);
        succeededCount += 1;

        if (typeof data.remainingDownloads === 'number') {
          setCredentialStatus((prev) =>
            prev ? { ...prev, remainingDownloads: data.remainingDownloads ?? null } : prev,
          );
        }

        setDownloadJobs((prev) => {
          const next = prev.map((j) => (j.id === job.id ? finishedJob : j));
          saveDownloadJobs(next);
          return next;
        });

        appendTaskLog(
          'success',
          `Saved ${finishedJob.fileName} (${finishedJob.adBlocksRemoved} ad cue(s) stripped)`,
        );
      } catch (err) {
        failedCount += 1;
        const errorMsg = err instanceof Error ? err.message : 'Download failed.';
        setDownloadJobs((prev) => {
          const next = prev.map((j) =>
            j.id === job.id ? { ...j, status: 'failed' as const, errorMessage: errorMsg } : j,
          );
          saveDownloadJobs(next);
          return next;
        });
        appendTaskLog('error', `Failed ${item.fileName}: ${errorMsg}`);
      }

      setTaskState((prev) => ({
        ...prev,
        completed: i + 1,
        succeeded: succeededCount,
        failed: failedCount,
      }));
    }

    if (autoMergeAfter && completedJobsBatch.length > 0) {
      setTaskState((prev) => ({
        ...prev,
        phase: 'merging',
        currentLabel: `Merging ${completedJobsBatch.length} cleaned SRT(s) into Season Markdown...`,
      }));
      appendTaskLog(
        'info',
        `Grouping ${completedJobsBatch.length} downloaded SRT(s) by show & season...`,
      );

      const merged = await runMergeOnJobs(
        completedJobsBatch,
        {
          intervalSeconds: config.mergeIntervalSeconds,
          cleanAds: config.cleanAdsAfterDownload,
          headingFormat: config.seasonHeadingFormat,
          includeYamlFrontmatter: config.includeYamlFrontmatter,
          normalizeSpeakersAndHi: config.normalizeSpeakersAndHi,
          chunkSplitMode: config.chunkSplitMode,
          generateAiSummaryToc: config.generateAiSummaryToc,
        },
        false,
      );

      setTaskState((prev) => ({
        ...prev,
        active: false,
        phase: failedCount > 0 || merged.length === 0 ? 'completed_with_errors' : 'completed',
        currentLabel:
          merged.length > 0
            ? `Completed: ${succeededCount} downloaded, ${merged.length} season Markdown file(s) generated.`
            : `Downloaded ${succeededCount} file(s); no season Markdown could be merged.`,
      }));
    } else {
      setTaskState((prev) => ({
        ...prev,
        active: false,
        phase: failedCount > 0 ? 'completed_with_errors' : 'completed',
        currentLabel:
          failedCount > 0
            ? `Completed with ${failedCount} error(s): ${succeededCount} saved to Object Storage.`
            : `Completed: ${succeededCount} cleaned SRT file(s) saved to Object Storage.`,
      }));

      if (completedJobsBatch.length > 0) {
        showToast(
          `Saved ${completedJobsBatch.length} cleaned SRT file${completedJobsBatch.length === 1 ? '' : 's'} to Object Storage.`,
        );
      }
    }
  };

  const handlePreviewResult = async (item: SubtitleSearchResult) => {
    const res = await fetch('/api/subtitles/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        downloadHandle: item.downloadHandle,
        cleanAds: config.cleanAdsAfterDownload,
        forceUtf8: config.forceUtf8,
        adsPatterns: config.adsPatterns,
      }),
    });
    const data = await parseApiJson<{
      fileName?: string;
      previewText?: string;
      totalBlocks?: number;
      adBlocksRemoved?: number;
      error?: string;
    }>(res, 'Preview API');

    if (!res.ok || !data.previewText) {
      throw new Error(data.error || 'Preview unavailable.');
    }
    return {
      fileName: data.fileName || item.fileName,
      previewText: data.previewText,
      totalBlocks: data.totalBlocks ?? 0,
      adBlocksRemoved: data.adBlocksRemoved ?? 0,
    };
  };

  const handleUploadLocalSrts = async (files: FileList) => {
    const uploadedJobs: DownloadJobMetadata[] = [];
    for (const file of Array.from(files)) {
      const raw = await file.text();
      const cleaned = cleanSrtContent(raw, {
        cleanAds: config.cleanAdsAfterDownload,
        forceUtf8: config.forceUtf8,
        adsPatterns: config.adsPatterns,
      });
      const parsed = parseSubtitleFilename(file.name);
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_');
      const objectKey = `subs/local-upload/${safeName}`;
      const sha = await computeSha256(cleaned.cleanedText);
      const sizeBytes = new TextEncoder().encode(cleaned.cleanedText).length;
      const now = new Date().toISOString();

      await putStoredObject({
        key: objectKey,
        fileName: file.name,
        mimeType: 'application/x-subrip',
        content: cleaned.cleanedText,
        sizeBytes,
        sha256: sha,
        createdAt: now,
      });

      uploadedJobs.push({
        id: createId('local'),
        resultId: createId('res'),
        releaseName: file.name.replace(/\.srt$/i, ''),
        fileName: file.name,
        showName: parsed.showName || 'Local Import',
        season: parsed.season,
        episode: parsed.episode,
        language: config.defaultLanguage,
        status: 'completed',
        objectKey,
        sizeBytes,
        adBlocksRemoved: cleaned.adBlocksRemoved,
        utf8Normalized: cleaned.utf8Normalized,
        sourceType: 'LocalSRT',
        createdAt: now,
        completedAt: now,
      });
    }

    if (uploadedJobs.length > 0) {
      setDownloadJobs((prev) => {
        const next = [...uploadedJobs, ...prev];
        saveDownloadJobs(next);
        return next;
      });
      showToast(`Imported ${uploadedJobs.length} local SRT file(s) into Object Storage.`);
    }
  };

  const handleClearFailedJobs = () => {
    setDownloadJobs((prev) => {
      const next = prev.filter((j) => j.status !== 'failed');
      saveDownloadJobs(next);
      return next;
    });
  };

  const handleDeleteJob = (jobId: string) => {
    const target = downloadJobs.find((j) => j.id === jobId);
    if (target?.objectKey) {
      void deleteStoredObject(target.objectKey);
    }
    setDownloadJobs((prev) => {
      const next = prev.filter((j) => j.id !== jobId);
      saveDownloadJobs(next);
      return next;
    });
  };

  const handleDeleteMerged = (mergedId: string) => {
    const target = mergedFiles.find((m) => m.id === mergedId);
    if (target?.objectKey) {
      void deleteStoredObject(target.objectKey);
    }
    setMergedFiles((prev) => {
      const next = prev.filter((m) => m.id !== mergedId);
      saveMergedFiles(next);
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-[#090d12] text-slate-200">
      <HeaderBar activeTab={activeTab} onSelectTab={setActiveTab} />

      <main className="mx-auto max-w-[1440px] px-6 py-6">
        {activityNotice && (
          <div
            role="status"
            className="mb-4 rounded-md border border-emerald-500/40 bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-200"
          >
            {activityNotice}
          </div>
        )}

        {activeTab === 'search' && (
          <SearchView
            config={config}
            credentialStatus={credentialStatus}
            sessions={sessions}
            activeSession={activeSession}
            downloadJobs={downloadJobs}
            isSearching={isSearching}
            searchError={searchError}
            onSearch={performSearch}
            onSelectSession={(id) => setActiveSessionId(id)}
            onDownloadResults={handleDownloadResults}
            onPreviewResult={handlePreviewResult}
            onOpenConfig={() => setActiveTab('config')}
          />
        )}

        {activeTab === 'queue' && (
          <QueueMergeView
            config={config}
            downloadJobs={downloadJobs}
            mergedFiles={mergedFiles}
            taskState={taskState}
            isMerging={isMerging}
            mergeError={mergeError}
            onDismissTask={() => setTaskState(INITIAL_TASK_STATE)}
            onUploadLocalSrts={handleUploadLocalSrts}
            onMergeSeasons={handleMergeSeasons}
            onDeleteJob={handleDeleteJob}
            onClearFailedJobs={handleClearFailedJobs}
            onGoToSearch={() => setActiveTab('search')}
          />
        )}

        {activeTab === 'library' && (
          <LibraryView
            downloadJobs={downloadJobs}
            mergedFiles={mergedFiles}
            onDeleteDownload={handleDeleteJob}
            onDeleteMerged={handleDeleteMerged}
            onGoToSearch={() => setActiveTab('search')}
          />
        )}

        {activeTab === 'config' && (
          <ConfigView
            config={config}
            credentialStatus={credentialStatus}
            onSaveConfig={handleSaveConfig}
            onCredentialUpdated={setCredentialStatus}
          />
        )}
      </main>
    </div>
  );
}
