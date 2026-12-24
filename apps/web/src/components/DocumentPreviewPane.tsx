import { useEffect, useState } from 'react';
import { originalFileUrl } from '../api';
import { EyeIcon } from './icons';
import type { DocumentRecord, NormalizedDocument } from '../types';

export function DocumentPreviewPane({
  document,
  result,
  available,
  targetPage,
  expanded,
  onCollapse,
}: {
  document: DocumentRecord;
  result?: NormalizedDocument;
  available?: boolean;
  targetPage?: number;
  expanded?: boolean;
  onCollapse?: () => void;
}) {
  const [pageIndex, setPageIndex] = useState(0);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');

  const pageCount = Math.max(result?.pages.length ?? 1, 1);

  useEffect(() => {
    if (targetPage && targetPage >= 1 && targetPage <= pageCount) {
      setPageIndex(targetPage - 1);
    }
  }, [targetPage, pageCount]);

  const safePageIndex = Math.min(pageIndex, pageCount - 1);
  const activePage = result?.pages[safePageIndex];
  const isPdf = document.mimeType === 'application/pdf';
  const isImage = document.mimeType.startsWith('image/');

  function adjustZoom(delta: number) {
    setZoom((z) => {
      const base = z === 'fit' ? 100 : z;
      return Math.min(150, Math.max(60, base + delta));
    });
  }

  const pdfHash =
    zoom === 'fit'
      ? `page=${safePageIndex + 1}&view=FitH&zoom=page-width`
      : `page=${safePageIndex + 1}&zoom=${zoom}`;
  const boxWidth = zoom === 'fit' ? '100%' : `${zoom}%`;

  return (
    <aside
      className={`flex min-h-[420px] flex-col overflow-hidden rounded-md border border-surface-line bg-white shadow-sm lg:h-full lg:min-h-0 ${
        expanded ? 'lg:flex-1' : 'lg:w-[40%] lg:shrink-0'
      }`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-surface-line px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-2 text-[14px] font-semibold text-ink-strong">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-notion-blue-bg text-notion-blue-fg">
              <EyeIcon className="h-4 w-4" />
            </span>
            Preview
          </span>
          {onCollapse ? (
            <button
              type="button"
              onClick={onCollapse}
              title="Collapse preview"
              aria-label="Collapse preview"
              className="inline-flex items-center gap-1 rounded-md border border-surface-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-strong shadow-sm transition hover:bg-surface-soft"
            >
              ‹ Hide
            </button>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[13px] text-ink-muted">
          <span className="whitespace-nowrap text-[12.5px]">
            Page {safePageIndex + 1} of {pageCount}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              disabled={safePageIndex === 0}
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-surface-line bg-white text-ink-muted hover:bg-surface-sidebar disabled:opacity-40"
              aria-label="Previous page"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => setPageIndex((p) => Math.min(pageCount - 1, p + 1))}
              disabled={safePageIndex >= pageCount - 1}
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-surface-line bg-white text-ink-muted hover:bg-surface-sidebar disabled:opacity-40"
              aria-label="Next page"
            >
              ›
            </button>
          </div>
          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={() => adjustZoom(-10)}
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-surface-line bg-white text-ink-muted hover:bg-surface-sidebar"
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setZoom('fit')}
              title="Reset to fit width"
              className="w-10 rounded px-1 py-0.5 text-center font-mono text-[12.5px] hover:bg-surface-sidebar"
            >
              {zoom === 'fit' ? 'Fit' : `${zoom}%`}
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(10)}
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-surface-line bg-white text-ink-muted hover:bg-surface-sidebar"
              aria-label="Zoom in"
            >
              +
            </button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-white">
        {available && isPdf ? (
          <iframe
            key={`${document.id}-${pdfHash}`}
            title={document.filename}
            src={`${originalFileUrl(document.id)}#${pdfHash}`}
            className="block h-full min-h-[480px] w-full border-0"
          />
        ) : available && isImage ? (
          <div className="flex justify-center">
            <div className="overflow-hidden bg-white" style={{ width: boxWidth }}>
              <img src={originalFileUrl(document.id)} alt={document.filename} className="block h-auto w-full object-contain" />
            </div>
          </div>
        ) : (
          <div
            className="mx-auto min-h-[480px] bg-white p-5"
            style={{ width: boxWidth, maxWidth: '100%' }}
          >
            {activePage ? (
              <div className="space-y-3 text-[13px] leading-6 text-ink">
                {activePage.text ? (
                  <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-6 text-ink">{activePage.text}</pre>
                ) : (
                  <p className="text-[13px] text-ink-faint">No text extracted on this page.</p>
                )}
              </div>
            ) : (
              <p className="text-[13px] text-ink-faint">Document preview will appear here once processing finishes.</p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
