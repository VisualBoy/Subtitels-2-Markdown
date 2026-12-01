import crypto from 'node:crypto';
import type {
  ProviderCredentialStatus,
  SearchFilters,
  SubtitleSearchResult,
} from '../types/subtitle.ts';
import { maskApiKey, sealPayload, unsealPayload } from './cryptoVault.ts';
import { buildDemoSrtContent, searchDemoCatalog } from './demoCatalog.ts';
import { parseSubtitleFilename } from '../lib/srtCleaner.ts';

const OPENSUBTITLES_BASE = 'https://api.opensubtitles.com/api/v1';

// Short-lived JWT cache (per API key + username) so batch downloads do not hit the 1 req/sec /login rate limit
const jwtCache = new Map<string, { token: string; expiresAt: number }>();
const inflightLogins = new Map<
  string,
  Promise<{ token: string | null; remainingDownloads: number | null; error?: string }>
>();

function credentialCacheKey(creds: ServerCredentials): string {
  return crypto
    .createHash('sha256')
    .update(`${creds.apiKey ?? ''}:${creds.username ?? ''}:${creds.password ?? ''}`)
    .digest('hex');
}

export interface ServerCredentials {
  apiKey?: string;
  username?: string;
  password?: string;
  userAgent?: string;
  jwtToken?: string;
  lastTestedAt?: string;
  remainingDownloads?: number | null;
}

interface OpaqueDownloadToken {
  mode: 'live' | 'demo';
  fileId?: number;
  demoId?: string;
  fileName: string;
}

export function resolveEffectiveCredentials(
  sessionCreds: ServerCredentials | null,
): { creds: ServerCredentials; source: 'env' | 'session' | 'demo' } {
  if (sessionCreds?.apiKey && sessionCreds.apiKey.trim().length > 0) {
    return {
      creds: {
        ...sessionCreds,
        userAgent: sessionCreds.userAgent?.trim() || 'SubtitleStudio v1.0',
      },
      source: 'session',
    };
  }

  const envKey = process.env.OPENSUBTITLES_API_KEY?.trim();
  if (envKey) {
    return {
      creds: {
        apiKey: envKey,
        username: process.env.OPENSUBTITLES_USERNAME?.trim(),
        password: process.env.OPENSUBTITLES_PASSWORD?.trim(),
        userAgent: process.env.OPENSUBTITLES_USER_AGENT?.trim() || 'SubtitleStudio v1.0',
      },
      source: 'env',
    };
  }

  return {
    creds: {
      userAgent: 'SubtitleStudio v1.0',
    },
    source: 'demo',
  };
}

export function toCredentialStatus(
  creds: ServerCredentials,
  source: 'env' | 'session' | 'demo',
): ProviderCredentialStatus {
  return {
    configured: source !== 'demo' && Boolean(creds.apiKey),
    source,
    maskedApiKey: maskApiKey(creds.apiKey),
    username: creds.username ? creds.username : null,
    userAgent: creds.userAgent || 'SubtitleStudio v1.0',
    hasUserCredentials: Boolean(creds.username && creds.password),
    remainingDownloads: creds.remainingDownloads ?? null,
    lastTestedAt: creds.lastTestedAt ?? null,
  };
}

function buildHeaders(creds: ServerCredentials, jwtToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': creds.userAgent || 'SubtitleStudio v1.0',
  };
  if (creds.apiKey) {
    headers['Api-Key'] = creds.apiKey;
  }
  if (jwtToken || creds.jwtToken) {
    headers['Authorization'] = `Bearer ${jwtToken || creds.jwtToken}`;
  }
  return headers;
}

export async function loginOpenSubtitles(
  creds: ServerCredentials,
  forceRefresh = false,
): Promise<{ token: string | null; remainingDownloads: number | null; error?: string }> {
  if (!creds.apiKey) {
    return { token: null, remainingDownloads: null, error: 'Missing OpenSubtitles API key.' };
  }
  if (!creds.username || !creds.password) {
    return { token: null, remainingDownloads: null };
  }

  const cacheKey = credentialCacheKey(creds);
  if (!forceRefresh) {
    const cached = jwtCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { token: cached.token, remainingDownloads: null };
    }
  }

  const existingPromise = inflightLogins.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const loginPromise = (async () => {
    try {
      let res = await fetch(`${OPENSUBTITLES_BASE}/login`, {
        method: 'POST',
        headers: buildHeaders(creds),
        body: JSON.stringify({
          username: creds.username,
          password: creds.password,
        }),
      });

      // Retry once if OpenSubtitles 1 req/sec login rate limit triggers
      if (res.status === 429) {
        await new Promise((resolve) => setTimeout(resolve, 1150));
        res = await fetch(`${OPENSUBTITLES_BASE}/login`, {
          method: 'POST',
          headers: buildHeaders(creds),
          body: JSON.stringify({
            username: creds.username,
            password: creds.password,
          }),
        });
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          token: null,
          remainingDownloads: null,
          error: `OpenSubtitles login failed (${res.status}): ${errText || res.statusText}`,
        };
      }

      const data = (await res.json()) as {
        token?: string;
        user?: { allowed_downloads?: number };
      };

      if (data.token) {
        jwtCache.set(cacheKey, {
          token: data.token,
          expiresAt: Date.now() + 30 * 60 * 1000,
        });
      }

      return {
        token: data.token ?? null,
        remainingDownloads:
          typeof data.user?.allowed_downloads === 'number' ? data.user.allowed_downloads : null,
      };
    } finally {
      inflightLogins.delete(cacheKey);
    }
  })();

  inflightLogins.set(cacheKey, loginPromise);
  return loginPromise;
}

export async function searchOpenSubtitles(
  filters: SearchFilters,
  creds: ServerCredentials,
  source: 'env' | 'session' | 'demo',
): Promise<{ results: SubtitleSearchResult[]; sourceMode: 'live' | 'demo'; notice?: string }> {
  if (source === 'demo' || !creds.apiKey) {
    const demoResults = searchDemoCatalog({
      query: filters.query,
      season: filters.season,
      episode: filters.episode,
      imdbId: filters.imdbId,
      language: filters.language,
      hearingImpaired: filters.hearingImpaired,
      showAiTranslated: filters.showAiTranslated,
    });
    return {
      results: demoResults,
      sourceMode: 'demo',
    };
  }

  const url = new URL(`${OPENSUBTITLES_BASE}/subtitles`);
  if (filters.query.trim()) {
    url.searchParams.set('query', filters.query.trim());
  }
  if (filters.season) {
    url.searchParams.set('season_number', String(filters.season));
  }
  if (filters.episode) {
    url.searchParams.set('episode_number', String(filters.episode));
  }
  if (filters.imdbId?.trim()) {
    url.searchParams.set('imdb_id', filters.imdbId.trim().replace(/^tt/, ''));
  }
  if (filters.language && filters.language !== 'all') {
    url.searchParams.set('languages', filters.language.toLowerCase());
  }
  if (filters.hearingImpaired === 'only') {
    url.searchParams.set('hearing_impaired', 'only');
  } else if (filters.hearingImpaired === 'exclude') {
    url.searchParams.set('hearing_impaired', 'exclude');
  } else {
    url.searchParams.set('hearing_impaired', 'include');
  }
  if (!filters.showAiTranslated) {
    url.searchParams.set('ai_translated', 'exclude');
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: buildHeaders(creds),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`OpenSubtitles search error (${res.status}): ${detail || res.statusText}`);
  }

  let json: {
    data?: Array<{
      id: string;
      attributes?: {
        language?: string;
        download_count?: number;
        hearing_impaired?: boolean;
        ai_translated?: boolean;
        machine_translated?: boolean;
        moviehash_match?: boolean;
        fps?: number;
        release?: string;
        upload_date?: string;
        uploader?: { name?: string };
        feature_details?: {
          title?: string;
          movie_name?: string;
          year?: number;
          imdb_id?: number;
          season_number?: number;
          episode_number?: number;
          parent_title?: string;
        };
        files?: Array<{ file_id?: number; file_name?: string }>;
      };
    }>;
  };

  const rawText = await res.text();
  try {
    json = JSON.parse(rawText) as typeof json;
  } catch {
    throw new Error(
      `OpenSubtitles search returned non-JSON response (HTTP ${res.status}): ${rawText.slice(0, 120)}`,
    );
  }

  const rawItems = json.data ?? [];
  const results: SubtitleSearchResult[] = [];

  for (const item of rawItems) {
    const attr = item.attributes;
    if (!attr) continue;
    const primaryFile = attr.files?.[0];
    if (!primaryFile?.file_id) continue;

    const releaseName = attr.release || primaryFile.file_name || `subtitle-${item.id}`;
    const fileName = primaryFile.file_name || `${releaseName}.srt`;
    const parsedRelease = parseSubtitleFilename(releaseName);
    const parsedFile = parseSubtitleFilename(fileName);
    const fd = attr.feature_details;

    const parsedSeason = parsedRelease.season ?? parsedFile.season;
    const parsedEpisode = parsedRelease.episode ?? parsedFile.episode;
    const providerSeason =
      typeof fd?.season_number === 'number' ? fd.season_number : null;
    const providerEpisode =
      typeof fd?.episode_number === 'number' ? fd.episode_number : null;

    // Prefer explicit SxxExx / NNxNN from release or file name over OpenSubtitles feature_details
    const season = parsedSeason ?? providerSeason;
    const episode = parsedEpisode ?? providerEpisode;

    const showName =
      parsedRelease.showName ||
      parsedFile.showName ||
      fd?.parent_title ||
      fd?.title ||
      releaseName.split('.')[0] ||
      'Unknown';

    const score = Math.min(
      99,
      60 +
        (attr.moviehash_match ? 25 : 0) +
        Math.min(14, Math.floor(Math.log10(Math.max(1, attr.download_count ?? 1)) * 4)),
    );

    results.push({
      id: `os-${item.id}`,
      // Sealed server-side token: browser never sees file_id or OpenSubtitles link
      downloadHandle: sealPayload<OpaqueDownloadToken>({
        mode: 'live',
        fileId: primaryFile.file_id,
        fileName,
      }),
      releaseName,
      fileName,
      showName,
      season,
      episode,
      providerSeason,
      providerEpisode,
      episodeTitle: fd?.title ?? null,
      language: attr.language || filters.language || 'en',
      downloads: attr.download_count ?? 0,
      matchScore: score,
      hearingImpaired: Boolean(attr.hearing_impaired),
      aiTranslated: Boolean(attr.ai_translated),
      machineTranslated: Boolean(attr.machine_translated),
      hashMatch: Boolean(attr.moviehash_match),
      uploader: attr.uploader?.name || 'Unknown',
      fps: typeof attr.fps === 'number' && attr.fps > 0 ? attr.fps : null,
      year: typeof fd?.year === 'number' && fd.year > 0 ? fd.year : null,
      imdbId: fd?.imdb_id ? `tt${String(fd.imdb_id).padStart(7, '0')}` : null,
      uploadDate: attr.upload_date ? attr.upload_date.slice(0, 10) : null,
      sourceMode: 'live',
    });
  }

  return {
    results,
    sourceMode: 'live',
  };
}

export async function downloadFromProvider(
  downloadHandle: string,
  creds: ServerCredentials,
): Promise<{ fileName: string; rawSrt: string; remainingDownloads: number | null }> {
  const token = unsealPayload<OpaqueDownloadToken>(downloadHandle);
  if (!token) {
    throw new Error('Invalid or expired subtitle download handle. Please re-run your search.');
  }

  if (token.mode === 'demo' && token.demoId) {
    const demo = buildDemoSrtContent(token.demoId);
    if (!demo) {
      throw new Error('Subtitle item was not found in catalog.');
    }
    return {
      fileName: demo.fileName,
      rawSrt: demo.rawSrt,
      remainingDownloads: null,
    };
  }

  if (!creds.apiKey || !token.fileId) {
    throw new Error('OpenSubtitles API key is required for live subtitle downloads.');
  }

  let jwtToken = creds.jwtToken;
  if (!jwtToken && creds.username && creds.password) {
    const auth = await loginOpenSubtitles(creds);
    if (auth.error) {
      throw new Error(auth.error);
    }
    jwtToken = auth.token ?? undefined;
  }

  let dlRes = await fetch(`${OPENSUBTITLES_BASE}/download`, {
    method: 'POST',
    headers: buildHeaders(creds, jwtToken),
    body: JSON.stringify({ file_id: token.fileId }),
  });

  if (dlRes.status === 401 && creds.username && creds.password) {
    const refreshed = await loginOpenSubtitles(creds, true);
    if (!refreshed.error && refreshed.token) {
      jwtToken = refreshed.token;
      dlRes = await fetch(`${OPENSUBTITLES_BASE}/download`, {
        method: 'POST',
        headers: buildHeaders(creds, jwtToken),
        body: JSON.stringify({ file_id: token.fileId }),
      });
    }
  } else if (dlRes.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 1150));
    dlRes = await fetch(`${OPENSUBTITLES_BASE}/download`, {
      method: 'POST',
      headers: buildHeaders(creds, jwtToken),
      body: JSON.stringify({ file_id: token.fileId }),
    });
  }

  const dlRaw = await dlRes.text();
  if (!dlRes.ok) {
    throw new Error(
      `OpenSubtitles download API failed (${dlRes.status}): ${dlRaw.slice(0, 200) || dlRes.statusText}`,
    );
  }

  let dlData: {
    link?: string;
    file_name?: string;
    remaining?: number;
  };
  try {
    dlData = JSON.parse(dlRaw) as typeof dlData;
  } catch {
    throw new Error(
      `OpenSubtitles download API returned invalid JSON (HTTP ${dlRes.status}).`,
    );
  }

  if (!dlData.link) {
    throw new Error('OpenSubtitles did not return a subtitle file stream.');
  }

  const fileRes = await fetch(dlData.link, {
    headers: {
      'User-Agent': creds.userAgent || 'SubtitleStudio v1.0',
      Accept: 'text/plain, application/x-subrip, */*',
    },
  });
  if (!fileRes.ok) {
    throw new Error(`Failed to retrieve subtitle payload (HTTP ${fileRes.status}).`);
  }

  const buffer = Buffer.from(await fileRes.arrayBuffer());
  const rawSrt = buffer.toString('utf8');
  if (rawSrt.trimStart().toLowerCase().startsWith('<!doctype') || rawSrt.trimStart().toLowerCase().startsWith('<html')) {
    throw new Error('OpenSubtitles CDN returned an HTML page instead of an SRT file.');
  }

  return {
    fileName: dlData.file_name || token.fileName,
    rawSrt,
    remainingDownloads: typeof dlData.remaining === 'number' ? dlData.remaining : null,
  };
}
