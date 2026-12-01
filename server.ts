import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import {
  cleanSrtContent,
  DEFAULT_ADS_PATTERNS,
  injectAiSummaryIntoMarkdown,
  mergeSeasonSubtitles,
  type MergeInputItem,
  type MergeSeasonOptions,
} from './src/lib/srtCleaner.ts';
import { parseCookieHeader, sealPayload, unsealPayload } from './src/server/cryptoVault.ts';
import { getDemoSuggestions } from './src/server/demoCatalog.ts';
import { generateSummaryAndToc } from './src/server/geminiEnricher.ts';
import {
  downloadFromProvider,
  loginOpenSubtitles,
  resolveEffectiveCredentials,
  searchOpenSubtitles,
  toCredentialStatus,
  type ServerCredentials,
} from './src/server/openSubtitlesAdapter.ts';
import type { SearchFilters } from './src/types/subtitle.ts';

dotenv.config();

const VAULT_COOKIE_NAME = 'ss_vault';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function readSessionCredentials(req: Request): ServerCredentials | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const raw = cookies[VAULT_COOKIE_NAME];
  if (!raw) return null;
  return unsealPayload<ServerCredentials>(raw);
}

function writeSessionCookie(req: Request, res: Response, creds: ServerCredentials | null): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https';
  const sameSiteFlag = isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax';

  if (!creds) {
    res.setHeader(
      'Set-Cookie',
      `${VAULT_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0; ${sameSiteFlag}`,
    );
    return;
  }

  const sealed = sealPayload(creds);
  res.setHeader(
    'Set-Cookie',
    `${VAULT_COOKIE_NAME}=${encodeURIComponent(sealed)}; HttpOnly; Path=/; Max-Age=2592000; ${sameSiteFlag}`,
  );
}

function slugifySegment(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}

function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'subtitle-studio', timestamp: new Date().toISOString() });
  });

  app.get('/api/config/status', (req, res) => {
    const sessionCreds = readSessionCredentials(req);
    const { creds, source } = resolveEffectiveCredentials(sessionCreds);
    res.json(toCredentialStatus(creds, source));
  });

  app.post('/api/config/credentials', (req, res) => {
    const existing = readSessionCredentials(req) ?? {};
    const body = (req.body ?? {}) as {
      apiKey?: string;
      username?: string;
      password?: string;
      userAgent?: string;
    };

    const nextApiKey =
      typeof body.apiKey === 'string' && body.apiKey.trim().length > 0
        ? body.apiKey.trim()
        : existing.apiKey;
    const nextUsername =
      typeof body.username === 'string' ? body.username.trim() : existing.username;
    const nextPassword =
      typeof body.password === 'string' && body.password.length > 0
        ? body.password
        : existing.password;
    const nextUserAgent =
      typeof body.userAgent === 'string' && body.userAgent.trim().length > 0
        ? body.userAgent.trim()
        : existing.userAgent || 'SubtitleStudio v1.0';

    const updated: ServerCredentials = {
      apiKey: nextApiKey,
      username: nextUsername,
      password: nextPassword,
      userAgent: nextUserAgent,
      jwtToken: undefined,
      lastTestedAt: existing.lastTestedAt,
      remainingDownloads: existing.remainingDownloads,
    };

    writeSessionCookie(req, res, updated);
    const { creds, source } = resolveEffectiveCredentials(updated);
    res.json(toCredentialStatus(creds, source));
  });

  app.delete('/api/config/credentials', (req, res) => {
    writeSessionCookie(req, res, null);
    const { creds, source } = resolveEffectiveCredentials(null);
    res.json(toCredentialStatus(creds, source));
  });

  app.post('/api/config/test', async (req, res) => {
    const sessionCreds = readSessionCredentials(req);
    const { creds, source } = resolveEffectiveCredentials(sessionCreds);

    if (source === 'demo' || !creds.apiKey) {
      res.json({
        ok: true,
        sourceMode: 'demo',
        message: 'No OpenSubtitles API key configured. Built-in Demo Catalog is active and ready.',
        status: toCredentialStatus(creds, source),
      });
      return;
    }

    try {
      let remaining = creds.remainingDownloads ?? null;
      let jwtToken = creds.jwtToken;
      if (creds.username && creds.password) {
        const auth = await loginOpenSubtitles(creds);
        if (auth.error) {
          res.status(401).json({
            ok: false,
            message: auth.error,
            status: toCredentialStatus(creds, source),
          });
          return;
        }
        jwtToken = auth.token ?? undefined;
        remaining = auth.remainingDownloads;
      } else {
        await searchOpenSubtitles(
          {
            query: 'matrix',
            language: 'en',
            hearingImpaired: 'include',
            showAiTranslated: true,
          },
          creds,
          source,
        );
      }

      const testedAt = new Date().toISOString();
      if (source === 'session') {
        writeSessionCookie(req, res, {
          ...creds,
          jwtToken,
          remainingDownloads: remaining,
          lastTestedAt: testedAt,
        });
      }

      res.json({
        ok: true,
        sourceMode: 'live',
        message: creds.username
          ? 'OpenSubtitles API key and account login verified.'
          : 'OpenSubtitles API key verified for search (add account credentials to enable live downloads).',
        status: toCredentialStatus(
          { ...creds, remainingDownloads: remaining, lastTestedAt: testedAt },
          source,
        ),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OpenSubtitles verification failed.';
      res.status(502).json({
        ok: false,
        message: msg,
        status: toCredentialStatus(creds, source),
      });
    }
  });

  app.get('/api/subtitles/suggestions', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const suggestions = getDemoSuggestions(q);
    res.json({ suggestions });
  });

  app.post('/api/subtitles/search', async (req, res) => {
    const body = (req.body ?? {}) as Partial<SearchFilters>;
    const filters: SearchFilters = {
      query: typeof body.query === 'string' ? body.query : '',
      season: typeof body.season === 'number' && body.season > 0 ? body.season : null,
      episode: typeof body.episode === 'number' && body.episode > 0 ? body.episode : null,
      imdbId: typeof body.imdbId === 'string' ? body.imdbId : '',
      language: typeof body.language === 'string' && body.language ? body.language : 'en',
      hearingImpaired:
        body.hearingImpaired === 'exclude' || body.hearingImpaired === 'only'
          ? body.hearingImpaired
          : 'include',
      showAiTranslated: body.showAiTranslated !== false,
    };

    const sessionCreds = readSessionCredentials(req);
    const { creds, source } = resolveEffectiveCredentials(sessionCreds);

    try {
      const result = await searchOpenSubtitles(filters, creds, source);
      res.json({
        results: result.results,
        totalCount: result.results.length,
        sourceMode: result.sourceMode,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to search subtitles.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/subtitles/preview', async (req, res) => {
    const body = (req.body ?? {}) as {
      downloadHandle?: string;
      cleanAds?: boolean;
      forceUtf8?: boolean;
      adsPatterns?: string[];
    };

    if (!body.downloadHandle) {
      res.status(400).json({ error: 'Missing subtitle download handle.' });
      return;
    }

    const sessionCreds = readSessionCredentials(req);
    const { creds } = resolveEffectiveCredentials(sessionCreds);

    try {
      const payload = await downloadFromProvider(body.downloadHandle, creds);
      const cleaned = cleanSrtContent(payload.rawSrt, {
        cleanAds: body.cleanAds !== false,
        forceUtf8: body.forceUtf8 !== false,
        adsPatterns:
          Array.isArray(body.adsPatterns) && body.adsPatterns.length > 0
            ? body.adsPatterns
            : DEFAULT_ADS_PATTERNS,
      });

      res.json({
        fileName: payload.fileName,
        previewText: cleaned.cleanedText,
        totalBlocks: cleaned.totalBlocks,
        adBlocksRemoved: cleaned.adBlocksRemoved,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to preview subtitle.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/subtitles/download', async (req, res) => {
    const body = (req.body ?? {}) as {
      downloadHandle?: string;
      cleanAds?: boolean;
      forceUtf8?: boolean;
      adsPatterns?: string[];
      showName?: string;
      season?: number | null;
      episode?: number | null;
    };

    if (!body.downloadHandle) {
      res.status(400).json({ error: 'Missing subtitle download handle.' });
      return;
    }

    const sessionCreds = readSessionCredentials(req);
    const { creds } = resolveEffectiveCredentials(sessionCreds);

    try {
      const payload = await downloadFromProvider(body.downloadHandle, creds);
      const cleaned = cleanSrtContent(payload.rawSrt, {
        cleanAds: body.cleanAds !== false,
        forceUtf8: body.forceUtf8 !== false,
        adsPatterns:
          Array.isArray(body.adsPatterns) && body.adsPatterns.length > 0
            ? body.adsPatterns
            : DEFAULT_ADS_PATTERNS,
      });

      const showSlug = slugifySegment(body.showName || 'show');
      const seasonSlug = body.season ? `s${String(body.season).padStart(2, '0')}` : 'specials';
      const safeName = payload.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_');
      const objectKey = `subs/${showSlug}/${seasonSlug}/${safeName}`;
      const sizeBytes = Buffer.byteLength(cleaned.cleanedText, 'utf8');
      const sha256 = sha256Hex(cleaned.cleanedText);

      res.json({
        fileName: payload.fileName,
        objectKey,
        cleanedSrt: cleaned.cleanedText,
        totalBlocks: cleaned.totalBlocks,
        adBlocksRemoved: cleaned.adBlocksRemoved,
        utf8Normalized: cleaned.utf8Normalized,
        sizeBytes,
        sha256,
        remainingDownloads: payload.remainingDownloads,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to download subtitle.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/merge', (req, res) => {
    const body = (req.body ?? {}) as {
      items?: MergeInputItem[];
      options?: MergeSeasonOptions;
    };

    if (!Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({ error: 'Provide at least one SRT item to merge.' });
      return;
    }

    const { outputs, skipped } = mergeSeasonSubtitles(body.items, body.options);
    const enrichedOutputs = outputs.map((out) => ({
      ...out,
      objectKey: `merged/${out.fileName}`,
      sizeBytes: Buffer.byteLength(out.markdown, 'utf8'),
      sha256: sha256Hex(out.markdown),
    }));

    res.json({
      outputs: enrichedOutputs,
      skipped,
    });
  });

  app.post('/api/merge/summarize', async (req, res) => {
    const body = (req.body ?? {}) as {
      showName?: string;
      season?: number;
      episodeNumbers?: number[];
      sourceType?: string;
      markdown?: string;
    };

    if (!body.markdown || !body.showName || typeof body.season !== 'number') {
      res.status(400).json({ error: 'Missing showName, season, or markdown payload.' });
      return;
    }

    try {
      const { summaryMarkdown, sources } = await generateSummaryAndToc({
        showName: body.showName,
        season: body.season,
        episodeNumbers: Array.isArray(body.episodeNumbers) ? body.episodeNumbers : undefined,
        sourceType: body.sourceType,
        markdown: body.markdown,
      });
      const updated = injectAiSummaryIntoMarkdown(body.markdown, summaryMarkdown);
      const sizeBytes = Buffer.byteLength(updated.markdown, 'utf8');
      const sha256 = sha256Hex(updated.markdown);

      res.json({
        markdown: updated.markdown,
        wordCount: updated.wordCount,
        charCount: updated.charCount,
        estimatedTokens: updated.estimatedTokens,
        sizeBytes,
        sha256,
        groundingSources: sources,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate AI summary and TOC.';
      res.status(502).json({ error: message });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: unknown,
      req: Request,
      res: Response,
      next: (err?: unknown) => void,
    ) => {
      if (req.path.startsWith('/api')) {
        const message = err instanceof Error ? err.message : 'Unexpected server error.';
        res.status(500).json({ error: message });
        return;
      }
      next(err);
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number.parseInt(process.env.PORT || '3000', 10);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Subtitle Studio listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Subtitle Studio server:', err);
  process.exit(1);
});
