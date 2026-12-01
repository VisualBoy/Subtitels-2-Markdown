import { GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from '@google/genai';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface SummaryMetadataParams {
  showName: string;
  season: number;
  episodeNumbers?: number[];
  sourceType?: string;
  markdown?: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Fallback helper that extracts episode numbers strictly from `## Episode XX` headings
 * when structured `episodeNumbers` were not passed directly. Never forwards transcript text.
 */
export function extractEpisodeNumbersFromMarkdown(markdown: string): number[] {
  const matches = markdown.matchAll(/^## Episode (\d+)/gm);
  const nums = new Set<number>();
  for (const m of matches) {
    const n = Number.parseInt(m[1], 10);
    if (Number.isFinite(n) && n > 0) {
      nums.add(n);
    }
  }
  return Array.from(nums).sort((a, b) => a - b);
}

/**
 * Builds a minimal structured metadata prompt for Gemini Search Grounding.
 * Zero subtitle or transcript text is included in the payload.
 */
export function buildMetadataBriefPrompt(params: {
  showName: string;
  season: number;
  episodeNumbers: number[];
  sourceType?: string;
}): string {
  const seasonLabel = String(params.season).padStart(2, '0');
  const sortedEps = Array.from(
    new Set(params.episodeNumbers.filter((n) => Number.isFinite(n) && n > 0)),
  ).sort((a, b) => a - b);

  const epList =
    sortedEps.length > 0
      ? sortedEps.map((n) => `E${String(n).padStart(2, '0')}`).join(', ')
      : 'All available episodes';

  const lines = [
    `Show / Series: ${params.showName.trim()}`,
    `Season: ${seasonLabel}`,
    `Episodes in archive (${sortedEps.length || 'unknown'}): ${epList}`,
  ];

  if (params.sourceType) {
    lines.push(`Archive origin: ${params.sourceType}`);
  }

  lines.push(
    '',
    'Use Google Search to retrieve the official synopsis, key themes, cast/investigators/figures, and official episode guide for this exact show and season.',
  );

  return lines.join('\n');
}

export function extractGroundingSources(response: GenerateContentResponse): GroundingSource[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of chunks) {
    const web = chunk?.web;
    if (!web?.uri) continue;
    const uri = String(web.uri).trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      title: String(web.title || uri).trim(),
      uri,
    });
    if (sources.length >= 5) break;
  }

  return sources;
}

export function formatGeminiApiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Gemini API error.');
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; status?: string; message?: string };
    };
    if (parsed?.error) {
      const code = parsed.error.code;
      const status = parsed.error.status || '';
      if (code === 429 || status === 'RESOURCE_EXHAUSTED') {
        return 'Gemini API quota exceeded (429 RESOURCE_EXHAUSTED). Check billing/tier in Settings > Secrets or retry later.';
      }
      if (code === 403 || status === 'PERMISSION_DENIED') {
        return 'Gemini API permission denied (403). Check GEMINI_API_KEY in Settings > Secrets.';
      }
      if (parsed.error.message) {
        return `${status ? `${status}: ` : ''}${parsed.error.message}`;
      }
    }
  } catch {
    // Not a JSON-wrapped SDK error
  }
  return raw;
}

export async function generateSummaryAndToc(params: SummaryMetadataParams): Promise<{
  summaryMarkdown: string;
  sources: GroundingSource[];
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured in server secrets. Disable "AI Summary & TOC" or set GEMINI_API_KEY.',
    );
  }

  const episodeNumbers =
    params.episodeNumbers && params.episodeNumbers.length > 0
      ? params.episodeNumbers
      : params.markdown
        ? extractEpisodeNumbersFromMarkdown(params.markdown)
        : [];

  const metadataPrompt = buildMetadataBriefPrompt({
    showName: params.showName,
    season: params.season,
    episodeNumbers,
    sourceType: params.sourceType,
  });

  let response: GenerateContentResponse;
  try {
    response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: metadataPrompt,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction: [
          'You are a research assistant preparing structured source briefings for Google NotebookLM.',
          'You will receive ONLY structured metadata (show name, season number, and episode numbers present in the user archive).',
          'Actively use the Google Search tool to look up the official season overview, recurring figures/cast/hosts/investigators, major themes, and official episode titles and synopses for that exact show and season.',
          'Output ONLY valid Markdown containing strictly these two level-2 sections:',
          '1. "## Executive Summary" — 1 concise paragraph (80-130 words) summarizing the season premise and narrative arc, followed by 3-5 bullet points highlighting central themes, key figures/people, and major developments.',
          '2. "## Table of Contents" — An ordered episode index matching ONLY the episode numbers listed in the metadata prompt (in ascending order), formatted as:',
          '- **Episode XX — Official Episode Title** — Concise 1-sentence factual synopsis of the episode.',
          'If an episode title cannot be verified from search results, write "- **Episode XX** — Overview unavailable from web search." without inventing fake titles.',
          'Keep the total output concise (under 450 words) with no preamble or closing remarks.',
        ].join('\n'),
      },
    });
  } catch (err) {
    throw new Error(formatGeminiApiError(err));
  }

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty summary response.');
  }

  const sources = extractGroundingSources(response);
  const summaryMarkdown =
    sources.length > 0
      ? [
          rawText,
          '',
          '### Grounded Web Sources',
          ...sources.map((s) => `- [${s.title}](${s.uri})`),
        ].join('\n')
      : rawText;

  return {
    summaryMarkdown,
    sources,
  };
}
