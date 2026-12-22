import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  XCircle,
} from 'lucide-react';
import { DOCUMENT_STATUS_META, classifyConfidence } from '../shared/domain';
import type { DocumentStatus, FieldVerificationStatus, TransactionStatus } from '../shared/types';

export function DocumentStatusLabel({ status }: { status: DocumentStatus }) {
  const meta = DOCUMENT_STATUS_META[status];
  const colorClass =
    meta.tone === 'ok'
      ? 'text-[var(--color-status-ok)]'
      : meta.tone === 'warn'
        ? 'text-[var(--color-status-warn)]'
        : meta.tone === 'err'
          ? 'text-[var(--color-status-err)]'
          : meta.tone === 'info'
            ? 'text-[var(--color-status-info)]'
            : 'text-[var(--color-ink-muted)]';

  const Icon =
    status === 'verified'
      ? CheckCircle2
      : status === 'needs_review' || status === 'extracted'
        ? AlertTriangle
        : status === 'failed'
          ? XCircle
          : status === 'processing'
            ? Loader2
            : status === 'archived'
              ? Archive
              : status === 'queued'
                ? Clock
                : FileText;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${colorClass}`}>
      <Icon className={`h-3.5 w-3.5 shrink-0 ${status === 'processing' ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function TransactionStatusLabel({ status }: { status: TransactionStatus }) {
  const map: Record<TransactionStatus, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
    verified: { label: 'Terverifikasi', cls: 'text-[var(--color-status-ok)]', Icon: CheckCircle2 },
    matched: { label: 'Cocok / Tertaut', cls: 'text-[var(--color-status-info)]', Icon: CheckCircle2 },
    in_review: { label: 'Ditinjau', cls: 'text-[var(--color-status-warn)]', Icon: AlertTriangle },
    draft: { label: 'Draft', cls: 'text-[var(--color-ink-muted)]', Icon: Clock },
  };
  const info = map[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${info.cls}`}>
      <info.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{info.label}</span>
    </span>
  );
}

export function FieldStatusLabel({ status }: { status: FieldVerificationStatus }) {
  const map: Record<FieldVerificationStatus, { label: string; cls: string }> = {
    verified: { label: 'Disetujui', cls: 'text-[var(--color-status-ok)]' },
    corrected: { label: 'Dikoreksi', cls: 'text-[var(--color-status-info)]' },
    needs_review: { label: 'Perlu Tinjau', cls: 'text-[var(--color-status-warn)]' },
    unverified: { label: 'Draft AI', cls: 'text-[var(--color-ink-muted)]' },
  };
  const info = map[status];
  return (
    <span className={`text-xs font-medium whitespace-nowrap ${info.cls}`}>
      {info.label}
    </span>
  );
}

export function ConfidenceText({ score }: { score: number }) {
  const band = classifyConfidence(score);
  const cls =
    band.level === 'high'
      ? 'text-[var(--color-status-ok)]'
      : band.level === 'medium'
        ? 'text-[var(--color-status-warn)]'
        : 'text-[var(--color-status-err)]';

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs tabular-nums whitespace-nowrap ${cls}`}>
      <span className="font-mono font-medium">{band.percentText}</span>
      <span className="text-[var(--color-ink-muted)]">·</span>
      <span className="font-medium">{band.label}</span>
    </span>
  );
}
