import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileText, X, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { VaultFile } from '../../types/database';
import { formatBytes } from '../../lib/activity';
import { fetchAuthorizedFileResponse } from '../../lib/storage';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface FilePreviewModalProps {
  file: VaultFile | null;
  signedUrl: string | null;
  proxyUrl?: string | null;
  onClose: () => void;
  onDownload: (file: VaultFile) => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  file,
  signedUrl,
  proxyUrl,
  onClose,
  onDownload,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Text / HTML / Table / ZIP / PPTX previews
  const [textContent, setTextContent] = useState<string>('');
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const [docxHtml, setDocxHtml] = useState<string>('');
  const [tableRows, setTableRows] = useState<string[][]>([]);
  const [zipEntries, setZipEntries] = useState<Array<{ name: string; size: number }>>([]);
  const [pptSlides, setPptSlides] = useState<string[]>([]);

  // PDF canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.2);

  useEffect(() => {
    if (!file || !signedUrl) return;
    let active = true;
    const ext = file.extension.toLowerCase();

    setLoading(true);
    setErrorMsg(null);
    setTextContent('');
    setImageObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setDocxHtml('');
    setTableRows([]);
    setZipEntries([]);
    setPptSlides([]);
    setPdfDoc(null);
    setPageNum(1);
    setNumPages(0);

    const loadPreview = async () => {
      try {
        if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
          return;
        }

        const response = await fetchAuthorizedFileResponse(signedUrl, proxyUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        if (ext === 'pdf') {
          const buffer = await response.arrayBuffer();
          const loaded = await pdfjsLib.getDocument({ data: buffer }).promise;
          if (!active) return;
          setPdfDoc(loaded);
          setNumPages(loaded.numPages);
          setPageNum(1);
        } else if (ext === 'txt') {
          const txt = await response.text();
          if (active) setTextContent(txt);
        } else if (ext === 'csv') {
          const csvText = await response.text();
          const Papa = (await import('papaparse')).default;
          const parsed = Papa.parse<string[]>(csvText, { skipEmptyLines: true });
          if (active) setTableRows(parsed.data.slice(0, 200));
        } else if (ext === 'xlsx' || ext === 'xls') {
          const blob = await response.blob();
          const { readSheet } = await import('read-excel-file/browser');
          const rows = await readSheet(blob);
          if (active) {
            setTableRows(
              rows.slice(0, 200).map((r) => r.map((cell) => (cell === null || cell === undefined ? '' : String(cell))))
            );
          }
        } else if (ext === 'docx') {
          const buffer = await response.arrayBuffer();
          const mammoth = await import('mammoth');
          const DOMPurify = (await import('dompurify')).default;
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
          if (active) setDocxHtml(DOMPurify.sanitize(result.value));
        } else if (ext === 'zip') {
          const buffer = await response.arrayBuffer();
          const JSZip = (await import('jszip')).default;
          const zip = await JSZip.loadAsync(buffer);
          const entries = Object.values(zip.files).map((entry) => ({
            name: entry.name,
            size: (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0,
          }));
          if (active) setZipEntries(entries);
        } else if (ext === 'pptx') {
          const buffer = await response.arrayBuffer();
          const JSZip = (await import('jszip')).default;
          const zip = await JSZip.loadAsync(buffer);
          const slideKeys = Object.keys(zip.files)
            .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
          const slidesText: string[] = [];
          for (const key of slideKeys) {
            const xml = await zip.files[key].async('string');
            const matches = Array.from(xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)).map((m) => m[1]);
            slidesText.push(matches.join(' ') || '(Visual slide)');
          }
          if (active) setPptSlides(slidesText);
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Preview unavailable for this file.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadPreview();
    return () => {
      active = false;
    };
  }, [file, signedUrl, proxyUrl]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    pdfDoc.getPage(pageNum).then((page) => {
      if (cancelled || !canvasRef.current) return;
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      if (!context) return;
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      page.render({ canvasContext: context, viewport, canvas });
    });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, scale]);

  if (!file) return null;

  const ext = file.extension.toLowerCase();
  const isImage = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-slate-950/90 backdrop-blur-md">
      <div className="flex items-center justify-between gap-3 border-b border-[#35D5F2]/20 math-panel px-4 py-3">
        <div className="min-w-0">
          <h3 className="font-display font-semibold text-sm sm:text-base truncate">{file.name}</h3>
          <p className="text-[11px] font-mono text-slate-400">
            {ext.toUpperCase()} • {formatBytes(file.size_bytes)} •{' '}
            {file.storage_provider === 'r2'
              ? 'Cloudflare R2'
              : file.storage_provider === 'b2'
              ? 'Backblaze B2'
              : 'Supabase Vault'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pdfDoc && (
            <div className="hidden sm:flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-2 py-1 text-xs">
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.6, +(s - 0.2).toFixed(1)))}
                className="p-1 hover:text-[#35D5F2]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono px-1">{Math.round(scale * 100)}%</span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.4, +(s + 0.2).toFixed(1)))}
                className="p-1 hover:text-[#35D5F2]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onDownload(file)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2979FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-xl border border-slate-600/40 p-1.5 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 sm:p-6 flex flex-col items-center">
        {loading && (
          <div className="my-auto text-sm font-mono text-[#35D5F2] animate-pulse">
            Loading secure document preview...
          </div>
        )}

        {errorMsg && (
          <div className="my-auto math-card rounded-2xl p-6 text-center max-w-md space-y-3">
            <FileText className="h-10 w-10 text-[#D6B46A] mx-auto" />
            <p className="text-sm text-slate-300">{errorMsg}</p>
            <button
              type="button"
              onClick={() => onDownload(file)}
              className="rounded-xl bg-[#2979FF] px-4 py-2 text-xs font-semibold text-white"
            >
              Download Original File
            </button>
          </div>
        )}

        {!loading && !errorMsg && isImage && (imageObjectUrl || signedUrl) && (
          <img
            src={imageObjectUrl || signedUrl!}
            alt={file.name}
            onError={() => {
              if (!imageObjectUrl && proxyUrl && signedUrl) {
                fetchAuthorizedFileResponse(signedUrl, proxyUrl)
                  .then((r) => r.blob())
                  .then((blob) => setImageObjectUrl(URL.createObjectURL(blob)))
                  .catch(() => setErrorMsg('Could not load image preview.'));
              }
            }}
            className="max-h-full max-w-full rounded-2xl border border-[#35D5F2]/25 object-contain shadow-2xl"
          />
        )}

        {!loading && !errorMsg && pdfDoc && (
          <div className="flex flex-col items-center gap-4">
            <canvas ref={canvasRef} className="rounded-xl shadow-2xl border border-[#35D5F2]/20 max-w-full" />
            <div className="flex items-center gap-3 math-panel rounded-xl px-4 py-2 text-xs">
              <button
                type="button"
                disabled={pageNum <= 1}
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                className="p-1 disabled:opacity-40 hover:text-[#35D5F2]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono">
                Page {pageNum} of {numPages}
              </span>
              <button
                type="button"
                disabled={pageNum >= numPages}
                onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                className="p-1 disabled:opacity-40 hover:text-[#35D5F2]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {!loading && !errorMsg && ext === 'txt' && (
          <pre className="w-full max-w-4xl math-card rounded-2xl p-5 text-xs sm:text-sm font-mono whitespace-pre-wrap overflow-x-auto">
            {textContent}
          </pre>
        )}

        {!loading && !errorMsg && ext === 'docx' && docxHtml && (
          <div
            className="w-full max-w-3xl bg-white text-slate-900 rounded-2xl p-6 sm:p-10 shadow-2xl prose max-w-none"
            dangerouslySetInnerHTML={{ __html: docxHtml }}
          />
        )}

        {!loading && !errorMsg && (ext === 'csv' || ext === 'xlsx' || ext === 'xls') && (
          <div className="w-full max-w-5xl math-card rounded-2xl overflow-auto">
            <table className="w-full text-left text-xs font-mono border-collapse">
              <tbody>
                {tableRows.map((row, idx) => (
                  <tr
                    key={idx}
                    className={
                      idx === 0
                        ? 'bg-[#2979FF]/20 font-semibold text-[#35D5F2]'
                        : 'border-t border-[#35D5F2]/10 hover:bg-slate-800/30'
                    }
                  >
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 border-r border-[#35D5F2]/10 whitespace-nowrap">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !errorMsg && ext === 'zip' && (
          <div className="w-full max-w-2xl math-card rounded-2xl p-5 space-y-2">
            <div className="text-xs font-mono text-[#35D5F2] mb-2">
              ARCHIVE CONTENTS ({zipEntries.length} entries)
            </div>
            {zipEntries.map((entry) => (
              <div
                key={entry.name}
                className="flex items-center justify-between text-xs font-mono border-b border-[#35D5F2]/10 py-1.5"
              >
                <span className="truncate">{entry.name}</span>
                <span className="text-slate-400 shrink-0 ml-3">{formatBytes(entry.size)}</span>
              </div>
            ))}
          </div>
        )}

        {!loading && !errorMsg && ext === 'pptx' && (
          <div className="w-full max-w-3xl space-y-3">
            {pptSlides.map((slide, idx) => (
              <div key={idx} className="math-card rounded-2xl p-5">
                <div className="text-xs font-mono text-[#D6B46A] mb-1.5">SLIDE {idx + 1}</div>
                <p className="text-sm text-slate-200 leading-relaxed">{slide}</p>
              </div>
            ))}
          </div>
        )}

        {!loading && !errorMsg && (ext === 'doc' || ext === 'ppt') && (
          <div className="my-auto math-card rounded-2xl p-6 text-center max-w-md space-y-3">
            <FileText className="h-10 w-10 text-[#D6B46A] mx-auto" />
            <div className="font-semibold">Legacy Binary Office Format (.{ext})</div>
            <p className="text-xs text-slate-400">
              Inline browser rendering supports PDF, DOCX, XLSX, CSV, TXT, PPTX, ZIP, and images. Download this .{ext} file to open in your desktop/mobile viewer.
            </p>
            <button
              type="button"
              onClick={() => onDownload(file)}
              className="rounded-xl bg-[#2979FF] px-4 py-2 text-xs font-semibold text-white"
            >
              Download {file.name}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
