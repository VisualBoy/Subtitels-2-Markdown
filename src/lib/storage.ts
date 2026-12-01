import { DEFAULT_ADS_PATTERNS } from './srtCleaner';
import type {
  DownloadJobMetadata,
  MergedMarkdownMetadata,
  SearchSession,
  SubtitleStudioConfig,
} from '../types/subtitle';

const CONFIG_STORAGE_KEY = 'subtitle_studio.config.v1';
const SESSIONS_STORAGE_KEY = 'subtitle_studio.search_sessions.v1';
const DOWNLOADS_STORAGE_KEY = 'subtitle_studio.downloads.v1';
const MERGED_STORAGE_KEY = 'subtitle_studio.merged.v1';

export const DEFAULT_CONFIG: SubtitleStudioConfig = {
  preferredEngine: 'OpenSubtitles',
  defaultLanguage: 'en',
  audioSync: 'never',
  hearingImpaired: 'include',
  skipSetupOnStart: false,
  forceUtf8: true,
  autoSelectBestMatch: false,
  showAiTranslated: true,
  cleanAdsAfterDownload: true,
  adsPatterns: DEFAULT_ADS_PATTERNS,
  mergeIntervalSeconds: 60,
  seasonHeadingFormat: 'season_en',
  includeYamlFrontmatter: true,
  normalizeSpeakersAndHi: true,
  chunkSplitMode: 'none',
  generateAiSummaryToc: false,
};

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadConfig(): SubtitleStudioConfig {
  const saved = safeReadJson<Partial<SubtitleStudioConfig>>(CONFIG_STORAGE_KEY, {});
  return {
    ...DEFAULT_CONFIG,
    ...saved,
    adsPatterns:
      Array.isArray(saved.adsPatterns) && saved.adsPatterns.length > 0
        ? saved.adsPatterns
        : DEFAULT_CONFIG.adsPatterns,
  };
}

export function saveConfig(config: SubtitleStudioConfig): void {
  safeWriteJson(CONFIG_STORAGE_KEY, config);
}

export function loadSearchSessions(): SearchSession[] {
  return safeReadJson<SearchSession[]>(SESSIONS_STORAGE_KEY, []);
}

export function saveSearchSessions(sessions: SearchSession[]): void {
  safeWriteJson(SESSIONS_STORAGE_KEY, sessions.slice(0, 12));
}

export function loadDownloadJobs(): DownloadJobMetadata[] {
  return safeReadJson<DownloadJobMetadata[]>(DOWNLOADS_STORAGE_KEY, []);
}

export function saveDownloadJobs(jobs: DownloadJobMetadata[]): void {
  safeWriteJson(DOWNLOADS_STORAGE_KEY, jobs.slice(0, 200));
}

export function loadMergedFiles(): MergedMarkdownMetadata[] {
  return safeReadJson<MergedMarkdownMetadata[]>(MERGED_STORAGE_KEY, []);
}

export function saveMergedFiles(files: MergedMarkdownMetadata[]): void {
  safeWriteJson(MERGED_STORAGE_KEY, files.slice(0, 100));
}
