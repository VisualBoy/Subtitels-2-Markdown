import type {
  ChunkSplitMode,
  SeasonHeadingFormat,
  SourceOriginType,
} from '../types/subtitle.ts';

export interface TimedParagraph {
  timestamp: string;
  text: string;
}

export interface ParsedSubtitleFilename {
  showName: string | null;
  season: number | null;
  episode: number | null;
}

export interface CleanSrtOptions {
  cleanAds: boolean;
  forceUtf8: boolean;
  adsPatterns: string[];
}

export interface CleanSrtResult {
  cleanedText: string;
  totalBlocks: number;
  adBlocksRemoved: number;
  utf8Normalized: boolean;
}

export interface MergeInputItem {
  fileName: string;
  content: string;
  showName?: string | null;
  season?: number | null;
  episode?: number | null;
  sourceType?: SourceOriginType;
}

export interface MergeSeasonOutput {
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
}

export const DEFAULT_ADS_PATTERNS: string[] = [
  'opensubtitles.org',
  'opensubtitles.com',
  'subscene.com',
  'addic7ed.com',
  'podnapisi.net',
  'yifysubtitles',
  'advertise your product or brand here',
  'support us and become vip member',
  'sync and corrections by',
  'ripped by',
  'captioned by',
  'encoded by',
  'subtitle downloaded from',
  'watch movies online',
  'www\\.',
  'https?://',
];

const TIMESTAMP_LINE_REGEX =
  /^(\d{2}):(\d{2}):(\d{2})[,.]\d{3}\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.]\d{3}/;

// Heuristic keywords identifying non-speech HI / SFX stage directions inside [] or ()
const SFX_STAGE_KEYWORDS_REGEX =
  /\b(music|playing|song|singing|humming|whistling|theme|score|melody|chords|beats?|instrument(?:al)?|soundtrack|ringing|clatter(?:ing)?|clack(?:ing|s)?|whir(?:ring|s)?|drip(?:ping|s)?|crackl(?:e|es|ing)|chatter(?:ing)?|continues?|muffled|chuckl(?:e|es|ing)|laugh(?:s|ing|ter)?|giggl(?:e|es|ing)|sigh(?:s|ing)?|groan(?:s|ing)?|gasp(?:s|ing)?|pant(?:s|ing)?|breath(?:ing|es)?|cough(?:s|ing)?|sneez(?:e|es|ing)|cry(?:ing)?|sob(?:s|bing)?|scream(?:s|ing)?|yell(?:s|ing)?|shout(?:s|ing)?|whisper(?:s|ing)?|murmur(?:s|ing)?|indistinct|inaudible|unintelligible|applause|cheer(?:s|ing)?|clap(?:s|ping)?|footsteps|door|slam(?:s|ming)?|creak(?:s|ing)?|knock(?:s|ing)?|engine|roar(?:s|ing)?|revv(?:ing)?|tires|screech(?:es|ing)?|siren|alarm|beep(?:s|ing)?|buzz(?:es|ing)?|rattl(?:e|es|ing)|hiss(?:es|ing)?|thump(?:s|ing)?|pound(?:s|ing)?|splash(?:es|ing)?|crunch(?:es|ing)?|tapping|scratch(?:es|ing)?|dragging|static|thunder|rain|wind|explod(?:e|es|ing)|explosion|gunshot|gunfire|click(?:s|ing)?|call connects|line ringing|hangs up|disconnects|phone|dial tone|grunt(?:s|ing)?|snort(?:s|ing)?|clears throat|sniff(?:s|ing)?|scoff(?:s|ing)?|dramatic|ominous|eerie|tense|suspenseful|somber|upbeat|overlapping|foreign|spanish|italian|french|german|silence|no audio|fade|sfx|chatter|crowd|echoes|rumbling|whoosh|thud|crash|rustling|bird|dog|barking|cat|meowing|vehicle|helicopter|jet|radar|pinging|water|bones|opens?|closing|closes?|starts?|stops?|metallic|mechanical|electronic|ambient|background|distant|faint)\b/i;

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function formatSlotTimestamp(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function stripBomAndNormalize(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function compileAdMatchers(patterns: string[]): RegExp[] {
  const compiled: RegExp[] = [];
  for (const raw of patterns) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      compiled.push(new RegExp(trimmed, 'i'));
    } catch {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      compiled.push(new RegExp(escaped, 'i'));
    }
  }
  return compiled;
}

export function countWords(text: string): number {
  return text
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean).length;
}

export function estimateTokenCount(text: string, wordCount?: number): number {
  const words = wordCount ?? countWords(text);
  return Math.max(Math.ceil(text.length / 4), Math.round(words * 1.33));
}

function formatSpeakerLabel(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((part) => {
      if (/^\d+$/.test(part)) return part;
      // Preserve abbreviations like "DJ" or "TV" if short, else Title Case
      if (part.length <= 2 && /^[A-Z]+$/.test(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Strips non-speech HI / acoustic SFX cues (e.g. [unsettling music playing], (sighs))
 * and normalizes speaker labels ([Knapp], [pilot], KNAPP:, - Narrator:) into **[Speaker]**:
 * for cleaner NotebookLM RAG citations.
 */
export function normalizeSpeakersAndStripHi(text: string): string {
  let out = text;

  // 1. Handle bracketed/parenthesized expressions (preserving already-normalized **[Speaker]**: tokens)
  out = out.replace(
    /(\*\*\[[^\]\n]{1,40}\]\*\*:)|\[([^\]]{1,80})\]|\(([^)]{1,80})\)/g,
    (full, alreadyNormalized, brContent, parContent) => {
      if (alreadyNormalized) {
        return alreadyNormalized;
      }
      const inner = String(brContent ?? parContent ?? '').trim();
      if (!inner) return '';

      // Strip timestamps if accidental, URLs, or known SFX/stage descriptors
      if (SFX_STAGE_KEYWORDS_REGEX.test(inner)) {
        return ' ';
      }

      // Parenthesized descriptors that aren't clearly a speaker name are typically stage cues
      if (parContent !== undefined) {
        if (inner.split(/\s+/).length > 3 || /^[a-z]/.test(inner)) {
          return ' ';
        }
      }

      // Bracketed speaker label like [Knapp], [pilot], [man], [George Knapp], [narrator 1]
      if (
        brContent !== undefined &&
        !/^https?:\/\//i.test(inner) &&
        !/^\d+([:.,]\d+)*$/.test(inner) &&
        inner.split(/\s+/).length <= 4 &&
        inner.length <= 32
      ) {
        const label = formatSpeakerLabel(inner.replace(/:$/, ''));
        if (label) {
          return ` **[${label}]**: `;
        }
      }

      return full;
    },
  );

  // 2. Normalize all-caps colon prefixes at start or after whitespace/dash: "KNAPP: ...", "- DR. SMITH: ..."
  out = out.replace(
    /(^|[\s])(?:-|>>)?\s*([A-Z][A-Z0-9.'-]{1,20}(?:\s+[A-Z0-9.'-]{1,15}){0,2}):\s+/g,
    (full, lead, speaker) => {
      const s = String(speaker).trim();
      // Skip common non-speaker uppercase tokens
      if (/^(HTTP|HTTPS|AM|PM|USA|UK|UFO|UAP|CIA|FBI|NASA|NOTE|WARNING)$/i.test(s)) {
        return full;
      }
      const label = formatSpeakerLabel(s);
      return `${lead}**[${label}]**: `;
    },
  );

  // 3. Normalize explicit hyphen/chevron prefixed Title-Case speakers: "- Narrator: ..." or ">> Host: ..."
  out = out.replace(
    /(^|\s)(?:-|>>)\s*([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,2}):\s+/g,
    (_full, lead, speaker) => {
      const label = formatSpeakerLabel(String(speaker));
      return `${lead}**[${label}]**: `;
    },
  );

  // 4. Clean up orphaned dashes left behind after removing SFX blocks before a speaker or standalone
  out = out
    .replace(/\s*-\s+(?=\*\*\[)/g, ' ')
    .replace(/^(?:\s*-\s+)+(?=\*\*\[)/g, '')
    .replace(/^(?:\s*-\s+)+/g, '')
    .replace(/(?:^|\s)-(?=\s*$)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (out === '-' || out === '—') {
    return '';
  }

  return out;
}

/**
 * Cleans an SRT subtitle file: normalizes line endings & BOM, optionally strips
 * watermark/ad blocks matching configured patterns, and re-indexes cue numbers.
 */
export function cleanSrtContent(rawText: string, options: CleanSrtOptions): CleanSrtResult {
  const normalized = stripBomAndNormalize(rawText);
  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const matchers = options.cleanAds ? compileAdMatchers(options.adsPatterns) : [];
  const keptBlocks: string[] = [];
  let totalBlocks = 0;
  let adBlocksRemoved = 0;

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    const tsIdx = lines.findIndex((l) => TIMESTAMP_LINE_REGEX.test(l.trim()));
    if (tsIdx === -1) {
      continue;
    }

    totalBlocks += 1;
    const timingLine = lines[tsIdx].trim();
    const payloadLines = lines.slice(tsIdx + 1).filter((l) => l.trim().length > 0);
    const joinedPayload = payloadLines.join(' ');

    if (options.cleanAds && matchers.some((rx) => rx.test(joinedPayload))) {
      adBlocksRemoved += 1;
      continue;
    }

    if (payloadLines.length === 0) {
      continue;
    }

    const nextIndex = keptBlocks.length + 1;
    keptBlocks.push(`${nextIndex}\n${timingLine}\n${payloadLines.join('\n')}`);
  }

  return {
    cleanedText: keptBlocks.join('\n\n') + (keptBlocks.length > 0 ? '\n' : ''),
    totalBlocks,
    adBlocksRemoved,
    utf8Normalized: options.forceUtf8,
  };
}

export interface ParseSrtOptions {
  normalizeSpeakers?: boolean;
}

/**
 * Parses an SRT string and groups dialogue cues into timed intervals (default 60s),
 * stripping HTML formatting tags, isolated musical note symbols, and consecutive duplicates.
 * Optionally normalizes speaker labels and strips non-speech HI/SFX cues.
 */
export function parseSrtWithTimestamps(
  srtText: string,
  intervalSeconds = 60,
  parseOptions: ParseSrtOptions = {},
): TimedParagraph[] {
  const safeInterval = Math.max(10, intervalSeconds);
  const lines = stripBomAndNormalize(srtText).split('\n');
  const paragraphs: TimedParagraph[] = [];

  let currentSlot = -1;
  let currentTexts: string[] = [];
  let slotStartTime = '00:00:00';

  const flushSlot = () => {
    if (currentTexts.length === 0) return;
    let cleanedParagraph = currentTexts.join(' ').replace(/\s+/g, ' ').trim();
    if (parseOptions.normalizeSpeakers && cleanedParagraph) {
      cleanedParagraph = normalizeSpeakersAndStripHi(cleanedParagraph);
    }
    if (cleanedParagraph) {
      paragraphs.push({ timestamp: slotStartTime, text: cleanedParagraph });
    }
    currentTexts = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    const match = TIMESTAMP_LINE_REGEX.exec(line);
    if (match) {
      const h = Number.parseInt(match[1], 10);
      const m = Number.parseInt(match[2], 10);
      const s = Number.parseInt(match[3], 10);
      const totalSeconds = h * 3600 + m * 60 + s;
      const slot = Math.floor(totalSeconds / safeInterval);
      const alignedStartSeconds = slot * safeInterval;
      const timeLabel =
        safeInterval === 60
          ? `${match[1]}:${match[2]}:00`
          : formatSlotTimestamp(alignedStartSeconds);

      if (slot !== currentSlot) {
        flushSlot();
        currentSlot = slot;
        slotStartTime = timeLabel;
      }

      i += 1;
      const textLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '') {
        textLines.push(lines[i].trim());
        i += 1;
      }

      let blockText = textLines.join(' ');
      // Strip HTML tags and ASS override braces
      blockText = blockText.replace(/<[^>]+>/g, '');
      blockText = blockText.replace(/\{\\[^}]+\}/g, '');
      // Strip leading/trailing musical symbols and mojibake musical glyph
      blockText = blockText.replace(/^[♪♫â™ª\s]+|[♪♫â™ª\s]+$/g, '');
      blockText = blockText.replace(/\s+/g, ' ').trim();

      if (parseOptions.normalizeSpeakers && blockText) {
        blockText = normalizeSpeakersAndStripHi(blockText);
      }

      if (blockText) {
        if (currentTexts.length === 0 || currentTexts[currentTexts.length - 1] !== blockText) {
          currentTexts.push(blockText);
        }
      }
    } else {
      i += 1;
    }
  }

  flushSlot();
  return paragraphs;
}

function toTitleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Extracts Show Name, Season number, and Episode number from standard subtitle filenames
 * or OpenSubtitles release titles (e.g. S09E01, s9 e4, 07x07, (S09E01 - Title)).
 */
export function parseSubtitleFilename(filename: string): ParsedSubtitleFilename {
  const baseName = filename
    .replace(/^.*[\\/]/, '')
    .replace(/\.(srt|sub|ass|vtt)$/i, '');

  const patterns: RegExp[] = [
    // Matches "Show.Name.S01E02", "Show - (S09E01 - Title)", "The universe s9 e4 Alien Worlds"
    /^(.*?)(?:[\s.\-_(\[]+)s(\d{1,2})\s*[.\-_x]?\s*e(\d{1,3})(?=$|[\s.\-_)\]])/i,
    // Matches "Ancient Aliens - 07x07 - Alien Messages" or "Show.1x02"
    /^(.*?)(?:[\s.\-_(\[]+)(\d{1,2})x(\d{1,3})(?=$|[\s.\-_)\]])/i,
    // Fallback tight match like "ShowS01E02"
    /^(.*?)s(\d{1,2})e(\d{1,3})/i,
  ];

  for (const rx of patterns) {
    const match = rx.exec(baseName);
    if (match) {
      const rawShowName = match[1];
      const season = Number.parseInt(match[2], 10);
      const episode = Number.parseInt(match[3], 10);
      const cleanedShow = rawShowName
        .replace(/\(\d{4}\)/g, ' ')
        .replace(/[.\-_()[\]]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (Number.isFinite(season) && Number.isFinite(episode)) {
        return {
          showName: cleanedShow ? toTitleCase(cleanedShow) : null,
          season,
          episode,
        };
      }
    }
  }

  return { showName: null, season: null, episode: null };
}

export interface MergeSeasonOptions {
  intervalSeconds?: number;
  cleanAds?: boolean;
  adsPatterns?: string[];
  headingFormat?: SeasonHeadingFormat;
  includeYamlFrontmatter?: boolean;
  normalizeSpeakersAndHi?: boolean;
  chunkSplitMode?: ChunkSplitMode;
  extractionDate?: string;
}

interface RenderedEpisode {
  episode: number;
  lines: string[];
  paragraphCount: number;
  wordCount: number;
  sourceType: SourceOriginType;
}

function buildYamlFrontmatter(params: {
  showName: string;
  season: number;
  episodeNumbers: number[];
  episodeRangeLabel: string;
  sourceType: SourceOriginType;
  extractionDate: string;
  wordCount: number;
  estimatedTokens: number;
}): string {
  const escapedTitle = params.showName.replace(/"/g, '\\"');
  return [
    '---',
    `show_title: "${escapedTitle}"`,
    `season: ${params.season}`,
    `episodes: [${params.episodeNumbers.join(', ')}]`,
    `episode_range: "${params.episodeRangeLabel}"`,
    `source: "${params.sourceType}"`,
    `extraction_date: "${params.extractionDate}"`,
    `total_words: ${params.wordCount}`,
    `estimated_tokens: ${params.estimatedTokens}`,
    '---',
    '',
  ].join('\n');
}

function splitRenderedEpisodes(
  episodes: RenderedEpisode[],
  mode: ChunkSplitMode,
): RenderedEpisode[][] {
  if (episodes.length === 0) return [];
  if (mode === 'none') return [episodes];

  if (mode === 'ep_4' || mode === 'ep_6' || mode === 'ep_8') {
    const size = mode === 'ep_4' ? 4 : mode === 'ep_6' ? 6 : 8;
    const chunks: RenderedEpisode[][] = [];
    for (let i = 0; i < episodes.length; i += size) {
      chunks.push(episodes.slice(i, i + size));
    }
    return chunks;
  }

  // auto_50k: target max ~50,000 words per chunk for optimal NotebookLM RAG retrieval
  const MAX_WORDS_PER_CHUNK = 50000;
  const chunks: RenderedEpisode[][] = [];
  let current: RenderedEpisode[] = [];
  let currentWords = 0;

  for (const ep of episodes) {
    if (current.length > 0 && currentWords + ep.wordCount > MAX_WORDS_PER_CHUNK) {
      chunks.push(current);
      current = [ep];
      currentWords = ep.wordCount;
    } else {
      current.push(ep);
      currentWords += ep.wordCount;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

export function injectAiSummaryIntoMarkdown(
  markdown: string,
  summaryMarkdown: string,
): {
  markdown: string;
  wordCount: number;
  charCount: number;
  estimatedTokens: number;
} {
  const trimmedSummary = summaryMarkdown.trim();
  if (!trimmedSummary) {
    const wordCount = countWords(markdown);
    return {
      markdown,
      wordCount,
      charCount: markdown.length,
      estimatedTokens: estimateTokenCount(markdown, wordCount),
    };
  }

  // Insert right after the top-level # Show - Season XX heading (and optional YAML frontmatter)
  const headingMatch = /^(---\n[\s\S]*?\n---\n+)?(# [^\n]+\n)/m.exec(markdown);
  let nextMarkdown: string;

  if (headingMatch) {
    const insertAt = headingMatch.index + headingMatch[0].length;
    const before = markdown.slice(0, insertAt).trimEnd();
    const after = markdown.slice(insertAt).replace(/^\n+/, '');
    nextMarkdown = `${before}\n\n${trimmedSummary}\n\n${after}`.trimEnd() + '\n';
  } else {
    nextMarkdown = `${trimmedSummary}\n\n${markdown}`.trimEnd() + '\n';
  }

  const wordCount = countWords(nextMarkdown);
  const charCount = nextMarkdown.length;
  const estimatedTokens = estimateTokenCount(nextMarkdown, wordCount);

  // Sync YAML frontmatter totals if present
  if (nextMarkdown.startsWith('---\n')) {
    nextMarkdown = nextMarkdown
      .replace(/^total_words:\s*\d+$/m, `total_words: ${wordCount}`)
      .replace(/^estimated_tokens:\s*\d+$/m, `estimated_tokens: ${estimatedTokens}`);
  }

  return {
    markdown: nextMarkdown,
    wordCount,
    charCount,
    estimatedTokens,
  };
}

/**
 * Cleans, groups by Show & Season, sorts by Episode, and merges SRTs into
 * timestamped Markdown files suitable for reading or NotebookLM ingestion.
 */
export function mergeSeasonSubtitles(
  items: MergeInputItem[],
  options: MergeSeasonOptions = {},
): { outputs: MergeSeasonOutput[]; skipped: string[] } {
  const intervalSeconds = options.intervalSeconds ?? 60;
  const cleanAds = options.cleanAds ?? true;
  const adsPatterns = options.adsPatterns ?? DEFAULT_ADS_PATTERNS;
  const headingFormat = options.headingFormat ?? 'season_en';
  const includeYamlFrontmatter = options.includeYamlFrontmatter ?? false;
  const normalizeSpeakers = options.normalizeSpeakersAndHi ?? false;
  const chunkSplitMode = options.chunkSplitMode ?? 'none';
  const extractionDate = options.extractionDate ?? new Date().toISOString();

  const grouped = new Map<
    string,
    Map<
      number,
      Array<{ episode: number; fileName: string; content: string; sourceType: SourceOriginType }>
    >
  >();
  const skipped: string[] = [];

  for (const item of items) {
    const parsed = parseSubtitleFilename(item.fileName);
    const showName = item.showName?.trim() || parsed.showName;
    const season = item.season ?? parsed.season;
    const episode = item.episode ?? parsed.episode;

    if (!showName || season === null || episode === null) {
      skipped.push(item.fileName);
      continue;
    }

    let seasonsMap = grouped.get(showName);
    if (!seasonsMap) {
      seasonsMap = new Map();
      grouped.set(showName, seasonsMap);
    }

    let episodesList = seasonsMap.get(season);
    if (!episodesList) {
      episodesList = [];
      seasonsMap.set(season, episodesList);
    }

    episodesList.push({
      episode,
      fileName: item.fileName,
      content: item.content,
      sourceType: item.sourceType ?? 'OpenSubtitles',
    });
  }

  const outputs: MergeSeasonOutput[] = [];

  for (const [showName, seasonsMap] of grouped.entries()) {
    const safeShowName = showName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const sortedSeasons = Array.from(seasonsMap.keys()).sort((a, b) => a - b);

    for (const season of sortedSeasons) {
      const episodes = (seasonsMap.get(season) ?? [])
        .slice()
        .sort((a, b) => a.episode - b.episode);
      const seasonLabel = headingFormat === 'stagione_it' ? 'Stagione' : 'Season';

      const renderedEpisodes: RenderedEpisode[] = [];

      for (const ep of episodes) {
        const epLines: string[] = [`## Episode ${pad2(ep.episode)}`, ''];

        const cleaned = cleanSrtContent(ep.content, {
          cleanAds,
          forceUtf8: true,
          adsPatterns,
        });

        const paragraphs = parseSrtWithTimestamps(cleaned.cleanedText, intervalSeconds, {
          normalizeSpeakers,
        });

        for (const p of paragraphs) {
          epLines.push(`**[${p.timestamp}]** ${p.text}`);
          epLines.push('');
        }

        const epWordCount = countWords(epLines.join('\n'));
        renderedEpisodes.push({
          episode: ep.episode,
          lines: epLines,
          paragraphCount: paragraphs.length,
          wordCount: epWordCount,
          sourceType: ep.sourceType,
        });
      }

      const chunks = splitRenderedEpisodes(renderedEpisodes, chunkSplitMode);
      const isMultiChunk = chunks.length > 1;

      for (const chunk of chunks) {
        const episodeNumbers = chunk.map((e) => e.episode);
        const firstEp = episodeNumbers[0];
        const lastEp = episodeNumbers[episodeNumbers.length - 1];
        const episodeRangeLabel =
          firstEp === lastEp ? `E${pad2(firstEp)}` : `E${pad2(firstEp)}-E${pad2(lastEp)}`;

        const distinctSources = new Set(chunk.map((e) => e.sourceType));
        const chunkSourceType: SourceOriginType =
          distinctSources.size === 1
            ? Array.from(distinctSources)[0]
            : 'Mixed';

        const headingSuffix = isMultiChunk
          ? ` (Episodes ${pad2(firstEp)}-${pad2(lastEp)})`
          : '';

        const bodyLines: string[] = [
          `# ${showName} - ${seasonLabel} ${pad2(season)}${headingSuffix}`,
          '',
        ];

        let totalParagraphs = 0;
        for (const ep of chunk) {
          bodyLines.push(...ep.lines);
          totalParagraphs += ep.paragraphCount;
        }

        const bodyMarkdown = bodyLines.join('\n').trimEnd() + '\n';
        let finalMarkdown = bodyMarkdown;

        if (includeYamlFrontmatter) {
          const initialWords = countWords(bodyMarkdown);
          const initialTokens = estimateTokenCount(bodyMarkdown, initialWords);
          const fm = buildYamlFrontmatter({
            showName,
            season,
            episodeNumbers,
            episodeRangeLabel,
            sourceType: chunkSourceType,
            extractionDate,
            wordCount: initialWords,
            estimatedTokens: initialTokens,
          });
          finalMarkdown = `${fm}${bodyMarkdown}`;
          const totalWords = countWords(finalMarkdown);
          const totalTokens = estimateTokenCount(finalMarkdown, totalWords);
          finalMarkdown = finalMarkdown
            .replace(/^total_words:\s*\d+$/m, `total_words: ${totalWords}`)
            .replace(/^estimated_tokens:\s*\d+$/m, `estimated_tokens: ${totalTokens}`);
        }

        const wordCount = countWords(finalMarkdown);
        const charCount = finalMarkdown.length;
        const estimatedTokens = estimateTokenCount(finalMarkdown, wordCount);

        const fileName = isMultiChunk
          ? `${safeShowName}-Season_${pad2(season)}_Ep${pad2(firstEp)}-${pad2(lastEp)}.md`
          : `${safeShowName}-Season_${pad2(season)}.md`;

        outputs.push({
          fileName,
          showName,
          season,
          episodeCount: chunk.length,
          episodeNumbers,
          episodeRangeLabel,
          paragraphCount: totalParagraphs,
          wordCount,
          charCount,
          estimatedTokens,
          hasYamlFrontmatter: includeYamlFrontmatter,
          sourceType: chunkSourceType,
          markdown: finalMarkdown,
        });
      }
    }
  }

  return { outputs, skipped };
}
