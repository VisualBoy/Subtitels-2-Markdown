# Changelog

All notable changes to **Subtitle Studio** are documented in this file.

## [0.3.0] - 2026-11-14

### Added
- **NotebookLM Source Budgeting & Token Analyzer**: Displays word count, character count, `~tokens` estimate, and readiness warnings (`Optimal`, `Large source`, `Near 500k word limit`) on active Markdown exports and Library artifacts.
- **Configurable Season Chunk Splitting**: Supports exporting seasons as single files or splitting by episode count (`4`, `6`, `8` episodes/file) or word budget (`auto_50k` words) with range filenames (`_Ep01-06.md`).
- **YAML Frontmatter & Speaker/HI Normalization**: Automatically injects structured YAML metadata (`show_title`, `season`, `episodes`, `episode_range`, `source`, `extraction_date`, `total_words`, `estimated_tokens`), strips non-speech HI/SFX brackets (`[unsettling music playing]`, `(sighs)`), and normalizes speaker prefixes (`**[Speaker]**: ...`).
- **Optional AI Executive Summary & TOC (`POST /api/merge/summarize`)**: Uses Gemini Google Search grounding (`tools: [{ googleSearch: {} }]`) with lightweight show/season/episode metadata only (zero subtitle transcript tokens sent) to prepend `## Executive Summary`, official episode `## Table of Contents`, and grounded web sources.
- **Full-Text Search & Semantic Highlighting**: In-viewer search bar with match counter, Prev/Next scroll navigation, and syntax highlighting for `**[HH:MM:00]**` timestamps, `**[Speaker]**:` labels, headings, and YAML headers.
- **Structured NotebookLM ZIP Bundle Export**: Added **Download ZIP Bundle** in **Library (`F3`)** organizing exports by show folder (`Markdown/*.md`, optional `Subtitles_SRT/Season_XX/*.srt`, and `README_NotebookLM.txt`).

### Changed
- **Queue & Merge (`F2`) Layout Reorganization**: Relocated **Download Jobs Console** to a compact, collapsible bar at the top, balanced **Seasons Ready to Merge** (left) with **Merged Season Markdown** (right), added collapsible season accordions with `Expand all` / `Collapse all`, and added closeable + minimizable Markdown preview tabs.

## [0.2.0] - 2026-11-14

### Added
- **Full-Width Search Table**: Expanded the Search Results grid to full viewport width and added `Year`, `FPS`, `Uploader`, `Uploaded`, and `Source` columns mapped from `SubtitleSearchResult`.
- **Interactive Column-Header Sorting**: Replaced the top segmented sort buttons with clickable column headers across all visible metadata columns, complete with ascending/descending sort indicators and `aria-sort` attributes.
- **Slide-Over Inspector Drawer**: Moved the Inspector into an overlay slide-over drawer opened by clicking any result row, preserving `Preview SRT`, `Download SRT` (via sealed `downloadHandle`), `Download & Merge`, batch selection, and row-to-row navigation.
- **Processing Task & Activity Log**: Added a live progress bar, status counters, and timestamped log stream in the **Queue & Merge** tab for active downloads and merges.
- **Documentation**: Added `README.md` and `CHANGELOG.md`.
- **Provider Index Comparison**: Surfaced a `Provider index` row in the Inspector whenever upstream `feature_details` season/episode metadata differs from the parsed release filename.

### Changed
- **Topbar Navigation Redesign**: Relocated **Config (`F4`)** to the top-right corner of the header bar in place of the quick merge badge, separating global configuration from the operational `Search`, `Queue & Merge`, and `Library` tabs.
- **Download Navigation & Auto-Merge**: Clicking **Download** or **Download & Merge** now immediately switches to **Queue & Merge** (`F2`), streams batch progress, and automatically runs the season Markdown merge directly on the downloaded batch.
- **Season/Episode Parsing Priority**: Prioritized parsed release and subtitle filename patterns (`SxxExx`, `NNxNN`, `sX eY`, `(SxxExx - Title)`) over upstream `feature_details` numbering so the `Ep` column accurately reflects each release.

### Fixed
- **OpenSubtitles Batch Rate-Limit Errors**: Added server-side JWT caching, in-flight login deduplication, and automatic `401`/`429` retry backoff to avoid OpenSubtitles' `1 req/sec` `/login` limit during multi-episode batch downloads.
- **Non-JSON API Error Leakage**: Added JSON 404 fallback and Express JSON error middleware on `/api/*`, stabilized the fallback vault secret across server restarts, rejected HTML CDN responses, and added safe response text parsing in the client.

## [0.1.0] - 2026-11-12

### Added
- **Search Workspace (`F1`)**: OpenSubtitles search with season, episode, IMDb ID, language, hearing-impaired, and AI-translation filters, autocomplete suggestions, recent search chips, sorting (`Match`, `Episode`, `Downloads`), multi-row selection, and inline `.srt` preview.
- **Queue & Season Markdown Merger (`F2`)**: `.srt` cleaning pipeline (BOM removal, UTF-8/line-ending normalization, configurable ad/watermark pattern stripping, cue re-indexing), local `.srt` import, configurable timestamp intervals (`30s`, `60s`, `120s`, `300s`), and English/Italian season heading formatting (`Season XX` / `Stagione XX`).
- **Library (`F3`)**: Persistent catalog of downloaded `.srt` files and merged `.md` transcripts with inline inspection, browser download, and deletion.
- **Config (`F4`)**: Persistent startup/search/cleaning settings, customizable ad regex patterns, and server-side OpenSubtitles credential management with connection testing.
- **Security & Persistence Layer**: AES-256-GCM sealed `HttpOnly` session vault (`ss_vault`), opaque `downloadHandle` tokens, `localStorage` metadata persistence, IndexedDB blob Object Storage (`subtitle_studio_object_store`), and built-in Demo Catalog fallback.
