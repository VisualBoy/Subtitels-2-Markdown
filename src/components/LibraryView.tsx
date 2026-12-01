import { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import { Archive, Download, FileCode2, FileText, Loader2, Search, Trash2 } from 'lucide-react';
import { getStoredObject, triggerBrowserDownload } from '../lib/objectStore';
import { estimateTokenCount } from '../lib/srtCleaner';
import type { DownloadJobMetadata, MergedMarkdownMetadata } from '../types/subtitle';

interface LibraryViewProps {
  downloadJobs: DownloadJobMetadata[];
  mergedFiles: MergedMarkdownMetadata[];
  onDeleteDownload: (jobId: string) => void;
  onDeleteMerged: (mergedId: string) => void;
  onGoToSearch: () => void;
}

type LibraryFilter = 'all' | 'md' | 'srt';

interface LibraryItem {
  id: string;
  kind: 'md' | 'srt';
  fileName: string;
  objectKey: string;
  showName: string;
  subtitleInfo: string;
  sizeBytes: number;
  createdAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function LibraryView({
  downloadJobs,
  mergedFiles,
  onDeleteDownload,
  onDeleteMerged,
  onGoToSearch,
}: LibraryViewProps) {
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [searchText, setSearchText] = useState('');
  const [selectedItem, setSelectedItem] = useState<LibraryItem | null>(null);
  const [viewerContent, setViewerContent] = useState<string>('');
  const [viewerSha, setViewerSha] = useState<string>('');
  const [zipScope, setZipScope] = useState<'all' | 'md'>('md');
  const [zipping, setZipping] = useState(false);
  const [zipNotice, setZipNotice] = useState<string | null>(null);

  const items = useMemo<LibraryItem[]>(() => {
    const mdItems: LibraryItem[] = mergedFiles.map((m) => {
      const estTokens = m.estimatedTokens ?? estimateTokenCount('', m.wordCount);
      return {
        id: m.id,
        kind: 'md',
        fileName: m.fileName,
        objectKey: m.objectKey,
        showName: m.showName,
        subtitleInfo: `Season ${String(m.season).padStart(2, '0')} · ${m.episodeCount} eps · ${m.wordCount.toLocaleString()} words · ~${estTokens.toLocaleString()} tokens`,
        sizeBytes: m.sizeBytes,
        createdAt: m.createdAt,
      };
    });

    const srtItems: LibraryItem[] = downloadJobs
      .filter((j) => j.status === 'completed' && j.objectKey)
      .map((j) => ({
        id: j.id,
        kind: 'srt',
        fileName: j.fileName,
        objectKey: j.objectKey!,
        showName: j.showName,
        subtitleInfo: `${
          j.season !== null && j.episode !== null
            ? `S${String(j.season).padStart(2, '0')}E${String(j.episode).padStart(2, '0')}`
            : 'Subtitle'
        } · ${j.language.toUpperCase()} · ${j.adBlocksRemoved} ad cues stripped`,
        sizeBytes: j.sizeBytes,
        createdAt: j.completedAt || j.createdAt,
      }));

    return [...mdItems, ...srtItems].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [mergedFiles, downloadJobs]);

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (q) {
        return (
          item.fileName.toLowerCase().includes(q) ||
          item.showName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, filter, searchText]);

  useEffect(() => {
    if (!selectedItem && filteredItems.length > 0) {
      setSelectedItem(filteredItems[0]);
    }
  }, [filteredItems, selectedItem]);

  useEffect(() => {
    let active = true;
    if (!selectedItem) {
      setViewerContent('');
      setViewerSha('');
      return;
    }
    void getStoredObject(selectedItem.objectKey).then((obj) => {
      if (!active) return;
      setViewerContent(obj?.content ?? 'Object not found in IndexedDB Object Storage.');
      setViewerSha(obj?.sha256 ?? '');
    });
    return () => {
      active = false;
    };
  }, [selectedItem]);

  const handleDownloadItem = async (item: LibraryItem) => {
    const obj = await getStoredObject(item.objectKey);
    if (!obj) return;
    triggerBrowserDownload(
      item.fileName,
      obj.content,
      item.kind === 'md' ? 'text/markdown' : 'application/x-subrip',
    );
  };

  const handleDownloadZipBundle = async () => {
    const targetMd = mergedFiles;
    const targetSrt =
      zipScope === 'all'
        ? downloadJobs.filter((j) => j.status === 'completed' && j.objectKey)
        : [];

    if (targetMd.length === 0 && targetSrt.length === 0) {
      setZipNotice('No matching artifacts in Object Storage to bundle.');
      setTimeout(() => setZipNotice(null), 3500);
      return;
    }

    setZipping(true);
    setZipNotice(null);
    try {
      const zip = new JSZip();
      const sanitizeFolder = (name: string) =>
        name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'Collection';

      const manifestLines: string[] = [
        'Subtitle Studio - NotebookLM Structured Export Bundle',
        `Generated: ${new Date().toISOString()}`,
        `Scope: ${zipScope === 'md' ? 'Merged Markdown Files Only (.md)' : 'All Artifacts (.md + .srt)'}`,
        '',
        'Included Markdown Sources:',
      ];

      let addedCount = 0;
      for (const m of targetMd) {
        const obj = await getStoredObject(m.objectKey);
        if (!obj) continue;
        const folder = sanitizeFolder(m.showName);
        zip.file(`${folder}/Markdown/${m.fileName}`, obj.content);
        const estTokens = m.estimatedTokens ?? estimateTokenCount('', m.wordCount);
        manifestLines.push(
          `- ${folder}/Markdown/${m.fileName} (${m.episodeCount} eps, ${m.wordCount.toLocaleString()} words, ~${estTokens.toLocaleString()} tokens)`,
        );
        addedCount += 1;
      }

      if (targetSrt.length > 0) {
        manifestLines.push('', 'Included Cleaned Subtitles (.srt):');
        for (const job of targetSrt) {
          if (!job.objectKey) continue;
          const obj = await getStoredObject(job.objectKey);
          if (!obj) continue;
          const folder = sanitizeFolder(job.showName);
          const seasonDir =
            job.season !== null ? `Season_${String(job.season).padStart(2, '0')}` : 'Specials';
          zip.file(`${folder}/Subtitles_SRT/${seasonDir}/${job.fileName}`, obj.content);
          manifestLines.push(`- ${folder}/Subtitles_SRT/${seasonDir}/${job.fileName}`);
          addedCount += 1;
        }
      }

      if (addedCount === 0) {
        setZipNotice('No stored file blobs were found in IndexedDB.');
        setTimeout(() => setZipNotice(null), 3500);
        return;
      }

      zip.file('README_NotebookLM.txt', manifestLines.join('\n') + '\n');

      const blob = await zip.generateAsync({ type: 'blob' });
      const dateTag = new Date().toISOString().slice(0, 10);
      const bundleName = `Subtitle_Studio_NotebookLM_${dateTag}.zip`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = bundleName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setZipNotice(`Exported ${addedCount} file(s) into ${bundleName}.`);
      setTimeout(() => setZipNotice(null), 4000);
    } finally {
      setZipping(false);
    }
  };

  return (
    <section aria-label="Object Storage Library" className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-[#0e141d] p-4">
        <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#090d12] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`cursor-pointer whitespace-nowrap rounded px-3 py-1.5 transition-colors ${
              filter === 'all'
                ? 'bg-slate-800 font-medium text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All Files ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('md')}
            className={`cursor-pointer whitespace-nowrap rounded px-3 py-1.5 transition-colors ${
              filter === 'md'
                ? 'bg-slate-800 font-medium text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Merged Markdown ({mergedFiles.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('srt')}
            className={`cursor-pointer whitespace-nowrap rounded px-3 py-1.5 transition-colors ${
              filter === 'srt'
                ? 'bg-slate-800 font-medium text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Subtitles .SRT ({items.filter((i) => i.kind === 'srt').length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
            />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter stored files..."
              aria-label="Filter stored files"
              className="w-full rounded-md border border-slate-700 bg-[#090d12] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="ZIP Bundle Scope"
              value={zipScope}
              onChange={(e) => setZipScope(e.target.value as 'all' | 'md')}
              className="rounded-md border border-slate-700 bg-[#090d12] px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="md">Markdown Only (.md)</option>
              <option value="all">All Artifacts (.md + .srt)</option>
            </select>
            <button
              type="button"
              disabled={zipping || items.length === 0}
              onClick={() => void handleDownloadZipBundle()}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {zipping ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
              Download ZIP Bundle
            </button>
          </div>
        </div>
      </div>

      {zipNotice && (
        <div
          role="status"
          className="rounded-md border border-emerald-500/40 bg-emerald-950/30 px-4 py-2 text-xs text-emerald-200"
        >
          {zipNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* File List */}
        <div className="rounded-lg border border-slate-800 bg-[#0e141d] lg:col-span-5">
          <div className="border-b border-slate-800 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-100">Stored Artifacts</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Durable blobs in browser Object Storage + metadata in Local Storage.
            </p>
          </div>

          {filteredItems.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm font-medium text-slate-200">
                No files found in Object Storage.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Download .srt files from Search or generate a season .md merge to inspect files here.
              </p>
              <button
                type="button"
                onClick={onGoToSearch}
                className="mt-4 cursor-pointer rounded-md border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
              >
                Search Subtitles
              </button>
            </div>
          ) : (
            <div className="max-h-[560px] divide-y divide-slate-800/70 overflow-y-auto">
              {filteredItems.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                return (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                      isSelected ? 'bg-sky-950/40' : 'hover:bg-slate-800/35'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
                    >
                      {item.kind === 'md' ? (
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-medium text-slate-100">
                          {item.fileName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {item.subtitleInfo} · {formatBytes(item.sizeBytes)}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDownloadItem(item)}
                        aria-label={`Download ${item.fileName}`}
                        className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-emerald-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedItem?.id === item.id) {
                            setSelectedItem(null);
                          }
                          if (item.kind === 'md') {
                            onDeleteMerged(item.id);
                          } else {
                            onDeleteDownload(item.id);
                          }
                        }}
                        aria-label={`Delete ${item.fileName}`}
                        className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* File Inspector & Reader */}
        <div className="rounded-lg border border-slate-800 bg-[#0e141d] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
            <div className="min-w-0">
              <h2 className="truncate font-mono text-sm font-semibold text-slate-100">
                {selectedItem ? selectedItem.fileName : 'File Reader'}
              </h2>
              {selectedItem && (
                <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                  Key: {selectedItem.objectKey}
                  {viewerSha ? ` · SHA-256 ${viewerSha.slice(0, 12)}` : ''}
                </p>
              )}
            </div>

            {selectedItem && (
              <button
                type="button"
                onClick={() => void handleDownloadItem(selectedItem)}
                className="flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Download className="h-3.5 w-3.5" />
                Download File
              </button>
            )}
          </div>

          <div className="p-4">
            {selectedItem ? (
              <pre className="max-h-[540px] overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-800 bg-[#090d12] p-4 font-mono text-xs leading-relaxed text-slate-200">
                {viewerContent}
              </pre>
            ) : (
              <p className="py-16 text-center text-xs text-slate-500">
                Select any stored .srt or .md file on the left to inspect its contents.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
