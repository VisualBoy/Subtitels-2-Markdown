import test from 'node:test';
import assert from 'node:assert/strict';
import type { GenerateContentResponse } from '@google/genai';
import {
  buildMetadataBriefPrompt,
  extractEpisodeNumbersFromMarkdown,
  extractGroundingSources,
  formatGeminiApiError,
} from './geminiEnricher';

test('buildMetadataBriefPrompt builds lightweight structured metadata with zero transcript text', () => {
  const prompt = buildMetadataBriefPrompt({
    showName: 'Investigation Alien',
    season: 1,
    episodeNumbers: [7, 1, 4, 6, 1],
    sourceType: 'OpenSubtitles',
  });

  assert.ok(prompt.includes('Show / Series: Investigation Alien'));
  assert.ok(prompt.includes('Season: 01'));
  assert.ok(prompt.includes('Episodes in archive (4): E01, E04, E06, E07'));
  assert.ok(prompt.includes('Archive origin: OpenSubtitles'));
  assert.ok(prompt.length < 400);
});

test('extractEpisodeNumbersFromMarkdown parses headings without reading dialogue text', () => {
  const md = [
    '# Investigation Alien - Season 01',
    '## Episode 04',
    '**[00:00:00]** Dialogue line should never be used.',
    '## Episode 01',
    '**[00:00:00]** Another dialogue line.',
  ].join('\n');

  assert.deepEqual(extractEpisodeNumbersFromMarkdown(md), [1, 4]);
});

test('extractGroundingSources extracts and deduplicates web grounding chunks', () => {
  const mockResponse = {
    candidates: [
      {
        groundingMetadata: {
          groundingChunks: [
            { web: { uri: 'https://example.com/guide', title: 'Episode Guide' } },
            { web: { uri: 'https://example.com/guide', title: 'Duplicate' } },
            { web: { uri: 'https://en.wikipedia.org/wiki/Show', title: 'Wikipedia' } },
          ],
        },
      },
    ],
  } as unknown as GenerateContentResponse;

  const sources = extractGroundingSources(mockResponse);
  assert.deepEqual(sources, [
    { title: 'Episode Guide', uri: 'https://example.com/guide' },
    { title: 'Wikipedia', uri: 'https://en.wikipedia.org/wiki/Show' },
  ]);
});

test('formatGeminiApiError extracts clean message from JSON SDK errors', () => {
  const raw429 = JSON.stringify({
    error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' },
  });
  assert.ok(formatGeminiApiError(new Error(raw429)).includes('429 RESOURCE_EXHAUSTED'));
});
