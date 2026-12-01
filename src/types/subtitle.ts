export type TabId = 'search' | 'queue' | 'library' | 'config';

export type HearingImpairedMode = 'include' | 'exclude' | 'only';
export type AudioSyncMode = 'never' | 'auto' | 'ask';
export type SeasonHeadingFormat = 'season_en' | 'stagione_it';
export type ChunkSplitMode = 'none' | 'ep_4' | 'ep_6' | 'ep_8' | 'auto_50k';
export type SourceOriginType = 'OpenSubtitles' | 'LocalSRT' | 'Mixed';

export interface SubtitleStudioConfig {
  preferredEngine: 'OpenSubtitles';
  defaultLanguage: string;
  audioSync: AudioSyncMode;
  hearingImpaired: HearingImpairedMode;
  skipSetupOnStart: boolean;
  forceUtf8: boolean;
  autoSelectBestMatch: boolean;
  showAiTranslated: boolean;
  cleanAdsAfterDownload: boolean;
  adsPatterns: string[];
  mergeIntervalSeconds: number;
  seasonHeadingFormat: SeasonHeadingFormat;
  includeYamlFrontmatter: boolean;
  normalizeSpeakersAndHi: boolean;
  chunkSplitMode: ChunkSplitMode;
  generateAiSummaryToc: boolean;
}

export interface ProviderCredentialStatus {
  configured: boolean;
  source: 'env' | 'session' | 'demo';
  maskedApiKey: string | null;
  username: string | null;
  userAgent: string;
  hasUserCredentials: boolean;
  remainingDownloads: number | null;
  lastTestedAt: string | null;
}

export interface SearchFilters {
  query: string;
  season?: number | null;
  episode?: number | null;
  imdbId?: string;
  language: string;
  hearingImpaired: HearingImpairedMode;
  showAiTranslated: boolean;
}

export interface SubtitleSearchResult {
  id: string;
  /** Opaque server-encrypted token; never exposes provider file_id or download URL */
  downloadHandle: string;
  releaseName: string;
  fileName: string;
  showName: string;
  season: number | null;
  episode: number | null;
  providerSeason?: number | null;
  providerEpisode?: number | null;
  episodeTitle: string | null;
  language: string;
  downloads: number;
  matchScore: number;
  hearingImpaired: boolean;
  aiTranslated: boolean;
  machineTranslated: boolean;
  hashMatch: boolean;
  uploader: string;
  fps: number | null;
  year: number | null;
  imdbId: string | null;
  uploadDate: string | null;
  sourceMode: 'live' | 'demo';
}

export interface TaskLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'error';
  message: string;
}

export interface ProcessingTaskState {
  active: boolean;
  mode: 'download' | 'download_and_merge' | 'merge';
  phase: 'idle' | 'downloading' | 'merging' | 'enriching' | 'completed' | 'completed_with_errors';
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  currentLabel: string;
  logs: TaskLogEntry[];
}

export interface ShowSuggestion {
  title: string;
  year: number | null;
  imdbId: string | null;
  subtitleCount: number;
  seasonsCount: number | null;
  kind: 'series' | 'movie' | 'episode';
}

export interface SearchSession {
  id: string;
  query: string;
  filters: SearchFilters;
  resultCount: number;
  sourceMode: 'live' | 'demo';
  createdAt: string;
  results: SubtitleSearchResult[];
}

export type DownloadJobStatus = 'queued' | 'downloading' | 'cleaning' | 'completed' | 'failed';

export interface DownloadJobMetadata {
  id: string;
  resultId: string;
  releaseName: string;
  fileName: string;
  showName: string;
  season: number | null;
  episode: number | null;
  language: string;
  status: DownloadJobStatus;
  objectKey: string | null;
  sizeBytes: number;
  adBlocksRemoved: number;
  utf8Normalized: boolean;
  sourceType?: 'OpenSubtitles' | 'LocalSRT';
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
}

export interface MergedMarkdownMetadata {
  id: string;
  fileName: string;
  objectKey: string;
  showName: string;
  season: number;
  episodeCount: number;
  episodeNumbers: number[];
  episodeRangeLabel?: string;
  paragraphCount: number;
  wordCount: number;
  charCount?: number;
  estimatedTokens?: number;
  sizeBytes: number;
  intervalSeconds: number;
  hasYamlFrontmatter?: boolean;
  hasAiSummary?: boolean;
  sourceType?: SourceOriginType;
  createdAt: string;
}

export interface StoredObjectRecord {
  key: string;
  fileName: string;
  mimeType: 'application/x-subrip' | 'text/markdown';
  content: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}
