# Subtitels 2 Markdown

A full-stack subtitle search, cleaning, and season-by-season Markdown merging workspace powered by the OpenSubtitles REST API v1.

<img width="1468" height="911" alt="image" src="https://github.com/user-attachments/assets/a5669401-70e7-450c-8436-095850f16a92" />


## Features

- **OpenSubtitles Search & Inspection**
  - Search by show or movie title, IMDb ID, season, episode, language, hearing-impaired mode (`include`, `exclude`, `only`), and AI-translated toggle.
  - Parses release and filename numbering (`SxxExx`, `NNxNN`, `sX eY`, `(SxxExx - Title)`) cleanly alongside provider metadata, surfacing any `Provider index` mismatch in the Inspector pane.
  - Multi-select rows, inspect metadata, and preview cleaned `.srt` content before downloading.
  - Includes a built-in deterministic **Demo Catalog** fallback when no OpenSubtitles API key is configured.
- **Queue, Live Task Log & NotebookLM Season Merge (`F2`)**
  - Top collapsible **Download Jobs Console**, live progress pipeline log, collapsible season accordions, and closeable/minimizable **Merged Season Markdown** tabs.
  - **Download** and **Download & Merge** immediately transition to **Queue & Merge**, streaming live progress and timestamped log entries.
  - Automatically cleans downloaded `.srt` files, strips non-speech HI/SFX cues, normalizes dialogue speakers (`**[Speaker]**:`), and compiles timestamped Markdown transcripts with optional **YAML Frontmatter**, **Chunk Splitting** (`4/6/8` episodes or `>50k` words), **Token Budgeting**, and optional **AI Executive Summary & TOC** via Gemini.
  - Supports importing local `.srt` files directly into Queue & Object Storage.
  - **Library (`F3`)** exports individual files or structured **NotebookLM ZIP Bundles** organized by show and season.
- **Durable Client Persistence & Credential Isolation**
  - **Browser Storage**: Settings, recent search sessions, download job records, and merge metadata are stored in `localStorage`; `.srt` and `.md` payloads are persisted in IndexedDB (`subtitle_studio_object_store`) so nothing depends on ephemeral server disk or memory.
  - **Credential Security**: OpenSubtitles API keys, account credentials, JWTs, and upstream download URLs remain strictly server-side behind AES-256-GCM encrypted `HttpOnly` session cookies (`ss_vault`) and opaque sealed `downloadHandle` tokens.
  - **Rate-Limit Resilience**: Server-side JWT caching, in-flight login deduplication, and automatic `401`/`429` retry backoff prevent multi-file batch downloads from hitting OpenSubtitles `/login` rate limits.
- **Keyboard Navigation**
  - `F1` Search · `F2` Queue & Merge · `F3` Library · `F4` Config

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide icons (`src/App.tsx`, `src/components/*`).
- **Processing & Persistence**: Shared SRT cleaner & Markdown merger (`src/lib/srtCleaner.ts`), `localStorage` repository (`src/lib/storage.ts`), and IndexedDB object store (`src/lib/objectStore.ts`).
- **Backend Proxy (`server.ts`)**: Express server mounting Vite middleware in development and serving the compiled `dist/` bundle in production, with OpenSubtitles integration (`src/server/openSubtitlesAdapter.ts`) and AES-256-GCM vault (`src/server/cryptoVault.ts`).

### API Routes

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/config/status` | Masked server/session credential status and active mode (`live` / `demo`) |
| `POST` | `/api/config/credentials` | Store OpenSubtitles credentials in an encrypted `HttpOnly` cookie |
| `DELETE` | `/api/config/credentials` | Clear session credentials |
| `POST` | `/api/config/test` | Verify OpenSubtitles API key and optional account login |
| `GET` | `/api/subtitles/suggestions` | Autocomplete title suggestions |
| `POST` | `/api/subtitles/search` | Search OpenSubtitles or Demo Catalog |
| `POST` | `/api/subtitles/preview` | Fetch and clean a subtitle for inline preview |
| `POST` | `/api/subtitles/download` | Download, clean, and return `.srt` payload + SHA-256 metadata |
| `POST` | `/api/merge` | Group, normalize, split, and merge `.srt` items into season Markdown files |
| `POST` | `/api/merge/summarize` | Generate web-grounded Gemini AI Executive Summary & TOC from show/season metadata |

## Getting Started

### Prerequisites

- Node.js 20+ (tested on Node 22)

### Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables (optional; credentials can also be added per-session in the **Config** tab):

   ```bash
   cp .env.example .env
   ```

   Available variables in `.env.example`:
   - `OPENSUBTITLES_API_KEY` — OpenSubtitles REST API v1 key
   - `OPENSUBTITLES_USERNAME` & `OPENSUBTITLES_PASSWORD` — OpenSubtitles account credentials for live downloads
   - `OPENSUBTITLES_USER_AGENT` — Custom User-Agent header (defaults to `SubtitleStudio v1.0`)
   - `SESSION_SECRET` — Secret used to seal opaque handles and `HttpOnly` vault cookies
   - `APP_URL` — Public application URL

3. Start the development server on port `3000`:

   ```bash
   npm run dev
   ```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express + Vite development server on port `3000` |
| `npm run build` | Build the frontend bundle into `dist/` |
| `npm run start` | Run the production server (`node server.ts`) |
| `npm run lint` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npx tsx --test src/lib/srtCleaner.test.ts src/server/cryptoVault.test.ts src/server/geminiEnricher.test.ts` | Run unit tests for SRT cleaning, speaker normalization, chunking, AI enrichment helpers, and vault encryption |
