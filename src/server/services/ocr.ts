// Reading the pages of scanned register books.
//
// For each page of a PDF we use the text layer when the scanner already added one, and
// otherwise render the page to a picture and read it with Tesseract (OCR). Single page
// pictures (PNG, JPEG, TIFF) always go through OCR. Pages are read one at a time so a
// 40-page book does not need 40 pages of memory, and progress can be reported per page.
//
// PRIVACY: page text is personal data. Never pass it (or anything derived from it) to the logger.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { DATA_DIR } from '../config.js';
import { badRequest } from '../lib/http.js';
import { logger, serializeError } from '../lib/logger.js';

// ---------------------------------------------------------------------------
// Languages
// ---------------------------------------------------------------------------

/** Tesseract language codes we offer. Old registers are often in Latin or Spanish. */
export const OCR_LANGUAGE_CODES = ['eng', 'spa', 'lat', 'fra', 'ita', 'por', 'deu', 'pol'] as const;

/** Validate 'eng', 'spa', 'lat' or a combination such as 'eng+spa'. Throws 400 otherwise. */
export function normalizeOcrLanguage(value: unknown): string {
  if (value === undefined || value === null || value === '') return 'eng';
  if (typeof value !== 'string') throw badRequest('Language must be text');
  const parts = value
    .toLowerCase()
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'eng';
  if (parts.length > 3) throw badRequest('Choose at most three languages');
  for (const p of parts) {
    if (!(OCR_LANGUAGE_CODES as readonly string[]).includes(p)) {
      throw badRequest(`Unsupported language "${p}". Choose from: ${OCR_LANGUAGE_CODES.join(', ')}`);
    }
  }
  if (new Set(parts).size !== parts.length) throw badRequest('Each language can only be chosen once');
  return parts.join('+');
}

// ---------------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------------

/** Language data is downloaded once and kept here. */
export const TESSDATA_DIR = path.join(DATA_DIR, 'tessdata');
/** Rendered page pictures, one folder per upload. Safe to delete: they are re-created on demand. */
export const PAGE_IMAGE_DIR = path.join(DATA_DIR, 'uploads', 'pages');

fs.mkdirSync(TESSDATA_DIR, { recursive: true });
fs.mkdirSync(PAGE_IMAGE_DIR, { recursive: true });

export const LANGUAGE_DOWNLOAD_MESSAGE =
  'Reading scanned pages needs an internet connection the first time for language data. ' +
  'Connect this computer to the internet, then click Retry.';

/** An error whose message is written for the parish secretary and can be shown as is. */
export class OcrUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OcrUserError';
  }
}

// ---------------------------------------------------------------------------
// File types (checked from the file's first bytes, never from the browser's claim)
// ---------------------------------------------------------------------------

export type ScanKind = 'pdf' | 'png' | 'jpeg' | 'tiff';

export const SCAN_EXTENSIONS: Record<ScanKind, string> = { pdf: 'pdf', png: 'png', jpeg: 'jpg', tiff: 'tif' };
export const SCAN_MIME_TYPES: Record<ScanKind, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpeg: 'image/jpeg',
  tiff: 'image/tiff',
};

export function detectScanKind(head: Buffer): ScanKind | null {
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length >= 4 && ((head[0] === 0x49 && head[1] === 0x49 && head[2] === 0x2a && head[3] === 0x00) ||
    (head[0] === 0x4d && head[1] === 0x4d && head[2] === 0x00 && head[3] === 0x2a))) return 'tiff';
  // PDF readers accept the %PDF- marker anywhere in the first 1024 bytes
  if (head.subarray(0, 1024).includes(Buffer.from('%PDF-'))) return 'pdf';
  return null;
}

export function scanKindFromFilename(filename: string): ScanKind | null {
  const ext = path.extname(filename).toLowerCase().replace('.', '');
  return (Object.keys(SCAN_EXTENSIONS) as ScanKind[]).find((k) => SCAN_EXTENSIONS[k] === ext) ?? null;
}

/** Number of pages (IFDs) in a classic TIFF file, or null if the structure cannot be read. */
export function countTiffPages(file: Buffer): number | null {
  if (file.length < 8) return null;
  const little = file[0] === 0x49;
  const u16 = (o: number) => (little ? file.readUInt16LE(o) : file.readUInt16BE(o));
  const u32 = (o: number) => (little ? file.readUInt32LE(o) : file.readUInt32BE(o));
  if (u16(2) !== 42) return null; // BigTIFF and anything else
  let offset = u32(4);
  let pages = 0;
  const seen = new Set<number>();
  while (offset !== 0) {
    if (offset + 2 > file.length || seen.has(offset) || pages > 10000) return null;
    seen.add(offset);
    const entries = u16(offset);
    const next = offset + 2 + entries * 12;
    if (next + 4 > file.length) return null;
    pages += 1;
    offset = u32(next);
  }
  return pages;
}

// ---------------------------------------------------------------------------
// Tesseract
// ---------------------------------------------------------------------------

const LANGUAGE_DATA_URL = (lang: string) =>
  `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`;

function languageFile(lang: string): string {
  return path.join(TESSDATA_DIR, `${lang}.traineddata`);
}

const downloads = new Map<string, Promise<void>>();

/**
 * Make sure the language data is on disk. We download it ourselves (rather than letting
 * Tesseract do it) because a failed download inside Tesseract leaves its worker hanging
 * forever and throws an exception nobody can catch.
 */
export async function ensureLanguageData(langs: string[]): Promise<void> {
  for (const lang of langs) {
    const file = languageFile(lang);
    if (fs.existsSync(file) && fs.statSync(file).size > 100_000) continue;
    let pending = downloads.get(lang);
    if (!pending) {
      pending = (async () => {
        const started = Date.now();
        try {
          const response = await fetch(LANGUAGE_DATA_URL(lang), { signal: AbortSignal.timeout(180_000) });
          if (!response.ok) throw new Error(`language data download returned ${response.status}`);
          let data = Buffer.from(await response.arrayBuffer());
          if (data[0] === 0x1f && data[1] === 0x8b) data = zlib.gunzipSync(data);
          if (data.length < 100_000) throw new Error('language data download was incomplete');
          const tmp = `${file}.${process.pid}.tmp`;
          fs.writeFileSync(tmp, data);
          fs.renameSync(tmp, file);
          logger.info('ocr language data downloaded', { lang, bytes: data.length, ms: Date.now() - started });
        } catch (err) {
          logger.warn('ocr language data download failed', { lang, err: serializeError(err) });
          throw new OcrUserError(LANGUAGE_DOWNLOAD_MESSAGE);
        }
      })().finally(() => downloads.delete(lang));
      downloads.set(lang, pending);
    }
    await pending;
  }
}

export interface OcrEngine {
  recognize(image: Buffer, opts?: { wantPng?: boolean }): Promise<{ text: string; confidence: number; png: Buffer | null }>;
  terminate(): Promise<void>;
}

/** Start one Tesseract worker for a document. Always call terminate() when finished. */
export async function createOcrEngine(language: string): Promise<OcrEngine> {
  const langs = language.split('+');
  await ensureLanguageData(langs);

  const Tesseract = (await import('tesseract.js')).default;
  let failCreate: (err: Error) => void = () => {};
  const creationFailed = new Promise<never>((_, reject) => {
    failCreate = reject;
  });
  let ready = false;

  const workerPromise = Tesseract.createWorker(language, Tesseract.OEM.LSTM_ONLY, {
    // Read the data we downloaded above; never let Tesseract fetch anything itself
    cachePath: TESSDATA_DIR,
    langPath: TESSDATA_DIR,
    gzip: false,
    cacheMethod: 'readOnly',
    // No logger: progress messages are noise. errorHandler stops Tesseract from throwing
    // an uncaught exception (which would stop the server) when a job fails.
    errorHandler: (err: unknown) => {
      if (!ready) failCreate(new Error(`OCR engine failed to start: ${String(err).slice(0, 200)}`));
    },
  });

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('OCR engine did not start within 2 minutes')), 120_000);
  });

  let worker: Awaited<typeof workerPromise>;
  try {
    worker = await Promise.race([workerPromise, creationFailed, timeout]);
    ready = true;
  } catch (err) {
    // If the worker does come up later, shut it down so it does not linger
    workerPromise.then((w) => w.terminate()).catch(() => {});
    throw err;
  } finally {
    clearTimeout(timer);
  }

  return {
    async recognize(image, opts = {}) {
      const result = await worker.recognize(image, {}, { text: true, imageColor: !!opts.wantPng });
      const dataUrl = result.data.imageColor;
      const png = opts.wantPng && dataUrl ? Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64') : null;
      return { text: result.data.text || '', confidence: Number(result.data.confidence) || 0, png };
    },
    async terminate() {
      try {
        await worker.terminate();
      } catch {
        // already stopped
      }
    },
  };
}

// ---------------------------------------------------------------------------
// PDF pages
// ---------------------------------------------------------------------------

/** Width in pixels pages are rendered at: about 270 dpi for a letter-size page, good for OCR. */
const RENDER_WIDTH = 2200;

async function openPdf(data: Buffer) {
  const { PDFParse } = await import('pdf-parse');
  // verbosity 0: errors only (pdf.js otherwise prints font warnings)
  return new PDFParse({ data: new Uint8Array(data), verbosity: 0 });
}

type PdfParser = Awaited<ReturnType<typeof openPdf>>;

async function renderPdfPage(parser: PdfParser, page: number): Promise<Buffer | null> {
  const shot = await parser.getScreenshot({ partial: [page], desiredWidth: RENDER_WIDTH, imageDataUrl: false, imageBuffer: true });
  const first = shot.pages[0];
  return first?.data ? Buffer.from(first.data) : null;
}

/** A page "has text" when the scanner put a real text layer on it, not just a stray mark or page number. */
export function hasMeaningfulText(text: string): boolean {
  const letters = text.match(/\p{L}/gu);
  return !!letters && letters.length >= 20;
}

export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function pageImagePath(uploadId: string, page: number): string {
  return path.join(PAGE_IMAGE_DIR, uploadId, `${page}.png`);
}

function writeCachedPageImage(uploadId: string, page: number, png: Buffer) {
  const file = pageImagePath(uploadId, page);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, png);
  fs.renameSync(tmp, file);
}

export function deleteCachedPageImages(uploadId: string) {
  fs.rmSync(path.join(PAGE_IMAGE_DIR, uploadId), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Reading a whole document
// ---------------------------------------------------------------------------

export interface PageReadResult {
  pageNumber: number;
  text: string;
  /** Tesseract confidence 0-100; null when the PDF's own text layer was used */
  confidence: number | null;
  source: 'text' | 'ocr';
}

export interface ReadDocumentOptions {
  uploadId: string;
  filePath: string;
  kind: ScanKind;
  language: string;
  /** Pages that already have finished review items: count them, but do not read them again */
  skipPages?: Set<number>;
  onPageCount: (total: number) => void;
  /** Called after each page (read or skipped), in order. result is null for skipped pages. */
  onPage: (pageNumber: number, result: PageReadResult | null) => void;
}

export interface ReadDocumentSummary {
  pages: number;
  textLayerPages: number;
  ocrPages: number;
  skippedPages: number;
}

export async function readDocumentPages(opts: ReadDocumentOptions): Promise<ReadDocumentSummary> {
  const summary: ReadDocumentSummary = { pages: 0, textLayerPages: 0, ocrPages: 0, skippedPages: 0 };
  let engine: OcrEngine | null = null;
  const getEngine = async () => (engine ??= await createOcrEngine(opts.language));

  let file: Buffer;
  try {
    file = fs.readFileSync(opts.filePath);
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      throw new OcrUserError('The uploaded file is missing from the server. Delete this upload and upload the file again.');
    }
    throw err;
  }

  try {
    if (opts.kind === 'pdf') {
      const parser = await openPdf(file);
      try {
        let total: number;
        try {
          total = (await parser.getInfo()).total;
        } catch (err: any) {
          if (err?.name === 'PasswordException') {
            throw new OcrUserError('This PDF is protected with a password. Save a copy without the password and upload it again.');
          }
          throw new OcrUserError('This PDF file could not be opened. It may be damaged. Try scanning or saving it again.');
        }
        summary.pages = total;
        opts.onPageCount(total);

        for (let page = 1; page <= total; page++) {
          if (opts.skipPages?.has(page)) {
            summary.skippedPages += 1;
            opts.onPage(page, null);
            continue;
          }
          const layer = await parser.getText({ partial: [page], pageJoiner: '' });
          const layerText = layer.pages[0]?.text ?? '';
          if (hasMeaningfulText(layerText)) {
            summary.textLayerPages += 1;
            opts.onPage(page, { pageNumber: page, text: tidyText(layerText), confidence: null, source: 'text' });
            continue;
          }
          const png = await renderPdfPage(parser, page);
          if (!png) throw new OcrUserError(`Page ${page} could not be turned into a picture to read.`);
          writeCachedPageImage(opts.uploadId, page, png);
          const ocr = await (await getEngine()).recognize(png);
          summary.ocrPages += 1;
          opts.onPage(page, { pageNumber: page, text: tidyText(ocr.text), confidence: ocr.confidence, source: 'ocr' });
        }
      } finally {
        await parser.destroy().catch(() => {});
      }
    } else {
      summary.pages = 1;
      opts.onPageCount(1);
      if (opts.skipPages?.has(1)) {
        summary.skippedPages += 1;
        opts.onPage(1, null);
      } else {
        let ocr;
        try {
          ocr = await (await getEngine()).recognize(file, { wantPng: opts.kind === 'tiff' });
        } catch (err) {
          if (err instanceof OcrUserError) throw err;
          throw new OcrUserError('This picture could not be read. Try saving it as PDF, PNG or JPEG and upload it again.');
        }
        // Browsers cannot show TIFF, so keep a PNG copy for the review screen
        if (ocr.png) writeCachedPageImage(opts.uploadId, 1, ocr.png);
        summary.ocrPages += 1;
        opts.onPage(1, { pageNumber: 1, text: tidyText(ocr.text), confidence: ocr.confidence, source: 'ocr' });
      }
    }
  } finally {
    if (engine) await (engine as OcrEngine).terminate();
  }
  return summary;
}

// ---------------------------------------------------------------------------
// Page pictures for the review screen
// ---------------------------------------------------------------------------

const renders = new Map<string, Promise<string | null>>();

/**
 * Path and type of a picture of one page. PDF pages are rendered on first request and
 * cached; PNG and JPEG uploads are returned as they are; TIFF gets a PNG copy.
 * Returns null when the page does not exist.
 */
export async function getPageImage(
  uploadId: string,
  filePath: string,
  kind: ScanKind,
  page: number
): Promise<{ path: string; contentType: string } | null> {
  if (kind === 'png' || kind === 'jpeg') {
    return page === 1 ? { path: filePath, contentType: SCAN_MIME_TYPES[kind] } : null;
  }
  if (kind === 'tiff' && page !== 1) return null;

  const cached = pageImagePath(uploadId, page);
  if (fs.existsSync(cached)) return { path: cached, contentType: 'image/png' };

  const key = `${uploadId}:${page}`;
  let pending = renders.get(key);
  if (!pending) {
    pending = (async () => {
      const file = fs.readFileSync(filePath);
      if (kind === 'tiff') {
        // Never hand TIFF to the canvas library (it crashes on TIFF input); Tesseract converts it
        const engine = await createOcrEngine('eng');
        try {
          const { png } = await engine.recognize(file, { wantPng: true });
          if (!png) return null;
          writeCachedPageImage(uploadId, 1, png);
        } finally {
          await engine.terminate();
        }
      } else {
        const parser = await openPdf(file);
        try {
          const total = (await parser.getInfo()).total;
          if (page > total) return null;
          const png = await renderPdfPage(parser, page);
          if (!png) return null;
          writeCachedPageImage(uploadId, page, png);
        } finally {
          await parser.destroy().catch(() => {});
        }
      }
      return cached;
    })().finally(() => renders.delete(key));
    renders.set(key, pending);
  }
  const result = await pending;
  return result ? { path: result, contentType: 'image/png' } : null;
}
