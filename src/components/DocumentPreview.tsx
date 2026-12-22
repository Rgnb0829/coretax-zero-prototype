import { useEffect, useState } from 'react';
import { FileText, AlertCircle } from 'lucide-react';
import type { DocumentRecord, ExtractedField } from '../shared/types.ts';
import { fetchVaultFileBlob } from '../lib/api.ts';

interface DocumentPreviewProps {
  document: DocumentRecord;
  fields: ExtractedField[];
  selectedFieldId: string | null;
}

export function DocumentPreview({ document, fields, selectedFieldId }: DocumentPreviewProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setBlobUrl(null);
    setLoadError(null);

    if (document.storageKey && document.mimeType !== 'text/plain') {
      fetchVaultFileBlob(document.storageKey)
        .then((blob) => {
          if (!active) return;
          objectUrl = URL.createObjectURL(blob);
          setBlobUrl(objectUrl);
        })
        .catch((err: unknown) => {
          if (active) {
            setLoadError(err instanceof Error ? err.message : 'Gagal memuat pratinjau dari cloud server.');
          }
        });
    }

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document.id, document.storageKey, document.mimeType]);

  const selectedField = fields.find((f) => f.id === selectedFieldId) || null;

  if (document.storageKey && document.mimeType !== 'text/plain') {
    if (loadError) {
      return (
        <div className="flex flex-col items-center justify-center h-96 rounded-xl border border-[#e2e6ec] bg-[#f8fafc] p-6 text-center">
          <AlertCircle className="h-8 w-8 text-[#b91c1c] mb-2" />
          <p className="text-sm text-[#111827] font-medium">{loadError}</p>
        </div>
      );
    }
    if (!blobUrl) {
      return (
        <div className="h-96 rounded-xl border border-[#e2e6ec] bg-[#f3f4f6] animate-pulse" />
      );
    }
    if (document.mimeType === 'application/pdf') {
      return (
        <iframe
          title={`Pratinjau ${document.title}`}
          src={blobUrl}
          className="w-full h-[540px] rounded-xl border border-[#e2e6ec] bg-white"
        />
      );
    }
    return (
      <div className="relative rounded-xl border border-[#e2e6ec] bg-white overflow-hidden">
        <img
          src={blobUrl}
          alt={document.title}
          className="w-full h-auto max-h-[540px] object-contain"
        />
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#e2e6ec] bg-white p-6">
      <div className="flex items-center justify-between border-b border-[#e2e6ec] pb-3 mb-4 gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-medium text-[#374151] min-w-0 truncate">
          <FileText className="h-4 w-4 shrink-0 text-[#1d3557]" />
          <span className="truncate">{document.relativePath || document.originalFileName}</span>
        </span>
        <span className="font-mono text-[11px] text-[#6b7280] shrink-0">
          {selectedField ? `Menyoroti: ${selectedField.label}` : 'Halaman 1'}
        </span>
      </div>
      <pre className="whitespace-pre-wrap font-[IBM_Plex_Mono] text-xs leading-relaxed text-[#111827]">
        {document.ocrText || 'Teks OCR belum tersedia. Jalankan ekstraksi AI untuk membaca dokumen ini.'}
      </pre>
    </div>
  );
}
