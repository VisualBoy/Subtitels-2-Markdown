import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanSrtContent,
  DEFAULT_ADS_PATTERNS,
  injectAiSummaryIntoMarkdown,
  mergeSeasonSubtitles,
  normalizeSpeakersAndStripHi,
  parseSrtWithTimestamps,
  parseSubtitleFilename,
} from './srtCleaner';

test('parseSubtitleFilename extracts show, season, and episode across conventions', () => {
  const r1 = parseSubtitleFilename(
    'UFOs.Investigating.The.Unknown.S01E01.1080p.HULU.WEB-DL.en.srt',
  );
  assert.equal(r1.showName, 'Ufos Investigating The Unknown');
  assert.equal(r1.season, 1);
  assert.equal(r1.episode, 1);

  const r2 = parseSubtitleFilename('Ancient.Aliens.19x03.The.Subterranean.Vaults.srt');
  assert.equal(r2.showName, 'Ancient Aliens');
  assert.equal(r2.season, 19);
  assert.equal(r2.episode, 3);

  const r3 = parseSubtitleFilename('Ancient Aliens - 07x07 - Alien Messages.SPASM');
  assert.equal(r3.showName, 'Ancient Aliens');
  assert.equal(r3.season, 7);
  assert.equal(r3.episode, 7);

  const r4 = parseSubtitleFilename('The universe s9 e4 Alien Worlds');
  assert.equal(r4.showName, 'The Universe');
  assert.equal(r4.season, 9);
  assert.equal(r4.episode, 4);

  const r5 = parseSubtitleFilename(
    'HISTORY CHANNEL - Ancient Aliens (2014) - (S09E01 - Forbidden Caves)',
  );
  assert.equal(r5.showName, 'History Channel Ancient Aliens');
  assert.equal(r5.season, 9);
  assert.equal(r5.episode, 1);

  const r6 = parseSubtitleFilename('random_movie_without_episode.srt');
  assert.equal(r6.showName, null);
  assert.equal(r6.season, null);
  assert.equal(r6.episode, null);
});

test('cleanSrtContent removes watermark/ad blocks and re-indexes cues', () => {
  const dirtySrt = `\uFEFF1
00:00:00,500 --> 00:00:03,000
Advertise your product or brand here
OpenSubtitles.org

2
00:00:05,000 --> 00:00:08,000
<i>November 2004, off the coast of California.</i>

3
00:01:02,000 --> 00:01:06,000
♪ Dramatic music ♪

4
00:02:10,000 --> 00:02:14,000
Sync and corrections by TestUser
`;

  const res = cleanSrtContent(dirtySrt, {
    cleanAds: true,
    forceUtf8: true,
    adsPatterns: DEFAULT_ADS_PATTERNS,
  });

  assert.equal(res.totalBlocks, 4);
  assert.equal(res.adBlocksRemoved, 2);
  assert.ok(!res.cleanedText.includes('OpenSubtitles.org'));
  assert.ok(!res.cleanedText.includes('Sync and corrections'));
  assert.ok(res.cleanedText.startsWith('1\n00:00:05,000 --> 00:00:08,000'));
});

test('parseSrtWithTimestamps groups cues into 60s intervals and strips HTML/duplicates', () => {
  const srt = `1
00:00:05,000 --> 00:00:09,000
<i>First line of dialogue.</i>

2
00:00:25,000 --> 00:00:29,000
First line of dialogue.

3
00:00:40,000 --> 00:00:45,000
Second line in minute zero.

4
00:01:12,000 --> 00:01:16,000
♪ Minute one starts here. ♪
`;

  const paragraphs = parseSrtWithTimestamps(srt, 60);
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[0].timestamp, '00:00:00');
  assert.equal(paragraphs[0].text, 'First line of dialogue. Second line in minute zero.');
  assert.equal(paragraphs[1].timestamp, '00:01:00');
  assert.equal(paragraphs[1].text, 'Minute one starts here.');
});

test('normalizeSpeakersAndStripHi strips audio/HI cues and normalizes speaker turns', () => {
  const sample1 =
    '[unsettling music playing] [muffled clattering inside SUV] [line ringing] - [call connects] - [man] Hello?';
  assert.equal(normalizeSpeakersAndStripHi(sample1), '**[Man]**: Hello?');

  const sample2 = '[pilot] Wow! What is that? [Knapp] This is real.';
  assert.equal(
    normalizeSpeakersAndStripHi(sample2),
    '**[Pilot]**: Wow! What is that? **[Knapp]**: This is real.',
  );

  const sample3 = 'KNAPP: Look at NASA: telemetry here. (dramatic music)';
  assert.equal(
    normalizeSpeakersAndStripHi(sample3),
    '**[Knapp]**: Look at NASA: telemetry here.',
  );

  const sample4 = '[Whirring, Clacking] [Water Dripping] -';
  assert.equal(normalizeSpeakersAndStripHi(sample4), '');

  const sample5 = '[Bones Crackle] [Crew Chattering] [Chattering Continues] [Rahim] You all right?';
  assert.equal(normalizeSpeakersAndStripHi(sample5), '**[Rahim]**: You all right?');
});

test('mergeSeasonSubtitles groups by show and season, sorts episodes, and outputs Markdown', () => {
  const { outputs, skipped } = mergeSeasonSubtitles([
    {
      fileName: 'Severance.S02E02.1080p.srt',
      content: `1\n00:00:10,000 --> 00:00:14,000\nSecond episode opening.\n`,
    },
    {
      fileName: 'Severance.S02E01.1080p.srt',
      content: `1\n00:00:05,000 --> 00:00:09,000\nFirst episode opening.\n`,
    },
    {
      fileName: 'unparseable.srt',
      content: `1\n00:00:01,000 --> 00:00:02,000\nIgnored.\n`,
    },
  ]);

  assert.equal(skipped.length, 1);
  assert.equal(outputs.length, 1);
  assert.equal(outputs[0].fileName, 'Severance-Season_02.md');
  assert.equal(outputs[0].episodeCount, 2);
  assert.deepEqual(outputs[0].episodeNumbers, [1, 2]);
  const ep1Idx = outputs[0].markdown.indexOf('## Episode 01');
  const ep2Idx = outputs[0].markdown.indexOf('## Episode 02');
  assert.ok(ep1Idx !== -1 && ep2Idx !== -1 && ep1Idx < ep2Idx);
  assert.ok(outputs[0].markdown.includes('# Severance - Season 02'));
  assert.ok(outputs[0].markdown.includes('**[00:00:00]** First episode opening.'));
});

test('mergeSeasonSubtitles supports YAML frontmatter, episode chunking, and AI summary injection', () => {
  const items = [1, 2, 3, 4, 5, 6].map((ep) => ({
    fileName: `Investigation.Alien.S01E0${ep}.srt`,
    content: `1\n00:00:05,000 --> 00:00:09,000\n[music playing] [Knapp] Episode ${ep} investigation.\n`,
  }));

  const { outputs } = mergeSeasonSubtitles(items, {
    includeYamlFrontmatter: true,
    normalizeSpeakersAndHi: true,
    chunkSplitMode: 'ep_4',
    extractionDate: '2026-11-14T00:00:00Z',
  });

  assert.equal(outputs.length, 2);
  assert.equal(outputs[0].fileName, 'Investigation_Alien-Season_01_Ep01-04.md');
  assert.equal(outputs[1].fileName, 'Investigation_Alien-Season_01_Ep05-06.md');
  assert.ok(outputs[0].markdown.startsWith('---\nshow_title: "Investigation Alien"'));
  assert.ok(outputs[0].markdown.includes('episode_range: "E01-E04"'));
  assert.ok(outputs[0].markdown.includes('**[Knapp]**: Episode 1 investigation.'));
  assert.ok(!outputs[0].markdown.includes('[music playing]'));

  const enriched = injectAiSummaryIntoMarkdown(
    outputs[0].markdown,
    '## Executive Summary\n\nSummary text.\n\n## Table of Contents\n\n- **Episode 01 [00:00:00]** — Opening',
  );
  assert.ok(enriched.markdown.includes('## Executive Summary'));
  assert.ok(enriched.markdown.indexOf('## Executive Summary') < enriched.markdown.indexOf('## Episode 01'));
  assert.ok(enriched.wordCount > outputs[0].wordCount);
});

