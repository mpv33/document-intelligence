import type { ProcessingStatus } from '../types';

const STATUS_META: Record<ProcessingStatus, { label: string; tag: string; dot: string }> = {
  queued: { label: 'Queued', tag: 'bg-notion-gray-bg text-notion-gray-fg', dot: 'bg-ink-ghost' },
  processing: { label: 'Processing', tag: 'bg-notion-blue-bg text-notion-blue-fg', dot: 'bg-brand animate-pulse' },
  completed: { label: 'Completed', tag: 'bg-notion-green-bg text-notion-green-fg', dot: 'bg-notion-green-fg' },
  partial: { label: 'Partial', tag: 'bg-notion-yellow-bg text-notion-yellow-fg', dot: 'bg-notion-yellow-fg' },
  failed: { label: 'Failed', tag: 'bg-notion-red-bg text-notion-red-fg', dot: 'bg-notion-red-fg' },
};

export function StatusTag({ status }: { status: ProcessingStatus }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[13px] font-medium ${meta.tag}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function StatusDot({ status }: { status: ProcessingStatus }) {
  return <span title={STATUS_META[status].label} className={`h-2 w-2 shrink-0 rounded-full ${STATUS_META[status].dot}`} />;
}

export function isPending(status: ProcessingStatus): boolean {
  return status === 'queued' || status === 'processing';
}
