# CORTEX --- Developer Product & Engineering Reference

**Dokumen Acuan Pengembangan Produk \| Versi 0.1 \| 22 Desember 2026**

> **Status dokumen:** Baseline konseptual untuk product discovery,
> arsitektur, dan pengembangan MVP.\
> **Nama produk:** CORTEX (nama kerja; belum merupakan keputusan merek
> final).\
> **Kategori:** Modular Intelligent Business, Accounting & Tax SaaS.\
> **Fokus R&D tahap pertama:** CORTEX Intelligence Core.

------------------------------------------------------------------------

## 0. Cara Menggunakan Dokumen Ini

Dokumen ini menjadi acuan bersama bagi product owner, developer,
software architect, AI/ML engineer, UI/UX designer, QA, dan peneliti.

Prinsip penggunaan:

1.  Ketentuan berstatus **MUST** wajib dipenuhi untuk implementasi yang
    dinyatakan sesuai baseline.
2.  Ketentuan **SHOULD** merupakan rekomendasi kuat dan hanya boleh
    dikesampingkan dengan alasan teknis yang terdokumentasi.
3.  Ketentuan **MAY** merupakan opsi yang dapat dipilih berdasarkan
    kebutuhan.
4.  Hal yang belum diputuskan ditandai **TBD** dan tidak boleh dianggap
    sebagai keputusan final.
5.  Jangan mengembangkan fitur di luar ruang lingkup MVP tanpa
    persetujuan product owner.
6.  Perubahan arsitektur, model data, alur AI, atau batas modul harus
    dicatat dalam Architecture Decision Record (ADR).

Dokumen ini adalah acuan produk dan engineering, bukan pendapat hukum,
panduan pelaporan pajak resmi, atau jaminan bahwa seluruh fitur telah
memenuhi ketentuan regulator.

## 1. Visi Produk

### 1.1 Pernyataan visi

CORTEX adalah platform SaaS modular yang mengintegrasikan pemahaman
dokumen, pengelolaan transaksi, akuntansi, perpajakan, kepatuhan,
analitik, dan prediksi bisnis dalam satu ekosistem informasi yang saling
terhubung, dapat ditelusuri, dan dapat dikonfigurasi sesuai kebutuhan
organisasi.

CORTEX tidak boleh diposisikan hanya sebagai aplikasi OCR, chatbot,
software pembukuan, atau kalkulator pajak. Nilai utamanya adalah
mengubah dokumen dan data bisnis yang tersebar menjadi informasi
terstruktur, relasi yang bermakna, serta insight yang memiliki sumber
dan dapat diperiksa.

### 1.2 Prinsip produk

-   **Document-to-decision:** informasi harus dapat ditelusuri dari
    insight kembali ke transaksi dan dokumen sumber.
-   **Human-in-the-loop:** hasil ekstraksi, klasifikasi, pencocokan, dan
    rekomendasi berisiko harus dapat ditinjau manusia.
-   **Explainability:** insight harus menyertakan alasan, sumber data,
    waktu pemrosesan, dan batasan.
-   **Modular by design:** modul dapat diaktifkan sesuai paket dan
    kebutuhan tenant.
-   **One platform, shared foundation:** modul memakai identitas,
    tenant, otorisasi, audit, dan data foundation yang konsisten.
-   **Evidence before automation:** otomatisasi tidak boleh mendahului
    validasi data dan aturan.
-   **Tenant isolation:** data satu organisasi tidak boleh dapat diakses
    organisasi lain.
-   **Regulatory versioning:** aturan bisnis dan pajak harus memiliki
    sumber, yurisdiksi, tanggal berlaku, serta versi.
-   **No fabricated certainty:** sistem harus menyatakan data tidak
    cukup atau hasil perlu diperiksa jika bukti tidak memadai.

### 1.3 Target pengguna

CORTEX dirancang untuk melayani:

  -----------------------------------------------------------------------
  Segmen                              Kebutuhan potensial
  ----------------------------------- -----------------------------------
  UMKM                                Dokumen, transaksi, pencatatan,
                                      ringkasan bisnis

  Akuntan                             Ekstraksi, klasifikasi,
                                      rekonsiliasi, pelacakan bukti

  Konsultan pajak                     Workspace klien, dokumentasi,
                                      analisis dan pemeriksaan

  Perusahaan                          Kontrol dokumen, transaksi,
                                      keuangan, risiko

  Holding company                     Multi-entity, konsolidasi,
                                      intercompany

  Direksi/komisaris                   Ringkasan kinerja, risiko,
                                      proyeksi, decision support
  -----------------------------------------------------------------------

Arsitektur harus memungkinkan seluruh segmen tersebut, tetapi validasi
MVP dilakukan pada kelompok pengguna yang dipilih melalui product
discovery. Jangan mengasumsikan semua segmen harus menjadi pengguna
pilot pertama.

## 2. Visi Produk dan Batas Tahapan

### 2.1 Visi jangka panjang

Platform CORTEX dapat berkembang menjadi modul-modul berikut:

  -----------------------------------------------------------------------
  Kode                    Modul                   Tanggung jawab
  ----------------------- ----------------------- -----------------------
  M01                     CORTEX Docs             Document management,
                                                  OCR, document
                                                  understanding

  M02                     CORTEX Flow             Workflow dan
                                                  transaction management

  M03                     CORTEX Books            Accounting, ledger,
                                                  reconciliation

  M04                     CORTEX Tax              Tax data, rule engine,
                                                  tax analysis/simulation

  M05                     CORTEX Graph            Entity relationship dan
                                                  business knowledge
                                                  graph

  M06                     CORTEX Sentinel         Compliance monitoring
                                                  dan risk detection

  M07                     CORTEX Oracle           Forecasting dan
                                                  business intelligence

  M08                     CORTEX Simul8           Business scenario dan
                                                  sensitivity simulation

  M09                     CORTEX Interco          Multi-entity dan
                                                  intercompany management

  M10                     CORTEX Counsel          AI copilot dan
                                                  regulatory intelligence
  -----------------------------------------------------------------------

Nama dan pembagian modul merupakan rancangan awal dan dapat
disempurnakan setelah validasi kebutuhan.

### 2.2 Ruang lingkup MVP 1.0 --- CORTEX Intelligence Core

**Tujuan MVP:** membuktikan alur dokumen-ke-informasi-ke-insight yang
dapat ditelusuri.

Fitur yang termasuk:

1.  Workspace organisasi dan autentikasi dasar.
2.  Manajemen dokumen dan unggah file.
3.  OCR dan ekstraksi field terstruktur.
4.  Klasifikasi dokumen.
5.  Tampilan verifikasi manusia dan koreksi hasil ekstraksi.
6.  Pembuatan serta pengelolaan transaksi dasar.
7.  Pencocokan dokumen dengan transaksi.
8.  Relasi dasar antarperusahaan, pihak lawan transaksi, dokumen, dan
    transaksi.
9.  AI assistant berbasis data tenant yang diizinkan.
10. Dashboard ringkasan dokumen dan transaksi.
11. Audit log dan status pemrosesan.
12. Pengaturan role dan akses dasar.

### 2.3 Tidak termasuk MVP 1.0

Fitur berikut merupakan roadmap, bukan persyaratan MVP:

-   Pembukuan double-entry penuh dan general ledger produksi.
-   Perhitungan atau pelaporan pajak otomatis yang siap digunakan
    sebagai keputusan final.
-   Integrasi langsung dengan sistem DJP atau layanan pemerintah tanpa
    kajian akses dan otorisasi.
-   Prediksi pajak/keuangan untuk penggunaan produksi.
-   Konsolidasi holding dan intercompany lengkap.
-   Transfer pricing automation.
-   Autonomous agent yang melakukan tindakan finansial/perpajakan tanpa
    persetujuan.
-   Pelaporan regulator otomatis.
-   Mobile application native.
-   Microservices penuh.

## 3. Problem Statement dan Sasaran

### 3.1 Masalah yang hendak ditangani

Informasi bisnis sering tersebar dalam PDF, gambar, spreadsheet,
aplikasi transaksi, dan sistem pencatatan. Proses mengekstrak,
memeriksa, menghubungkan, serta menganalisis informasi tersebut dapat
membutuhkan pekerjaan manual dan menghasilkan keterlambatan atau
ketidaksesuaian.

CORTEX meneliti apakah integrasi document intelligence, transaction
mapping, knowledge graph, dan AI yang dapat ditelusuri dapat
meningkatkan efisiensi pemrosesan serta keterhubungan informasi.

### 3.2 Sasaran MVP

-   Mengubah dokumen yang didukung menjadi kandidat data terstruktur.
-   Menyediakan confidence dan status verifikasi untuk hasil AI.
-   Memungkinkan pengguna mengoreksi dan menyetujui hasil ekstraksi.
-   Menghubungkan dokumen dengan transaksi dan pihak terkait.
-   Menyajikan insight berbasis data tenant yang memiliki referensi
    sumber.
-   Menyediakan kontrol akses, isolasi tenant, dan audit trail.

### 3.3 Bukan sasaran

CORTEX tidak boleh mengklaim bahwa hasil AI otomatis benar, menggantikan
akuntan/konsultan pajak, menjamin kepatuhan, atau menetapkan adanya
pelanggaran hanya dari skor risiko.

## 4. Arsitektur Sistem

### 4.1 Prinsip arsitektur

Untuk tahap awal, gunakan **Modular Monolith** dengan pemisahan domain
yang tegas dan layanan AI sebagai komponen terpisah bila diperlukan.
Pendekatan ini mengurangi kompleksitas deployment dan menjaga
konsistensi transaksi sambil mempertahankan batas modul.

Microservices dapat dipertimbangkan kemudian berdasarkan bukti kebutuhan
skalabilitas, independensi deployment, atau beban kerja.

### 4.2 Lapisan arsitektur

1.  **Presentation layer:** web app, workspace, admin, dashboard.
2.  **Platform core:** authentication, tenant, RBAC, subscription,
    module entitlement, workflow, notification, audit.
3.  **Application modules:** Docs, Flow, Books, Tax, Graph, Sentinel,
    Oracle, Simul8, Interco, Counsel.
4.  **Intelligence layer:** OCR, document extraction, classification,
    entity resolution, rules, LLM orchestration, anomaly detection,
    forecasting.
5.  **Data layer:** relational database, object storage, vector search,
    graph store bila dibutuhkan, cache/queue.
6.  **Integration layer:** API dan konektor eksternal dengan izin, rate
    limit, dan pencatatan.

### 4.3 Alur data utama MVP

1.  User mengunggah dokumen ke tenant aktif.
2.  Backend memvalidasi ukuran, MIME type, ekstensi, malware policy, dan
    hak akses.
3.  File disimpan di object storage; metadata dicatat di database.
4.  Job pemrosesan dibuat secara asynchronous.
5.  OCR menghasilkan teks dan koordinat/halaman bila tersedia.
6.  Document classifier mengusulkan jenis dokumen.
7.  Extraction pipeline menghasilkan field, nilai, confidence, dan
    referensi halaman/bounding region bila tersedia.
8.  Sistem menyimpan hasil sebagai **draft/unverified**.
9.  Pengguna memeriksa, mengoreksi, dan menyetujui hasil.
10. Data yang disetujui dapat digunakan untuk membuat atau mencocokkan
    transaksi.
11. Entity/relationship mapping diperbarui.
12. AI assistant hanya dapat menjawab menggunakan data yang diizinkan
    dan menyertakan referensi sumber.
13. Semua perubahan penting dicatat di audit log.

### 4.4 Rekomendasi technology stack

Stack ini merupakan rekomendasi awal, bukan ketergantungan wajib.
Keputusan final harus mempertimbangkan keahlian tim, biaya, performa,
lisensi, dan hasil PoC.

  Area                        Kandidat
  --------------------------- -----------------------------------------------------
  Frontend                    Next.js, React, TypeScript
  Core backend                NestJS atau FastAPI
  AI services                 Python, FastAPI
  Relational database         PostgreSQL
  Vector search               pgvector pada tahap awal
  Graph database              Neo4j bila kebutuhan graph terbukti
  OCR                         PaddleOCR atau layanan OCR terkelola
  Image/document processing   Python, OpenCV
  LLM                         Model API atau model open-weight melalui adapter
  Background jobs             Redis + worker atau antrean setara
  Object storage              S3-compatible storage
  Analytics                   Python, Pandas; model forecasting sesuai eksperimen
  Deployment                  Docker
  Observability               OpenTelemetry dan stack logging/metrics

**Catatan:** jangan menambahkan database graph, vector database
terpisah, message broker, atau microservices hanya karena tersedia.
Mulai dari komponen paling sederhana yang memenuhi kebutuhan terukur.

## 5. Batas Domain dan Modul

### 5.1 Platform Core

Bertanggung jawab atas: - Tenant dan organisasi. - User, role,
permission. - Login, session, dan keamanan akun. - Subscription dan
module entitlement. - Audit log. - Notification. - Feature flags. -
Konfigurasi organisasi.

### 5.2 CORTEX Docs

Bertanggung jawab atas: - Upload dan penyimpanan dokumen. - Metadata dan
versi dokumen. - OCR. - Klasifikasi. - Ekstraksi field. - Status
verifikasi. - Penelusuran sumber field.

### 5.3 CORTEX Flow

Bertanggung jawab atas: - Data transaksi dasar. -
Counterparty/vendor/customer. - Hubungan transaksi dengan dokumen. -
Status review. - Matching dan duplikasi dasar.

### 5.4 CORTEX Graph

Bertanggung jawab atas: - Entitas bisnis. - Relasi antarentitas. -
Penelusuran hubungan. - Provenance relasi. - Sinkronisasi relasi dari
data sumber.

### 5.5 AI Assistant

Bertanggung jawab atas: - Pertanyaan bahasa alami. - Retrieval data yang
diotorisasi. - Ringkasan dokumen dan transaksi. - Penjelasan insight. -
Referensi sumber dan batasan jawaban.

AI assistant bukan otoritas final untuk keputusan akuntansi, pajak,
hukum, atau finansial.

## 6. Persyaratan Fungsional MVP

  -----------------------------------------------------------------------
  ID                                  Persyaratan
  ----------------------------------- -----------------------------------
  FR-001                              Sistem MUST memungkinkan pengguna
                                      terautentikasi mengakses tenant
                                      sesuai keanggotaannya.

  FR-002                              Sistem MUST menyediakan upload
                                      dokumen dengan validasi tipe,
                                      ukuran, dan akses.

  FR-003                              Sistem MUST menyimpan metadata
                                      dokumen dan lokasi file secara
                                      aman.

  FR-004                              Sistem MUST memproses dokumen
                                      secara asynchronous.

  FR-005                              Sistem MUST menampilkan status
                                      pemrosesan dokumen.

  FR-006                              Sistem MUST mengekstrak teks dari
                                      format dokumen yang didukung.

  FR-007                              Sistem MUST mengklasifikasikan
                                      dokumen ke kategori yang
                                      dikonfigurasi.

  FR-008                              Sistem MUST menyimpan hasil
                                      ekstraksi sebagai data yang belum
                                      terverifikasi.

  FR-009                              Sistem MUST menampilkan confidence
                                      atau indikator ketidakpastian hasil
                                      AI.

  FR-010                              Sistem MUST memungkinkan pengguna
                                      berwenang mengoreksi dan menyetujui
                                      hasil ekstraksi.

  FR-011                              Sistem MUST menyimpan histori
                                      koreksi dan identitas pelaku.

  FR-012                              Sistem MUST memungkinkan pembuatan
                                      transaksi dasar.

  FR-013                              Sistem MUST memungkinkan dokumen
                                      dihubungkan dengan transaksi.

  FR-014                              Sistem SHOULD mendeteksi kandidat
                                      dokumen/transaksi duplikat.

  FR-015                              Sistem MUST menyimpan pihak
                                      terkait/counterparty.

  FR-016                              Sistem MUST menyediakan relasi
                                      dasar antarobjek bisnis.

  FR-017                              Sistem MUST menyediakan pencarian
                                      dokumen dan transaksi dalam tenant.

  FR-018                              Sistem MUST menyediakan dashboard
                                      ringkasan.

  FR-019                              Sistem MUST membatasi AI assistant
                                      pada data yang dapat diakses
                                      pengguna.

  FR-020                              Jawaban AI yang menyatakan fakta
                                      dari data tenant MUST menyertakan
                                      referensi sumber bila tersedia.

  FR-021                              Sistem MUST menyediakan audit log
                                      untuk aktivitas penting.

  FR-022                              Sistem MUST mendukung aktivasi
                                      modul berdasarkan entitlement
                                      tenant.

  FR-023                              Sistem MUST menangani kegagalan job
                                      dan menyediakan mekanisme retry
                                      yang aman.

  FR-024                              Sistem MUST menyediakan ekspor data
                                      yang diizinkan sesuai role.
  -----------------------------------------------------------------------

## 7. Persyaratan Nonfungsional

  -----------------------------------------------------------------------
  ID                                  Persyaratan
  ----------------------------------- -----------------------------------
  NFR-001                             Isolasi data tenant MUST diterapkan
                                      di backend, bukan hanya melalui
                                      filter UI.

  NFR-002                             Semua endpoint MUST memvalidasi
                                      autentikasi dan otorisasi.

  NFR-003                             File dan data sensitif MUST
                                      dilindungi saat transit dan saat
                                      tersimpan sesuai kemampuan
                                      infrastruktur.

  NFR-004                             Secret dan API key MUST tidak
                                      disimpan dalam source code.

  NFR-005                             Aktivitas penting MUST memiliki
                                      audit trail.

  NFR-006                             Sistem SHOULD menyediakan backup
                                      dan prosedur pemulihan yang diuji.

  NFR-007                             Job pemrosesan dokumen SHOULD
                                      idempotent agar retry tidak membuat
                                      data ganda.

  NFR-008                             Sistem SHOULD memiliki
                                      observability untuk error, latency,
                                      dan status job.

  NFR-009                             API dan kontrak modul SHOULD
                                      terdokumentasi.

  NFR-010                             Sistem MUST memiliki kebijakan
                                      retensi dan penghapusan data.

  NFR-011                             UI MUST membedakan data draft,
                                      terverifikasi, gagal, dan perlu
                                      ditinjau.

  NFR-012                             Sistem MUST menghindari klaim
                                      kepastian ketika data atau model
                                      tidak memadai.

  NFR-013                             Sistem SHOULD memenuhi prinsip
                                      aksesibilitas web yang relevan.

  NFR-014                             Sistem MUST memiliki pengujian
                                      keamanan tenant isolation dan
                                      authorization.
  -----------------------------------------------------------------------

Target angka untuk availability, latency, throughput, RPO/RTO, dan
kapasitas file berstatus **TBD** sampai kebutuhan pilot dan
infrastruktur ditetapkan.

## 8. Model Data Konseptual

### 8.1 Entitas utama

  Entitas                 Fungsi
  ----------------------- ------------------------------------------
  tenants                 Organisasi pelanggan
  users                   Akun pengguna
  memberships             Relasi user dengan tenant
  roles / permissions     Hak akses
  subscriptions           Paket berlangganan
  modules                 Katalog modul
  tenant_modules          Modul aktif per tenant
  companies               Entitas perusahaan dalam tenant
  documents               Metadata dokumen
  document_versions       Versi file
  processing_jobs         Job OCR/AI
  extracted_fields        Field hasil ekstraksi
  document_reviews        Hasil review manusia
  counterparties          Vendor, pelanggan, dan pihak terkait
  transactions            Transaksi bisnis
  transaction_documents   Relasi transaksi-dokumen
  accounts                Referensi akun akuntansi, bila digunakan
  tax_records             Informasi perpajakan, pada fase terkait
  graph_entities          Entitas graph atau proyeksi entitas
  graph_relationships     Relasi antarentitas
  ai_insights             Hasil insight AI
  insight_sources         Referensi sumber insight
  audit_logs              Catatan aktivitas

### 8.2 Aturan data

-   Tabel milik tenant MUST memiliki `tenant_id` atau keterikatan tenant
    yang dapat diverifikasi.
-   Relasi antarrecord MUST memvalidasi bahwa seluruh record berada pada
    tenant yang sama.
-   Gunakan primary key stabil, timestamp UTC, dan kolom status yang
    eksplisit.
-   Simpan nilai asli hasil ekstraksi terpisah dari nilai yang telah
    dikoreksi pengguna.
-   Simpan provenance: sumber dokumen, halaman/region, pipeline/model
    version, waktu ekstraksi, confidence, dan reviewer.
-   Jangan menyimpan file besar sebagai blob database jika object
    storage lebih sesuai.
-   Hindari menjadikan graph database sebagai satu-satunya sumber
    kebenaran transaksi.
-   Terapkan soft delete hanya bila sesuai kebijakan retensi;
    penghapusan permanen harus mengikuti kebijakan dan kewajiban hukum.

## 9. Document Intelligence Specification

### 9.1 Jenis dokumen awal

Dataset MVP dapat dimulai dari: - Invoice. - Receipt/kwitansi. -
Purchase order. - Bukti pembayaran. - Dokumen pendukung transaksi lain
yang disepakati.

Faktur pajak dan dokumen perpajakan khusus dapat ditambahkan setelah
skema, aturan, dan proses validasinya ditinjau oleh ahli yang kompeten.

### 9.2 Pipeline

`Upload → Validation → Storage → OCR → Classification → Extraction → Confidence Evaluation → Human Review → Approved Data`

### 9.3 Output ekstraksi

Setiap field hasil ekstraksi SHOULD memiliki: - `field_name` -
`raw_value` - `normalized_value` - `data_type` - `confidence` -
`source_document_id` - `page_number` bila tersedia - `bounding_box` bila
tersedia - `model_name` - `model_version` - `extraction_timestamp` -
`verification_status` - `verified_by` - `verified_at`

### 9.4 Human review

-   Hasil AI tidak boleh otomatis dianggap sebagai data final.
-   Field dengan confidence rendah harus ditandai untuk pemeriksaan.
-   Ambang confidence ditentukan melalui eksperimen per jenis
    field/dokumen, bukan satu angka universal.
-   Pengguna harus dapat melihat dokumen sumber dan nilai hasil
    ekstraksi secara berdampingan.
-   Koreksi pengguna harus disimpan sebagai feedback terstruktur.
-   Feedback tidak otomatis digunakan untuk training model tanpa dasar,
    izin, dan tata kelola yang sesuai.

## 10. Knowledge Graph Specification

### 10.1 Jenis node awal

-   Tenant
-   Company
-   Counterparty
-   Document
-   Transaction
-   Account (bila digunakan)
-   TaxRecord (pada fase pajak)

### 10.2 Jenis relasi awal

-   `OWNS`
-   `ISSUED_BY`
-   `ISSUED_TO`
-   `SUPPORTS`
-   `MATCHED_TO`
-   `INVOLVES`
-   `RECORDED_AS`
-   `RELATED_TO`

Nama relasi harus distandardisasi dalam domain model. Jangan membuat
relasi bebas tanpa definisi semantik.

### 10.3 Aturan graph

-   Setiap node dan edge harus memiliki tenant scope.
-   Relasi harus memiliki provenance dan sumber.
-   Relasi hasil AI harus dapat ditandai sebagai proposed/unverified.
-   Relasi yang dikonfirmasi pengguna harus menyimpan reviewer dan
    timestamp.
-   Graph adalah representasi relasi; database transaksional tetap
    menjadi sumber data utama.
-   Penghapusan atau perubahan objek sumber harus memperbarui atau
    menandai relasi terkait.

## 11. AI, Rules, dan Explainability

### 11.1 Pemisahan tanggung jawab

-   **OCR/model ekstraksi:** membaca dan mengusulkan field.
-   **Classifier:** mengusulkan kategori dokumen.
-   **Entity resolution:** mengusulkan kecocokan entitas.
-   **Rules engine:** menjalankan aturan deterministik yang terversi.
-   **LLM:** membantu bahasa alami, ringkasan, dan penjelasan
    berdasarkan sumber yang diizinkan.
-   **Predictive model:** membuat estimasi berdasarkan data dan metode
    yang dievaluasi.

LLM MUST NOT menjadi kalkulator pajak atau sumber tunggal interpretasi
peraturan.

### 11.2 AI response contract

Untuk insight berbasis data tenant, hasil sebaiknya memuat: - Ringkasan
jawaban. - Data atau record yang digunakan. - Referensi
dokumen/transaksi. - Waktu data diambil. - Metode/aturan yang relevan
bila ada. - Confidence atau batasan. - Status: informational, needs
review, atau verified by authorized reviewer.

Jika sumber tidak ditemukan, sistem harus mengatakan bahwa bukti tidak
tersedia dan tidak boleh membuat referensi palsu.

### 11.3 Regulatory intelligence

Untuk fitur regulasi pada fase lanjutan: - Simpan identitas sumber
resmi. - Simpan nomor, judul, yurisdiksi, tanggal publikasi, tanggal
berlaku, dan status versi. - Bedakan tanggal publikasi dan tanggal mulai
berlaku. - Simpan relasi ketentuan dengan jenis transaksi/proses yang
terdampak. - Perubahan aturan harus melalui review ahli sebelum dipakai
sebagai aturan produksi. - Setiap hasil harus dapat ditelusuri ke sumber
regulasi dan versi aturan.

## 12. Security, Privacy, dan Governance

Persyaratan minimum:

1.  Tenant isolation pada seluruh query, job, file, cache, dan retrieval
    AI.
2.  RBAC dan prinsip least privilege.
3.  Validasi akses di server untuk setiap operasi.
4.  Enkripsi transport dan penyimpanan sesuai infrastruktur.
5.  Secret management.
6.  Audit trail untuk login, akses, perubahan, ekspor, verifikasi, dan
    tindakan administratif.
7.  Retention dan deletion policy.
8.  Backup serta uji restore.
9.  Pembatasan akses staf internal.
10. Redaksi atau masking data sensitif pada log.
11. Pembatasan penggunaan data untuk training model.
12. Penilaian risiko vendor AI dan lokasi pemrosesan data.
13. Persetujuan dan dasar pemrosesan data yang sesuai.
14. Uji keamanan aplikasi dan dependency scanning.

Pengembangan untuk Indonesia harus dikaji terhadap ketentuan
perlindungan data pribadi, kewajiban penyelenggaraan sistem elektronik
bila relevan, ketentuan perpajakan, dan aturan sektoral yang berlaku.
Penilaian final harus dilakukan bersama penasihat hukum/ahli terkait.

## 13. API dan Integrasi

API harus menggunakan kontrak yang terdokumentasi, versioning, validasi
input, pagination, rate limiting, dan error format yang konsisten.

Contoh kelompok endpoint konseptual (bukan kontrak final):

-   `POST /api/v1/documents`
-   `GET /api/v1/documents`
-   `GET /api/v1/documents/{id}`
-   `POST /api/v1/documents/{id}/process`
-   `GET /api/v1/processing-jobs/{id}`
-   `GET /api/v1/documents/{id}/extractions`
-   `POST /api/v1/extractions/{id}/review`
-   `POST /api/v1/transactions`
-   `GET /api/v1/transactions`
-   `POST /api/v1/transactions/{id}/documents`
-   `GET /api/v1/graph/relationships`
-   `POST /api/v1/assistant/query`
-   `GET /api/v1/dashboard/summary`

Semua endpoint harus memverifikasi tenant dari konteks autentikasi dan
tidak mempercayai `tenant_id` yang dikirim bebas oleh client.

## 14. UX dan Status Sistem

Status dokumen yang disarankan: - `uploaded` - `queued` - `processing` -
`extracted` - `needs_review` - `verified` - `failed` - `archived`

UI harus: - Memperlihatkan status dan waktu proses. - Menyediakan pesan
error yang dapat ditindaklanjuti. - Menyediakan retry bagi role yang
berwenang. - Memperlihatkan sumber field hasil ekstraksi. - Membedakan
data AI yang belum diverifikasi dari data yang telah disetujui. -
Menghindari penggunaan warna sebagai satu-satunya penanda status.

## 15. Pengujian dan Evaluasi

### 15.1 Pengujian perangkat lunak

-   Unit test untuk domain logic dan rules.
-   Integration test untuk database, object storage, queue, dan AI
    service.
-   API contract test.
-   End-to-end test untuk alur upload sampai verifikasi.
-   Authorization dan tenant isolation test.
-   File validation dan upload security test.
-   Retry/idempotency test.
-   Performance/load test sesuai target pilot.

### 15.2 Evaluasi AI

  Area                          Metrik
  ----------------------------- ---------------------------------------------------
  OCR                           Character Error Rate, Word Error Rate
  Field extraction              Precision, Recall, F1
  Classification                Precision, Recall, F1 per kelas
  Entity matching               Precision, Recall, F1
  Anomaly detection             Precision, Recall, F1, false positive rate
  Forecasting (fase lanjutan)   MAE, RMSE, MAPE bila sesuai
  Explainability                Proporsi insight faktual dengan sumber yang valid
  Human review                  Correction rate dan review time

### 15.3 Target eksperimen awal

Target berikut adalah hipotesis awal untuk dataset uji terkontrol, bukan
jaminan performa:

-   OCR CER ≤ 5%.
-   Document classification macro-F1 ≥ 0,90.
-   Key field extraction F1 ≥ 0,90.
-   Transaction matching precision ≥ 0,95.
-   Seluruh insight faktual yang ditampilkan memiliki sumber yang dapat
    dibuka atau ditelusuri.
-   Task completion rate ≥ 85% pada skenario uji pengguna yang
    ditetapkan.

Target wajib disesuaikan berdasarkan jenis dokumen, kualitas scan,
ukuran dan representativitas dataset, serta baseline pembanding.
Laporkan hasil per kategori dokumen, bukan hanya angka agregat.

## 16. Dataset dan Etika Pengujian

-   Mulai dengan dataset sintetis atau data yang telah dianonimkan.
-   Dokumentasikan sumber, izin, kategori, kualitas, dan pembagian
    train/validation/test.
-   Hindari kebocoran data antar-set.
-   Pisahkan data berdasarkan dokumen atau entitas agar salinan dokumen
    tidak masuk ke set berbeda.
-   Catat keterbatasan dataset.
-   Jangan menganggap dataset sintetis mewakili seluruh variasi dokumen
    nyata.
-   Gunakan data pelanggan hanya dengan dasar pemrosesan dan kontrol
    yang sesuai.
-   Tetapkan prosedur penghapusan data uji.

## 17. Roadmap Pengembangan

Roadmap 12 bulan berikut adalah rencana konseptual dan perlu disesuaikan
dengan kapasitas tim serta hasil discovery.

  -----------------------------------------------------------------------
  Tahap                   Perkiraan               Hasil
  ----------------------- ----------------------- -----------------------
  Research & Foundation   Bulan 1--3              Discovery, requirement,
                                                  architecture, OCR PoC

  Core Platform           Bulan 4--6              Tenant, document
                                                  management, extraction,
                                                  review, transaction
                                                  mapping

  Intelligence            Bulan 7--9              Graph, AI assistant,
  Integration                                     rules foundation,
                                                  dashboard, anomaly PoC

  Validation &            Bulan 10--12            Pilot, security test,
  Productization                                  evaluation, deployment
                                                  readiness
  -----------------------------------------------------------------------

### Prioritas versi

  Versi   Fokus
  ------- ----------------------------------------------
  1.0     CORTEX Intelligence Core
  1.5     Accounting dan reconciliation
  2.0     Tax intelligence dan versioned tax rules
  2.5     Compliance dan risk monitoring
  3.0     Forecasting dan predictive BI
  3.5     Scenario simulation
  4.0     Holding dan intercompany
  4.5     Regulatory intelligence dan copilot lanjutan

## 18. Definition of Done --- MVP

MVP dapat dinyatakan siap untuk pilot terbatas jika:

-   [ ] User dapat login dan mengakses tenant yang benar.
-   [ ] Tenant A tidak dapat membaca atau mengubah data Tenant B.
-   [ ] Dokumen yang didukung dapat diunggah dan divalidasi.
-   [ ] Dokumen tersimpan dengan metadata dan audit trail.
-   [ ] Job OCR berjalan asynchronous dan statusnya terlihat.
-   [ ] Hasil ekstraksi menyimpan confidence dan provenance.
-   [ ] Pengguna dapat memeriksa serta mengoreksi hasil.
-   [ ] Hasil koreksi memiliki histori.
-   [ ] Dokumen dapat dikaitkan dengan transaksi.
-   [ ] Relasi graph memiliki tenant scope dan provenance.
-   [ ] AI assistant hanya menjawab dari data yang diizinkan.
-   [ ] Insight faktual memiliki sumber yang dapat ditelusuri.
-   [ ] Dashboard menampilkan data sesuai tenant dan role.
-   [ ] Error handling, retry, dan logging diuji.
-   [ ] Backup/restore dan kebijakan retensi terdokumentasi.
-   [ ] Pengujian keamanan dan evaluasi AI memiliki laporan.
-   [ ] Keterbatasan MVP diketahui dan disampaikan kepada pilot user.

## 19. Aturan Kerja Developer

1.  Baca dokumen ini sebelum membuat modul atau mengubah domain model.
2.  Jangan mengimplementasikan fitur roadmap sebagai fitur MVP tanpa
    persetujuan.
3.  Jangan menaruh business logic utama di komponen UI.
4.  Jangan mengakses data tenant tanpa tenant context yang tervalidasi.
5.  Jangan mempercayai hasil OCR/LLM sebagai data final tanpa status
    verifikasi.
6.  Jangan menaruh API key, credential, atau data sensitif di
    repository.
7.  Jangan membuat perhitungan pajak berdasarkan prompt LLM.
8.  Jangan menghapus provenance atau audit history dari data penting.
9.  Semua perubahan skema database harus melalui migration.
10. Semua endpoint harus memiliki authorization test.
11. Semua integrasi eksternal harus berada di belakang adapter/service
    boundary.
12. Semua keputusan teknis signifikan harus dicatat dalam ADR.
13. Tambahkan test untuk bug yang diperbaiki.
14. Dokumentasikan environment variables melalui `.env.example` tanpa
    secret.
15. Jangan mengklaim integrasi regulator tersedia sebelum akses, izin,
    dan kontraknya diverifikasi.

## 20. Architecture Decision Records yang Perlu Dibuat

Keputusan berikut masih perlu dibuktikan atau disepakati:

  ID        Keputusan                                      Status
  --------- ---------------------------------------------- ---------------
  ADR-001   Modular monolith sebagai arsitektur awal       Proposed
  ADR-002   PostgreSQL sebagai sumber data transaksional   Proposed
  ADR-003   pgvector sebelum vector DB terpisah            Proposed
  ADR-004   Neo4j hanya jika kebutuhan graph terbukti      Proposed
  ADR-005   OCR engine berdasarkan benchmark dokumen       TBD
  ADR-006   LLM provider/model melalui adapter             TBD
  ADR-007   Object storage S3-compatible                   Proposed
  ADR-008   Queue dan worker untuk pemrosesan dokumen      Proposed
  ADR-009   Tenant isolation strategy dan RLS              Must design
  ADR-010   Retention, deletion, dan data residency        Must research

## 21. Hal yang Masih Harus Diputuskan

Sebelum implementasi produksi, product owner dan tim perlu menetapkan:

-   Segmen pilot pertama.
-   Jenis dokumen dan variasi format yang menjadi dataset awal.
-   Bahasa dokumen yang didukung.
-   Batas ukuran dan jumlah halaman file.
-   Target volume dokumen dan pengguna.
-   Definisi role dan permission.
-   Provider OCR dan LLM.
-   Infrastruktur cloud dan lokasi pemrosesan data.
-   Kebijakan retensi dan penghapusan.
-   Kebutuhan integrasi akuntansi/ERP.
-   Yurisdiksi dan sumber regulasi yang didukung.
-   Target SLA, latency, availability, RPO, dan RTO.
-   Model harga serta unit economics.
-   Kriteria go/no-go untuk pilot.

## 22. Ringkasan Arahan Final untuk Tim

**Bangun CORTEX sebagai satu platform SaaS modular, bukan kumpulan
aplikasi terpisah.** Gunakan fondasi tenant, identitas, otorisasi,
audit, data, dan intelligence yang konsisten.

**Mulai dari CORTEX Intelligence Core.** Prioritas MVP adalah document
management, OCR dan extraction, human verification, transaction mapping,
knowledge graph dasar, AI assistant berbasis sumber, serta dashboard.

**Jaga keterlacakan dan kendali manusia.** Setiap informasi penting
harus memiliki provenance; setiap hasil AI harus memiliki status dan
batasan; setiap akses harus mengikuti tenant dan permission.

**Jangan membangun seluruh visi sekaligus.** Modul pajak lanjutan,
compliance, predictive analytics, simulasi, intercompany, dan regulatory
intelligence dikembangkan bertahap setelah fondasi dan kebutuhan
pengguna tervalidasi.

Tujuan akhirnya adalah menjadikan CORTEX platform yang mampu mengubah
dokumen dan data bisnis menjadi informasi yang terhubung, dapat
dijelaskan, dan mendukung keputusan bisnis serta perpajakan.

------------------------------------------------------------------------

**Akhir dokumen --- CORTEX Developer Product & Engineering Reference
v0.1**
