import { GoogleGenAI } from '@google/genai';
import type {
  Counterparty,
  DocumentCategory,
  DocumentRecord,
  ExtractedField,
  GraphEntity,
  GraphRelationship,
  InsightCitation,
  TransactionRecord,
} from '../shared/types.ts';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi pada server. Tambahkan API key melalui Settings > Secrets untuk menjalankan ekstraksi AI atau AI Assistant.',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export interface GeminiExtractionOutput {
  category: DocumentCategory;
  categoryConfidence: number;
  ocrText: string;
  documentNumber: string | null;
  fields: Array<{
    fieldName: string;
    label: string;
    rawValue: string;
    normalizedValue: string;
    dataType: 'string' | 'number' | 'date' | 'currency';
    confidence: number;
    pageNumber: number;
  }>;
}

export async function extractDocumentWithGemini(input: {
  mimeType: string;
  base64Data: string;
  fileName: string;
}): Promise<GeminiExtractionOutput> {
  const ai = getGeminiClient();
  const isText = input.mimeType === 'text/plain';

  const contentBlocks = isText
    ? [
        {
          type: 'text' as const,
          text: `Nama file: ${input.fileName}\n\nIsi dokumen:\n${Buffer.from(input.base64Data, 'base64').toString('utf8').slice(0, 20000)}`,
        },
      ]
    : input.mimeType === 'application/pdf'
      ? [
          {
            type: 'document' as const,
            mime_type: 'application/pdf',
            data: input.base64Data,
          },
          {
            type: 'text' as const,
            text: `Ekstrak teks OCR, klasifikasi dokumen, dan field terstruktur dari dokumen "${input.fileName}".`,
          },
        ]
      : [
          {
            type: 'image' as const,
            mime_type: input.mimeType,
            data: input.base64Data,
          },
          {
            type: 'text' as const,
            text: `Ekstrak teks OCR, klasifikasi dokumen, dan field terstruktur dari gambar dokumen "${input.fileName}".`,
          },
        ];

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'Anda adalah mesin document intelligence CORTEX. Lakukan OCR akurat, klasifikasikan ke salah satu kategori (invoice, receipt, purchase_order, payment_proof, supporting_doc), dan ekstrak field kunci (document_number, document_date, counterparty_name, subtotal_amount, tax_amount, total_amount). Jangan mengarang nilai yang tidak terbaca; gunakan confidence jujur antara 0.0 sampai 1.0.',
    input: contentBlocks,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['invoice', 'receipt', 'purchase_order', 'payment_proof', 'supporting_doc'],
          },
          categoryConfidence: { type: 'number' },
          ocrText: { type: 'string' },
          documentNumber: { type: 'string' },
          fields: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                fieldName: { type: 'string' },
                label: { type: 'string' },
                rawValue: { type: 'string' },
                normalizedValue: { type: 'string' },
                dataType: { type: 'string', enum: ['string', 'number', 'date', 'currency'] },
                confidence: { type: 'number' },
                pageNumber: { type: 'integer' },
              },
              required: [
                'fieldName',
                'label',
                'rawValue',
                'normalizedValue',
                'dataType',
                'confidence',
                'pageNumber',
              ],
            },
          },
        },
        required: ['category', 'categoryConfidence', 'ocrText', 'fields'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Model tidak mengembalikan hasil ekstraksi terstruktur.');
  }
  const parsed = JSON.parse(text) as GeminiExtractionOutput;
  return {
    category: parsed.category || 'supporting_doc',
    categoryConfidence: Math.max(0, Math.min(1, Number(parsed.categoryConfidence) || 0.5)),
    ocrText: parsed.ocrText || '',
    documentNumber: parsed.documentNumber || null,
    fields: Array.isArray(parsed.fields) ? parsed.fields : [],
  };
}

export interface GeminiAssistantOutput {
  summary: string;
  recordsUsed: string[];
  citations: InsightCitation[];
  methodNote: string;
  limitations: string;
  status: 'informational' | 'needs_review' | 'verified';
}

export async function queryAssistantWithGemini(input: {
  tenantName: string;
  question: string;
  documents: DocumentRecord[];
  fields: ExtractedField[];
  transactions: TransactionRecord[];
  counterparties: Counterparty[];
  entities: GraphEntity[];
  relationships: GraphRelationship[];
}): Promise<GeminiAssistantOutput> {
  const ai = getGeminiClient();

  const contextPayload = {
    tenant: input.tenantName,
    retrievedAt: new Date().toISOString(),
    documents: input.documents.map((d) => ({
      id: d.id,
      title: d.title,
      documentNumber: d.documentNumber,
      category: d.category,
      status: d.status,
      uploadedAt: d.uploadedAt,
      fields: input.fields
        .filter((f) => f.documentId === d.id)
        .map((f) => ({
          label: f.label,
          value: f.normalizedValue,
          confidence: f.confidence,
          verificationStatus: f.verificationStatus,
        })),
    })),
    transactions: input.transactions.map((t) => ({
      id: t.id,
      referenceCode: t.referenceCode,
      counterpartyName: t.counterpartyName,
      direction: t.direction,
      category: t.category,
      amount: t.amount,
      currency: t.currency,
      date: t.transactionDate,
      status: t.status,
      description: t.description,
    })),
    counterparties: input.counterparties.map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      city: c.city,
    })),
    relationships: input.relationships.map((r) => ({
      id: r.id,
      relationType: r.relationType,
      status: r.status,
      source: input.entities.find((e) => e.id === r.sourceEntityId)?.label ?? r.sourceEntityId,
      target: input.entities.find((e) => e.id === r.targetEntityId)?.label ?? r.targetEntityId,
      provenance: r.provenanceSource,
    })),
  };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: [
      `Anda adalah AI Assistant CORTEX Intelligence Core untuk tenant "${input.tenantName}".`,
      'Jawab HANYA berdasarkan JSON data tenant yang diberikan di bawah. Gunakan Bahasa Indonesia profesional dan ringkas.',
      'WAJIB menyertakan referensi id asli dari documents/transactions/counterparties/relationships pada array citations.',
      'Jangan pernah membuat referensi palsu. Jika bukti tidak cukup, nyatakan secara eksplisit bahwa data tidak mencukupi.',
      'Jangan memberikan perhitungan pajak final atau opini hukum/akuntansi resmi; tekankan status data (draft/needs_review vs verified).',
      'Set status ke "needs_review" apabila jawaban menyertakan data yang belum terverifikasi, atau "informational" apabila seluruh rujukan sudah jelas.',
    ].join(' '),
    input: `Pertanyaan pengguna:\n${input.question}\n\nData tenant terotorisasi:\n${JSON.stringify(contextPayload)}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          recordsUsed: { type: 'array', items: { type: 'string' } },
          citations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: {
                  type: 'string',
                  enum: ['document', 'transaction', 'counterparty', 'relationship'],
                },
                id: { type: 'string' },
                label: { type: 'string' },
                detail: { type: 'string' },
              },
              required: ['type', 'id', 'label', 'detail'],
            },
          },
          methodNote: { type: 'string' },
          limitations: { type: 'string' },
          status: { type: 'string', enum: ['informational', 'needs_review', 'verified'] },
        },
        required: ['summary', 'recordsUsed', 'citations', 'methodNote', 'limitations', 'status'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Model tidak mengembalikan jawaban AI Assistant.');
  }
  const parsed = JSON.parse(text) as GeminiAssistantOutput;

  // Verify every citation ID genuinely exists in caller's tenant scope (no fabricated citations!)
  const validDocIds = new Set(input.documents.map((d) => d.id));
  const validTxIds = new Set(input.transactions.map((t) => t.id));
  const validCpIds = new Set(input.counterparties.map((c) => c.id));
  const validRelIds = new Set(input.relationships.map((r) => r.id));

  const verifiedCitations = (parsed.citations || []).filter((c) => {
    if (c.type === 'document') return validDocIds.has(c.id);
    if (c.type === 'transaction') return validTxIds.has(c.id);
    if (c.type === 'counterparty') return validCpIds.has(c.id);
    if (c.type === 'relationship') return validRelIds.has(c.id);
    return false;
  });

  return {
    summary: parsed.summary || 'Data tidak mencukupi untuk menjawab pertanyaan ini.',
    recordsUsed: Array.isArray(parsed.recordsUsed) ? parsed.recordsUsed : [],
    citations: verifiedCitations,
    methodNote:
      parsed.methodNote ||
      'Retrieval terstruktur berbasis data tenant terotorisasi (store: false).',
    limitations:
      parsed.limitations ||
      'Bukan opini akuntansi, pajak, atau hukum. Selalu tinjau dokumen sumber sebelum keputusan final.',
    status: parsed.status || 'informational',
  };
}
