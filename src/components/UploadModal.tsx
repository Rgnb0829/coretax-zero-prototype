import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Upload, FolderUp, X, FileText, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { validateUploadMeta, formatBytes, parseFolderRelativePath } from '../shared/domain.ts';
import type { FolderRecord, UserRole } from '../shared/types.ts';
import { fileToBase64, runServerExtraction, uploadFileToCloudVault } from '../lib/api.ts';
import {
  createDocumentRecord,
  ensureFolderPath,
  markDocumentFailed,
  saveExtractionResults,
} from '../lib/firestoreRepo.ts';

interface UploadModalProps {
  open: boolean;
  tenantId: string;
  user: FirebaseUser;
  role: UserRole;
  folders: FolderRecord[];
  activeFolderId: string;
  onClose: () => void;
  onUploaded: (lastDocId: string | null, summary: string) => void;
}

interface QueuedFile {
  file: File;
  relativePath: string;
  mimeType: string;
  valid: boolean;
  error?: string;
}

const SAMPLE_TEXT_INVOICE = `INVOICE
Nomor: INV/MKT/2026/12-901
Tanggal: 2026-12-21
Penerbit: PT Mitra Karya Utama
Alamat: Jl. Sudirman Kav. 21, Jakarta
Subtotal: Rp 9.500.000
PPN (11%): Rp 1.045.000
Total Tagihan: Rp 10.545.000
Keterangan: Jasa audit keamanan aplikasi tahap awal.`;

function inferMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.txt')) return 'text/plain';
  return '';
}

export function UploadModal({
  open,
  tenantId,
  user,
  role,
  folders,
  activeFolderId,
  onClose,
  onUploaded,
}: UploadModalProps) {
  const [targetFolderId, setTargetFolderId] = useState<string>(activeFolderId || 'root');
  const [queued, setQueued] = useState<QueuedFile[]>([]);
  const [autoProcess, setAutoProcess] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<string>('');

  if (!open) return null;

  const reset = () => {
    setQueued([]);
    setError(null);
    setSubmitting(false);
    setProgress('');
  };

  const handleClose = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  const ingestFileList = (list: FileList | null) => {
    setError(null);
    if (!list || list.length === 0) return;

    const items: QueuedFile[] = [];
    const maxBatch = 30;
    const filesArr = Array.from(list).slice(0, maxBatch);

    for (const file of filesArr) {
      const mimeType = inferMimeType(file);
      const check = validateUploadMeta({
        fileName: file.name,
        mimeType,
        sizeBytes: file.size,
      });
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      items.push({
        file,
        relativePath: rel,
        mimeType,
        valid: check.ok,
        error: check.error,
      });
    }

    if (list.length > maxBatch) {
      setError(`Maksimal ${maxBatch} file per batch unggah; hanya ${maxBatch} file pertama yang dimasukkan.`);
    }
    setQueued(items);
  };

  const handleLoadSample = () => {
    setError(null);
    const sampleFile = new File([SAMPLE_TEXT_INVOICE], 'INV_MKT_2026_901.txt', {
      type: 'text/plain',
    });
    setQueued([
      {
        file: sampleFile,
        relativePath: 'Sampel-Invoice/INV_MKT_2026_901.txt',
        mimeType: 'text/plain',
        valid: true,
      },
    ]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validFiles = queued.filter((q) => q.valid);
    if (validFiles.length === 0) {
      setError('Pilih minimal satu file atau folder valid (PDF, PNG, JPG, WEBP, atau TXT).');
      return;
    }

    setSubmitting(true);
    setError(null);

    const baseFolder = folders.find((f) => f.id === targetFolderId) || null;
    const workingFolders = [...folders];
    let uploadedCount = 0;
    let lastDocId: string | null = null;
    let lastError: string | null = null;

    try {
      for (let i = 0; i < validFiles.length; i += 1) {
        const item = validFiles[i];
        setProgress(`Mengunggah ${i + 1}/${validFiles.length}: ${item.file.name}...`);

        const parsed = parseFolderRelativePath(item.relativePath);
        let destinationFolderId = baseFolder?.id || 'root';
        if (parsed.folderSegments.length > 0) {
          const ensured = await ensureFolderPath(
            tenantId,
            user,
            role,
            item.relativePath,
            workingFolders,
            baseFolder,
          );
          destinationFolderId = ensured.folderId;
          workingFolders.push(...ensured.createdFolders);
        }

        const b64 = await fileToBase64(item.file);
        const vaultRes = await uploadFileToCloudVault({
          tenantId,
          folderId: destinationFolderId,
          fileName: parsed.fileName,
          mimeType: item.mimeType,
          base64Data: b64,
        });

        const docTitle = parsed.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        const docRecord = await createDocumentRecord(tenantId, user, role, {
          folderId: destinationFolderId,
          relativePath: parsed.normalizedRelativePath,
          title: docTitle,
          originalFileName: vaultRes.sanitizedName,
          mimeType: item.mimeType,
          sizeBytes: vaultRes.sizeBytes,
          storageKey: vaultRes.storageKey,
          sourceLabel: 'Cloud Server Vault',
          ocrText: vaultRes.ocrTextPreview || undefined,
          status: autoProcess ? 'processing' : 'uploaded',
        });

        uploadedCount += 1;
        lastDocId = docRecord.id;

        if (autoProcess) {
          setProgress(`Ekstraksi AI ${i + 1}/${validFiles.length}: ${item.file.name}...`);
          try {
            const extraction = await runServerExtraction({
              tenantId,
              storageKey: vaultRes.storageKey,
              mimeType: item.mimeType,
              fileName: vaultRes.sanitizedName,
              ocrText: vaultRes.ocrTextPreview,
            });
            await saveExtractionResults(tenantId, user, role, docRecord.id, extraction);
          } catch (aiErr) {
            const msg = aiErr instanceof Error ? aiErr.message : 'Ekstraksi AI gagal.';
            await markDocumentFailed(tenantId, docRecord.id, msg);
            lastError = msg;
          }
        }
      }

      const summary =
        uploadedCount === 1
          ? lastError
            ? `1 file tersimpan di cloud server (ekstraksi AI perlu dicoba ulang: ${lastError}).`
            : '1 dokumen berhasil disimpan ke Cloud Server Vault.'
          : `${uploadedCount} dokumen berhasil diunggah ke Cloud Server Vault${lastError ? ' (sebagian ekstraksi AI perlu retry)' : ''}.`;

      reset();
      onUploaded(validFiles.length === 1 ? lastDocId : null, summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unggah ke Cloud Server Vault gagal.');
      setSubmitting(false);
      setProgress('');
    }
  };

  const validCount = queued.filter((q) => q.valid).length;
  const folderInputProps = {
    webkitdirectory: '',
    directory: '',
  } as Record<string, string>;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-dialog-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-[#e2e6ec] bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#e2e6ec] px-6 py-4">
          <div>
            <h2 id="upload-dialog-title" className="text-base font-semibold text-[#111827] font-[Plus_Jakarta_Sans]">
              Unggah File atau Folder ke Cloud Server
            </h2>
            <p className="text-xs text-[#6b7280] mt-0.5">
              Struktur subfolder dicatat di Firestore, file biner disimpan aman di Cloud Server Vault.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup dialog unggah"
            className="rounded p-1 text-[#6b7280] hover:bg-[#f3f4f6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label htmlFor="target-folder" className="block text-xs font-medium text-[#374151] mb-1.5">
              Folder Tujuan Dasar
            </label>
            <select
              id="target-folder"
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              className="w-full rounded-lg border border-[#d1d5db] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#1d3557] focus:outline-none"
            >
              <option value="root">/ (Root Cloud Vault)</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#cbd5e1] bg-[#f8fafc] px-4 py-5 text-center cursor-pointer hover:border-[#1d3557] transition-colors">
              <Upload className="h-5 w-5 text-[#1d3557] mb-1.5" />
              <span className="text-xs font-semibold text-[#111827]">Pilih File (Multi)</span>
              <span className="text-[11px] text-[#6b7280] mt-0.5">PDF, PNG, JPG, WEBP, TXT</span>
              <input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                onChange={(e: ChangeEvent<HTMLInputElement>) => ingestFileList(e.target.files)}
                className="sr-only"
              />
            </label>

            <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#93c5fd] bg-[#eff6ff] px-4 py-5 text-center cursor-pointer hover:border-[#1d3557] transition-colors">
              <FolderUp className="h-5 w-5 text-[#1d3557] mb-1.5" />
              <span className="text-xs font-semibold text-[#111827]">Unggah Folder Lengkap</span>
              <span className="text-[11px] text-[#4b5563] mt-0.5">Pertahankan hirarki subfolder</span>
              <input
                type="file"
                multiple
                {...folderInputProps}
                onChange={(e: ChangeEvent<HTMLInputElement>) => ingestFileList(e.target.files)}
                className="sr-only"
              />
            </label>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-[#6b7280]">Maksimal 10 MB/file, 30 file per unggahan.</span>
            <button
              type="button"
              onClick={handleLoadSample}
              className="font-medium text-[#1d3557] hover:underline whitespace-nowrap cursor-pointer"
            >
              Coba dengan sampel folder
            </button>
          </div>

          {queued.length > 0 && (
            <div className="max-h-44 overflow-y-auto rounded-lg border border-[#e2e6ec] divide-y divide-[#e2e6ec] bg-[#fafbfc]">
              {queued.map((q, idx) => (
                <div key={`${q.relativePath}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {q.valid ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#0f766e] shrink-0" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 text-[#b91c1c] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] text-[#111827] truncate">{q.relativePath}</p>
                      {!q.valid && <p className="text-[10.5px] text-[#b91c1c]">{q.error}</p>}
                    </div>
                  </div>
                  <span className="font-mono text-[10.5px] text-[#6b7280] shrink-0">
                    {formatBytes(q.file.size)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <label className="flex items-start gap-2.5 text-xs text-[#4b5563] cursor-pointer">
            <input
              type="checkbox"
              checked={autoProcess}
              onChange={(e) => setAutoProcess(e.target.checked)}
              className="mt-0.5 rounded border-[#cbd5e1]"
            />
            <span>
              Jalankan OCR &amp; ekstraksi AI otomatis setelah file tersimpan di cloud server. Hasil disimpan sebagai{' '}
              <strong className="text-[#111827]">draft / perlu tinjau</strong> sampai diverifikasi manusia.
            </span>
          </label>

          {progress && (
            <div className="flex items-center gap-2 text-xs text-[#1d3557] bg-[#eff6ff] border border-[#bfdbfe] rounded-lg px-3 py-2">
              <FileText className="h-4 w-4 shrink-0" />
              <span className="truncate">{progress}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-[#fef2f2] px-3 py-2.5 text-xs text-[#b91c1c]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e2e6ec]">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-[#374151] rounded-lg border border-[#d1d5db] hover:bg-[#f9fafb] whitespace-nowrap cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || validCount === 0}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1d3557] hover:bg-[#162842] rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {submitting ? 'Memproses...' : `Unggah ${validCount > 0 ? validCount : ''} File ke Cloud`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
