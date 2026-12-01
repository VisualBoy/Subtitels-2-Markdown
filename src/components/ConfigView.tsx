import { useEffect, useState } from 'react';
import { Check, KeyRound, Loader2, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { DEFAULT_CONFIG } from '../lib/storage';
import type {
  AudioSyncMode,
  ChunkSplitMode,
  HearingImpairedMode,
  ProviderCredentialStatus,
  SeasonHeadingFormat,
  SubtitleStudioConfig,
} from '../types/subtitle';

interface ConfigViewProps {
  config: SubtitleStudioConfig;
  credentialStatus: ProviderCredentialStatus | null;
  onSaveConfig: (next: SubtitleStudioConfig) => void;
  onCredentialUpdated: (status: ProviderCredentialStatus) => void;
}

export function ConfigView({
  config,
  credentialStatus,
  onSaveConfig,
  onCredentialUpdated,
}: ConfigViewProps) {
  const [draft, setDraft] = useState<SubtitleStudioConfig>(config);
  const [adsText, setAdsText] = useState(config.adsPatterns.join('\n'));
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [apiKey, setApiKey] = useState('');
  const [username, setUsername] = useState(credentialStatus?.username ?? '');
  const [password, setPassword] = useState('');
  const [userAgent, setUserAgent] = useState(credentialStatus?.userAgent ?? 'SubtitleStudio v1.0');
  const [credBusy, setCredBusy] = useState(false);
  const [credNotice, setCredNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setDraft(config);
    setAdsText(config.adsPatterns.join('\n'));
  }, [config]);

  useEffect(() => {
    if (credentialStatus) {
      setUsername(credentialStatus.username ?? '');
      setUserAgent(credentialStatus.userAgent || 'SubtitleStudio v1.0');
    }
  }, [credentialStatus]);

  const handleSavePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPatterns = adsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    onSaveConfig({
      ...draft,
      adsPatterns: parsedPatterns.length > 0 ? parsedPatterns : DEFAULT_CONFIG.adsPatterns,
    });
    setSavedNotice('Settings saved to Local Storage.');
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredBusy(true);
    setCredNotice(null);
    try {
      const res = await fetch('/api/config/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: apiKey.trim() || undefined,
          username: username.trim(),
          password: password || undefined,
          userAgent: userAgent.trim() || 'SubtitleStudio v1.0',
        }),
      });
      const data = (await res.json()) as ProviderCredentialStatus;
      onCredentialUpdated(data);
      setApiKey('');
      setPassword('');
      setCredNotice({
        ok: true,
        text: 'Credentials sealed into encrypted HttpOnly session cookie (never exposed to browser storage).',
      });
    } catch {
      setCredNotice({ ok: false, text: 'Failed to store credentials on server.' });
    } finally {
      setCredBusy(false);
    }
  };

  const handleTestCredentials = async () => {
    setCredBusy(true);
    setCredNotice(null);
    try {
      const res = await fetch('/api/config/test', { method: 'POST' });
      const data = (await res.json()) as {
        ok: boolean;
        message: string;
        status: ProviderCredentialStatus;
      };
      if (data.status) {
        onCredentialUpdated(data.status);
      }
      setCredNotice({ ok: data.ok, text: data.message });
    } catch {
      setCredNotice({ ok: false, text: 'Connection test failed.' });
    } finally {
      setCredBusy(false);
    }
  };

  const handleClearCredentials = async () => {
    setCredBusy(true);
    setCredNotice(null);
    try {
      const res = await fetch('/api/config/credentials', { method: 'DELETE' });
      const data = (await res.json()) as ProviderCredentialStatus;
      onCredentialUpdated(data);
      setApiKey('');
      setPassword('');
      setUsername('');
      setCredNotice({
        ok: true,
        text: 'Session credentials cleared. Using server environment or Demo Catalog.',
      });
    } catch {
      setCredNotice({ ok: false, text: 'Failed to clear credentials.' });
    } finally {
      setCredBusy(false);
    }
  };

  return (
    <section aria-label="Configuration and API Keys" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Startup, Search, Cleaning & Merge Preferences */}
      <form
        onSubmit={handleSavePreferences}
        className="space-y-6 rounded-lg border border-slate-800 bg-[#0e141d] p-6 lg:col-span-7"
      >
        <div className="border-b border-slate-800 pb-3">
          <h2 className="text-base font-semibold text-slate-100">Startup &amp; Search Settings</h2>
          <p className="mt-1 text-xs text-slate-400">
            Persisted in browser Local Storage for immediate search, cleaning, and Markdown season merge defaults.
          </p>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-language" className="mb-1.5 block text-xs font-medium text-slate-300">
                Default Language
              </label>
              <select
                id="cfg-language"
                value={draft.defaultLanguage}
                onChange={(e) => setDraft({ ...draft, defaultLanguage: e.target.value })}
                className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="en">English (en)</option>
                <option value="it">Italian (it)</option>
                <option value="es">Spanish (es)</option>
                <option value="fr">French (fr)</option>
                <option value="de">German (de)</option>
                <option value="pt">Portuguese (pt)</option>
                <option value="all">All Languages</option>
              </select>
            </div>

            <div>
              <label htmlFor="cfg-hi" className="mb-1.5 block text-xs font-medium text-slate-300">
                Hearing Impaired
              </label>
              <select
                id="cfg-hi"
                value={draft.hearingImpaired}
                onChange={(e) =>
                  setDraft({ ...draft, hearingImpaired: e.target.value as HearingImpairedMode })
                }
                className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="include">Include</option>
                <option value="exclude">Exclude</option>
                <option value="only">Only HI</option>
              </select>
            </div>

            <div>
              <label htmlFor="cfg-sync" className="mb-1.5 block text-xs font-medium text-slate-300">
                Audio Sync Mode
              </label>
              <select
                id="cfg-sync"
                value={draft.audioSync}
                onChange={(e) => setDraft({ ...draft, audioSync: e.target.value as AudioSyncMode })}
                className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="never">Never</option>
                <option value="auto">Auto</option>
                <option value="ask">Ask</option>
              </select>
            </div>

            <div>
              <label htmlFor="cfg-interval" className="mb-1.5 block text-xs font-medium text-slate-300">
                Markdown Timestamp Interval
              </label>
              <select
                id="cfg-interval"
                value={draft.mergeIntervalSeconds}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    mergeIntervalSeconds: Number.parseInt(e.target.value, 10) || 60,
                  })
                }
                className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 font-mono text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value={30}>30 seconds</option>
                <option value={60}>60 seconds (Default)</option>
                <option value={120}>120 seconds</option>
                <option value={300}>300 seconds</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-heading" className="mb-1.5 block text-xs font-medium text-slate-300">
                Season Heading Style
              </label>
              <select
                id="cfg-heading"
                value={draft.seasonHeadingFormat}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    seasonHeadingFormat: e.target.value as SeasonHeadingFormat,
                  })
                }
                className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="season_en"># Show Name - Season 01</option>
                <option value="stagione_it"># Show Name - Stagione 01</option>
              </select>
            </div>

            <div>
              <label htmlFor="cfg-chunk-split" className="mb-1.5 block text-xs font-medium text-slate-300">
                NotebookLM Chunk Split Mode
              </label>
              <select
                id="cfg-chunk-split"
                value={draft.chunkSplitMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    chunkSplitMode: e.target.value as ChunkSplitMode,
                  })
                }
                className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="none">Single file per season</option>
                <option value="ep_4">Split every 4 episodes</option>
                <option value="ep_6">Split every 6 episodes</option>
                <option value="ep_8">Split every 8 episodes</option>
                <option value="auto_50k">Auto-split (&gt; 50,000 words)</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-800/70 border-y border-slate-800/70">
            <label className="flex cursor-pointer items-center justify-between py-3 text-sm text-slate-200">
              <span>Force UTF-8 normalization</span>
              <input
                type="checkbox"
                checked={draft.forceUtf8}
                onChange={(e) => setDraft({ ...draft, forceUtf8: e.target.checked })}
                className="h-4 w-4 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between py-3 text-sm text-slate-200">
              <span>Auto-select best match on search</span>
              <input
                type="checkbox"
                checked={draft.autoSelectBestMatch}
                onChange={(e) => setDraft({ ...draft, autoSelectBestMatch: e.target.checked })}
                className="h-4 w-4 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between py-3 text-sm text-slate-200">
              <span>Show AI-translated subtitles</span>
              <input
                type="checkbox"
                checked={draft.showAiTranslated}
                onChange={(e) => setDraft({ ...draft, showAiTranslated: e.target.checked })}
                className="h-4 w-4 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between py-3 text-sm text-slate-200">
              <span>Clean ads and watermarks after download</span>
              <input
                type="checkbox"
                checked={draft.cleanAdsAfterDownload}
                onChange={(e) => setDraft({ ...draft, cleanAdsAfterDownload: e.target.checked })}
                className="h-4 w-4 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between py-3 text-sm text-slate-200">
              <div>
                <span>Include YAML frontmatter metadata</span>
                <p className="text-xs text-slate-400">
                  Adds show_title, season, episodes, extraction_date, and token count for RAG indexing.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.includeYamlFrontmatter}
                onChange={(e) => setDraft({ ...draft, includeYamlFrontmatter: e.target.checked })}
                className="h-4 w-4 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between py-3 text-sm text-slate-200">
              <div>
                <span>Normalize speakers &amp; strip HI/SFX cues</span>
                <p className="text-xs text-slate-400">
                  Removes [music playing] / (sighs) cues and formats dialogue speakers as **[Speaker]**:.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.normalizeSpeakersAndHi}
                onChange={(e) => setDraft({ ...draft, normalizeSpeakersAndHi: e.target.checked })}
                className="h-4 w-4 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between py-3 text-sm text-slate-200">
              <div>
                <span>Generate AI Executive Summary &amp; TOC</span>
                <p className="text-xs text-slate-400">
                  Uses Gemini Google Search grounding on show, season, and episode metadata (no transcript tokens sent).
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.generateAiSummaryToc}
                onChange={(e) => setDraft({ ...draft, generateAiSummaryToc: e.target.checked })}
                className="h-4 w-4 rounded border-slate-600 bg-[#090d12] accent-emerald-500"
              />
            </label>
          </div>

          <div>
            <label htmlFor="cfg-ads-patterns" className="mb-1.5 block text-xs font-medium text-slate-300">
              Ads &amp; Watermark Patterns (one regex or substring per line)
            </label>
            <textarea
              id="cfg-ads-patterns"
              rows={5}
              value={adsText}
              onChange={(e) => setAdsText(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-[#090d12] p-3 font-mono text-xs leading-relaxed text-slate-200 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={() => {
              setDraft(DEFAULT_CONFIG);
              setAdsText(DEFAULT_CONFIG.adsPatterns.join('\n'));
              onSaveConfig(DEFAULT_CONFIG);
              setSavedNotice('Defaults restored.');
              setTimeout(() => setSavedNotice(null), 3000);
            }}
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>

          <div className="flex items-center gap-3">
            {savedNotice && (
              <span className="flex items-center gap-1 text-xs text-emerald-400">
                <Check className="h-3.5 w-3.5" />
                {savedNotice}
              </span>
            )}
            <button
              type="submit"
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Save Config
            </button>
          </div>
        </div>
      </form>

      {/* Right: Server-Side OpenSubtitles API Credential Vault */}
      <div className="space-y-5 rounded-lg border border-slate-800 bg-[#0e141d] p-6 lg:col-span-5">
        <div className="border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Serverless OpenSubtitles Vault
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            API keys and account logins are encrypted in an HttpOnly cookie on the server. The browser never receives raw keys, JWT tokens, or provider download links.
          </p>
        </div>

        {/* Current Vault Status */}
        <div className="rounded-md border border-slate-800 bg-[#090d12] p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Provider Engine</span>
            <span className="font-semibold text-slate-100">OpenSubtitles REST v1</span>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-slate-400">Active Source</span>
            <span
              className={`font-mono font-medium ${
                credentialStatus?.configured ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {credentialStatus?.source === 'env'
                ? 'Server Environment'
                : credentialStatus?.source === 'session'
                  ? 'Encrypted Session Vault'
                  : 'Demo Catalog Mode'}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-slate-400">API Key</span>
            <span className="font-mono text-slate-200">
              {credentialStatus?.maskedApiKey || 'Not configured'}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-slate-400">Account Login</span>
            <span className="font-mono text-slate-200">
              {credentialStatus?.username ? `${credentialStatus.username} (configured)` : 'Optional for search'}
            </span>
          </div>
          {credentialStatus?.remainingDownloads !== null &&
            credentialStatus?.remainingDownloads !== undefined && (
              <div className="mt-2 flex items-center justify-between">
                <span className="text-slate-400">Remaining Daily Quota</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  {credentialStatus.remainingDownloads}
                </span>
              </div>
            )}
        </div>

        <form onSubmit={handleSaveCredentials} className="space-y-3.5">
          <div>
            <label htmlFor="vault-api-key" className="mb-1 block text-xs font-medium text-slate-300">
              OpenSubtitles API Key
            </label>
            <input
              id="vault-api-key"
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={credentialStatus?.maskedApiKey || 'Paste OpenSubtitles Api-Key'}
              className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="vault-username" className="mb-1 block text-xs font-medium text-slate-300">
                Username (optional)
              </label>
              <input
                id="vault-username"
                type="text"
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="OpenSubtitles user"
                className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="vault-password" className="mb-1 block text-xs font-medium text-slate-300">
                Password (optional)
              </label>
              <input
                id="vault-password"
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="vault-user-agent" className="mb-1 block text-xs font-medium text-slate-300">
              User-Agent Header
            </label>
            <input
              id="vault-user-agent"
              type="text"
              value={userAgent}
              onChange={(e) => setUserAgent(e.target.value)}
              placeholder="SubtitleStudio v1.0"
              className="w-full rounded-md border border-slate-700 bg-[#090d12] px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {credNotice && (
            <div
              role="status"
              className={`rounded-md border px-3 py-2.5 text-xs ${
                credNotice.ok
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                  : 'border-red-500/40 bg-red-950/30 text-red-200'
              }`}
            >
              {credNotice.text}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="submit"
              disabled={credBusy}
              className="flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {credBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
              Save API Credentials
            </button>
            <button
              type="button"
              disabled={credBusy}
              onClick={() => void handleTestCredentials()}
              className="cursor-pointer rounded-md border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-60"
            >
              Test Connection
            </button>
            {credentialStatus?.source === 'session' && (
              <button
                type="button"
                disabled={credBusy}
                onClick={() => void handleClearCredentials()}
                className="flex cursor-pointer items-center gap-1 rounded-md border border-red-500/40 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-950/40 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}
