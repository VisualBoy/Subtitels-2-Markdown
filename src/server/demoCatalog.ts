import type { ShowSuggestion, SubtitleSearchResult } from '../types/subtitle.ts';
import { sealPayload } from './cryptoVault.ts';

interface DemoCatalogEntry {
  id: string;
  releaseName: string;
  fileName: string;
  showName: string;
  season: number | null;
  episode: number | null;
  episodeTitle: string | null;
  language: string;
  downloads: number;
  matchScore: number;
  hearingImpaired: boolean;
  aiTranslated: boolean;
  machineTranslated: boolean;
  hashMatch: boolean;
  uploader: string;
  fps: number;
  year: number;
  imdbId: string;
  uploadDate: string;
  dialogueBlocks: string[];
}

const DEMO_ENTRIES: DemoCatalogEntry[] = [
  {
    id: 'demo-ufo-s01e01-1',
    releaseName: 'UFOs.Investigating.The.Unknown.S01E01.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO',
    fileName: 'UFOs.Investigating.The.Unknown.S01E01.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO.en.srt',
    showName: 'UFOs Investigating The Unknown',
    season: 1,
    episode: 1,
    episodeTitle: 'Secret Pentagon Program',
    language: 'en',
    downloads: 1779,
    matchScore: 99,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: true,
    uploader: 'UFOArchive',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt26676802',
    uploadDate: '2026-02-14',
    dialogueBlocks: [
      'November 2004, off the coast of Southern California, the radar operators on the USS Princeton begin to see objects coming essentially from space.',
      'As I come up, I can see him as he is crossing in front of me. It starts to accelerate, gets right on my nose and disappears.',
      'This particular object was not following any of our rules. Like, what is that? We are seeing something for the first time.',
      'Back in the 1940s and 1950s, we had a report of an unidentified aircraft south of the field. Airspace violations became a national concern.',
      'Witnesses were afraid of being ridiculed. They thought you were crazy, so we needed to remove the stigma around reporting.',
      'We get reports every night. We have video footage of UAPs, unidentified aerial phenomena operating in sensitive locations.',
      'More and more things that we cannot identify raise urgent questions for national security and scientific transparency.',
      'We have received and analyzed thousands of reports from pilots and radar operators spanning over 70 years.',
    ],
  },
  {
    id: 'demo-ufo-s01e01-2',
    releaseName: 'UFOs.Investigating.The.Unknown.S01E01.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO.HI',
    fileName: 'UFOs.Investigating.The.Unknown.S01E01.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO.HI.en.srt',
    showName: 'UFOs Investigating The Unknown',
    season: 1,
    episode: 1,
    episodeTitle: 'Secret Pentagon Program',
    language: 'en',
    downloads: 519,
    matchScore: 99,
    hearingImpaired: true,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: false,
    uploader: 'SyncMaster',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt26676802',
    uploadDate: '2026-02-15',
    dialogueBlocks: [
      '[RADAR PINGING] November 2004, off the coast of Southern California, operators track unexplained returns descending from high altitude.',
      '[JET ENGINE ROARING] The object accelerates instantaneously, leaving no visible exhaust plume or control surfaces.',
      'For decades, military personnel hesitated to file official reports due to career stigma.',
      'Declassified briefings confirm multi-sensor observations across naval strike groups.',
    ],
  },
  {
    id: 'demo-ufo-s01e02',
    releaseName: 'UFOs.Investigating.The.Unknown.S01E02.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO',
    fileName: 'UFOs.Investigating.The.Unknown.S01E02.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO.en.srt',
    showName: 'UFOs Investigating The Unknown',
    season: 1,
    episode: 2,
    episodeTitle: 'The Deadliest Close Encounters',
    language: 'en',
    downloads: 1420,
    matchScore: 97,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: true,
    uploader: 'UFOArchive',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt26676802',
    uploadDate: '2026-02-21',
    dialogueBlocks: [
      'In December 1980, security personnel at RAF Woodbridge observed unexplained lights descending into Rendlesham Forest.',
      'Physical trace evidence and elevated radiation readings were documented at the landing site the following morning.',
      'Researchers also examine the 1967 Malmstrom Air Force Base incident where missile silos went offline simultaneously.',
      'Former launch officers testify under oath about glowing aerial spheres hovering directly above the perimeter fence.',
    ],
  },
  {
    id: 'demo-ufo-s01e03',
    releaseName: 'UFOs.Investigating.The.Unknown.S01E03.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO',
    fileName: 'UFOs.Investigating.The.Unknown.S01E03.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO.en.srt',
    showName: 'UFOs Investigating The Unknown',
    season: 1,
    episode: 3,
    episodeTitle: 'The Truth Seekers',
    language: 'en',
    downloads: 1185,
    matchScore: 95,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: false,
    uploader: 'UFOArchive',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt26676802',
    uploadDate: '2026-02-28',
    dialogueBlocks: [
      'Independent investigators and scientists pushed for Freedom of Information Act releases during the late 1970s.',
      'Dr. J. Allen Hynek transitioned from Project Blue Book skeptic to founding the Center for UFO Studies.',
      'Astronomers and physicists now build calibrated optical arrays to capture repeatable spectral signatures.',
      'Open data pipelines allow citizen observers and universities to cross-verify sightings with satellite telemetry.',
    ],
  },
  {
    id: 'demo-ufo-s01e04',
    releaseName: 'UFOs.Investigating.The.Unknown.S01E04.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO',
    fileName: 'UFOs.Investigating.The.Unknown.S01E04.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO.en.srt',
    showName: 'UFOs Investigating The Unknown',
    season: 1,
    episode: 4,
    episodeTitle: 'Giant UFOs and Nuclear Weapons',
    language: 'en',
    downloads: 994,
    matchScore: 94,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: true,
    uploader: 'UFOArchive',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt26676802',
    uploadDate: '2026-03-07',
    dialogueBlocks: [
      'Pattern analysis reveals a recurring correlation between unidentified aerial craft and strategic nuclear facilities.',
      'At Stephenville, Texas in 2008, dozens of witnesses including law enforcement reported a silent massive craft.',
      'FAA radar logs later corroborated an unauthorized target moving toward restricted military airspace.',
      'Congressional hearings now mandate standardized reporting mechanisms across all armed service branches.',
    ],
  },
  {
    id: 'demo-ufo-s01e05',
    releaseName: 'UFOs.Investigating.The.Unknown.S01E05.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO',
    fileName: 'UFOs.Investigating.The.Unknown.S01E05.1080p.HULU.WEB-DL.DDP5.1.H.264-UFO.en.srt',
    showName: 'UFOs Investigating The Unknown',
    season: 1,
    episode: 5,
    episodeTitle: 'Breakthrough in Washington',
    language: 'en',
    downloads: 1310,
    matchScore: 96,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: true,
    uploader: 'UFOArchive',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt26676802',
    uploadDate: '2026-03-14',
    dialogueBlocks: [
      'When three Navy FLIR videos were leaked and verified, public discourse shifted overnight.',
      'Lawmakers established the All-domain Anomaly Resolution Office to centralize multi-agency sensor data.',
      'Transmedium objects capable of seamless air-to-water transitions remain one of the hardest engineering puzzles.',
      'What began in secrecy is now an open scientific frontier scrutinized by Congress and academia alike.',
    ],
  },
  {
    id: 'demo-aa-s19e01',
    releaseName: 'Ancient.Aliens.S19E01.The.Hotspot.Protocol.1080p.WEB.h264-EDITH',
    fileName: 'Ancient.Aliens.S19E01.The.Hotspot.Protocol.1080p.WEB.h264-EDITH.en.srt',
    showName: 'Ancient Aliens',
    season: 19,
    episode: 1,
    episodeTitle: 'The Hotspot Protocol',
    language: 'en',
    downloads: 4361,
    matchScore: 98,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: true,
    uploader: 'HistorySubs',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt1643266',
    uploadDate: '2026-07-11',
    dialogueBlocks: [
      'Across the globe, certain geographic coordinates appear to experience concentrated UAP activity over centuries.',
      'From the Uinta Basin in Utah to the Hessdalen Valley in Norway, researchers deploy continuous magnetometers.',
      'Ancient megalithic alignments frequently sit atop geomagnetic anomalies and fault lines.',
      'Could these hotspots function as natural navigation beacons or energy conduits?',
    ],
  },
  {
    id: 'demo-aa-s19e02',
    releaseName: 'Ancient.Aliens.S19E02.The.Astronomer.Code.1080p.WEB.h264-EDITH',
    fileName: 'Ancient.Aliens.S19E02.The.Astronomer.Code.1080p.WEB.h264-EDITH.en.srt',
    showName: 'Ancient Aliens',
    season: 19,
    episode: 2,
    episodeTitle: 'The Astronomer Code',
    language: 'en',
    downloads: 3120,
    matchScore: 95,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: false,
    uploader: 'HistorySubs',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt1643266',
    uploadDate: '2026-07-18',
    dialogueBlocks: [
      'Long before optical telescopes, ancient skywatchers mapped precessional cycles spanning nearly 26,000 years.',
      'Carved stone observatories at Chichen Itza and Gobekli Tepe record solstices with sub-degree precision.',
      'Modern exoplanet surveys use transit photometry to discover thousands of rocky worlds in habitable zones.',
      'Astronomers debate whether technosignatures may already be visible in archival sky survey plates.',
    ],
  },
  {
    id: 'demo-aa-s19e03',
    releaseName: 'Ancient.Aliens.S19E03.The.Subterranean.Vaults.1080p.WEB.h264-EDITH',
    fileName: 'Ancient.Aliens.S19E03.The.Subterranean.Vaults.1080p.WEB.h264-EDITH.en.srt',
    showName: 'Ancient Aliens',
    season: 19,
    episode: 3,
    episodeTitle: 'The Subterranean Vaults',
    language: 'en',
    downloads: 2890,
    matchScore: 93,
    hearingImpaired: true,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: false,
    uploader: 'HistorySubs',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt1643266',
    uploadDate: '2026-07-25',
    dialogueBlocks: [
      '[AMBIENT ECHO] Beneath Derinkuyu in Cappadocia, multi-level carved chambers descend 85 meters underground.',
      'Ventilation shafts and rolling stone doors suggest engineered shelter against severe surface hazards.',
      'Ground-penetrating radar continues to reveal uncharted cavities beneath ancient ceremonial centers.',
      'Legends across Mesoamerica and the Andes describe subterranean cities preserving ancestral knowledge.',
    ],
  },
  {
    id: 'demo-sev-s02e01',
    releaseName: 'Severance.S02E01.Hello.Ms.Cobel.2160p.ATVP.WEB-DL.DDP5.1.H.265-NTb',
    fileName: 'Severance.S02E01.Hello.Ms.Cobel.2160p.ATVP.WEB-DL.DDP5.1.H.265-NTb.en.srt',
    showName: 'Severance',
    season: 2,
    episode: 1,
    episodeTitle: 'Hello, Ms. Cobel',
    language: 'en',
    downloads: 19450,
    matchScore: 99,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: true,
    uploader: 'NTbSubs',
    fps: 23.976,
    year: 2025,
    imdbId: 'tt11280740',
    uploadDate: '2026-01-17',
    dialogueBlocks: [
      'The elevator doors chime as Mark S. sprints down the fluorescent white corridor of the severed floor.',
      'Every hallway junction looks identical, yet the wellness center door has been completely sealed.',
      'Welcome back to Macrodata Refinement. Your work remains mysterious and important.',
      'Outside the Lumon perimeter, the fallout from the overtime contingency reshapes every alliance.',
    ],
  },
  {
    id: 'demo-sev-s02e02',
    releaseName: 'Severance.S02E02.Goodbye.Mrs.Selvig.2160p.ATVP.WEB-DL.DDP5.1.H.265-NTb',
    fileName: 'Severance.S02E02.Goodbye.Mrs.Selvig.2160p.ATVP.WEB-DL.DDP5.1.H.265-NTb.en.srt',
    showName: 'Severance',
    season: 2,
    episode: 2,
    episodeTitle: 'Goodbye, Mrs. Selvig',
    language: 'en',
    downloads: 16820,
    matchScore: 97,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: true,
    uploader: 'NTbSubs',
    fps: 23.976,
    year: 2025,
    imdbId: 'tt11280740',
    uploadDate: '2026-01-24',
    dialogueBlocks: [
      'Milchick visits each outie apartment across Kier to deliver a carefully rehearsed corporate apology.',
      'Devon presses Mark on what his innie actually saw during the 39-minute breach.',
      'Meanwhile, Dylan weighs the cost of keeping his severance chip active for his family.',
      'In the basement records room, old security logs hint at what Cold Harbor truly measures.',
    ],
  },
  {
    id: 'demo-andor-s01e01',
    releaseName: 'Andor.S01E01.Kassa.1080p.DSNP.WEB-DL.DDP5.1.H.264-FLUX',
    fileName: 'Andor.S01E01.Kassa.1080p.DSNP.WEB-DL.DDP5.1.H.264-FLUX.en.srt',
    showName: 'Andor',
    season: 1,
    episode: 1,
    episodeTitle: 'Kassa',
    language: 'en',
    downloads: 24100,
    matchScore: 98,
    hearingImpaired: false,
    aiTranslated: false,
    machineTranslated: false,
    hashMatch: true,
    uploader: 'FluxArchive',
    fps: 23.976,
    year: 2022,
    imdbId: 'tt9253284',
    uploadDate: '2025-11-04',
    dialogueBlocks: [
      'Rain hammers the industrial walkways of Morlana One as Cassian searches for word of his sister.',
      'Two corporate security officers intercept him outside the transit hall, escalating a routine stop.',
      'Back on Ferrix, Bix warns Cassian that an imperial Starpath unit could attract unwanted buyers.',
      'Deputy Inspector Syril Karn refuses to close the incident report, setting a manhunt in motion.',
    ],
  },
  {
    id: 'demo-ufo-s01e01-it',
    releaseName: 'UFOs.Investigating.The.Unknown.S01E01.1080p.HULU.WEB-DL.ITA-AI',
    fileName: 'UFOs.Investigating.The.Unknown.S01E01.1080p.HULU.WEB-DL.ITA-AI.it.srt',
    showName: 'UFOs Investigating The Unknown',
    season: 1,
    episode: 1,
    episodeTitle: 'Programma Segreto del Pentagono',
    language: 'it',
    downloads: 412,
    matchScore: 88,
    hearingImpaired: false,
    aiTranslated: true,
    machineTranslated: false,
    hashMatch: false,
    uploader: 'TraduzioneAI',
    fps: 23.976,
    year: 2023,
    imdbId: 'tt26676802',
    uploadDate: '2026-03-01',
    dialogueBlocks: [
      'Novembre 2004, al largo della California meridionale, gli operatori radar della USS Princeton rilevano oggetti provenienti dallo spazio.',
      'L oggetto inizia ad accelerare improvvisamente e scompare davanti ai sensori di bordo.',
      'Per decenni i testimoni hanno esitato a parlare per timore di essere ridicolizzati.',
      'Oggi i nuovi programmi di analisi raccolgono dati multi-sensore in modo sistematico.',
    ],
  },
];

const DEMO_SHOW_SUGGESTIONS: ShowSuggestion[] = [
  {
    title: 'UFOs Investigating The Unknown',
    year: 2023,
    imdbId: 'tt26676802',
    subtitleCount: 135,
    seasonsCount: 2,
    kind: 'series',
  },
  {
    title: 'Ancient Aliens',
    year: 2009,
    imdbId: 'tt1643266',
    subtitleCount: 5102,
    seasonsCount: 20,
    kind: 'series',
  },
  {
    title: 'Severance',
    year: 2022,
    imdbId: 'tt11280740',
    subtitleCount: 842,
    seasonsCount: 2,
    kind: 'series',
  },
  {
    title: 'Andor',
    year: 2022,
    imdbId: 'tt9253284',
    subtitleCount: 1290,
    seasonsCount: 2,
    kind: 'series',
  },
];

export function searchDemoCatalog(params: {
  query?: string;
  season?: number | null;
  episode?: number | null;
  imdbId?: string;
  language?: string;
  hearingImpaired?: 'include' | 'exclude' | 'only';
  showAiTranslated?: boolean;
}): SubtitleSearchResult[] {
  const q = (params.query || '').trim().toLowerCase();
  const lang = (params.language || 'en').trim().toLowerCase();
  const hiMode = params.hearingImpaired ?? 'include';
  const showAi = params.showAiTranslated ?? true;

  const tokens = q
    .replace(/[.\-_]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0);

  let filtered = DEMO_ENTRIES.filter((entry) => {
    if (lang && lang !== 'all' && entry.language.toLowerCase() !== lang) {
      return false;
    }
    if (hiMode === 'exclude' && entry.hearingImpaired) return false;
    if (hiMode === 'only' && !entry.hearingImpaired) return false;
    if (!showAi && (entry.aiTranslated || entry.machineTranslated)) return false;

    if (params.season && entry.season !== params.season) return false;
    if (params.episode && entry.episode !== params.episode) return false;
    if (params.imdbId && entry.imdbId !== params.imdbId.trim()) return false;

    if (tokens.length > 0) {
      const haystack = `${entry.releaseName} ${entry.showName} ${entry.episodeTitle ?? ''} S${String(entry.season ?? 0).padStart(2, '0')}E${String(entry.episode ?? 0).padStart(2, '0')}`.toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    }

    return true;
  });

  if (filtered.length === 0 && q.length === 0) {
    filtered = DEMO_ENTRIES.filter((e) => e.language === lang || lang === 'all');
  }

  return filtered
    .slice()
    .sort((a, b) => b.matchScore - a.matchScore || b.downloads - a.downloads)
    .map((entry) => ({
      id: entry.id,
      downloadHandle: sealPayload({
        mode: 'demo',
        demoId: entry.id,
        fileName: entry.fileName,
      }),
      releaseName: entry.releaseName,
      fileName: entry.fileName,
      showName: entry.showName,
      season: entry.season,
      episode: entry.episode,
      episodeTitle: entry.episodeTitle,
      language: entry.language,
      downloads: entry.downloads,
      matchScore: entry.matchScore,
      hearingImpaired: entry.hearingImpaired,
      aiTranslated: entry.aiTranslated,
      machineTranslated: entry.machineTranslated,
      hashMatch: entry.hashMatch,
      uploader: entry.uploader,
      fps: entry.fps,
      year: entry.year,
      imdbId: entry.imdbId,
      uploadDate: entry.uploadDate,
      sourceMode: 'demo',
    }));
}

export function getDemoSuggestions(query: string): ShowSuggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) return DEMO_SHOW_SUGGESTIONS;
  return DEMO_SHOW_SUGGESTIONS.filter(
    (item) =>
      item.title.toLowerCase().includes(q) || (item.imdbId?.toLowerCase().includes(q) ?? false),
  );
}

export function buildDemoSrtContent(demoId: string): { fileName: string; rawSrt: string } | null {
  const entry = DEMO_ENTRIES.find((e) => e.id === demoId);
  if (!entry) return null;

  const lines: string[] = [];
  // Block 1: realistic watermark ad block that cleaner removes when enabled
  lines.push('1');
  lines.push('00:00:00,500 --> 00:00:03,200');
  lines.push('Advertise your product or brand here');
  lines.push('Support us and become VIP member at OpenSubtitles.org');
  lines.push('');

  let cueIndex = 2;
  entry.dialogueBlocks.forEach((text, idx) => {
    const startSec = idx * 45 + 5;
    const endSec = startSec + 12;
    const fmt = (totalSec: number) => {
      const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
      const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
      const s = String(totalSec % 60).padStart(2, '0');
      return `${h}:${m}:${s},000`;
    };

    lines.push(String(cueIndex));
    lines.push(`${fmt(startSec)} --> ${fmt(endSec)}`);
    lines.push(`<i>${text}</i>`);
    lines.push('');
    cueIndex += 1;
  });

  // Trailing watermark cue
  lines.push(String(cueIndex));
  lines.push('00:42:10,000 --> 00:42:14,500');
  lines.push(`Sync and corrections by ${entry.uploader} — www.opensubtitles.org`);
  lines.push('');

  return {
    fileName: entry.fileName,
    rawSrt: lines.join('\n'),
  };
}
