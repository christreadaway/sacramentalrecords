// Scanned register books: upload checks, reading a PDF's text layer, turning a page into a
// register entry, the review queue, parish separation, and deleting a book.
// Uses a PDF with a real text layer so no OCR language data has to be downloaded.
// All names are fictional.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { startServer, TestServer, USERS } from './helpers.js';

let s: TestServer;
let A: any, S: any, B: any;
let uploadId: string;
let item1: any;
let created: any;
let extraItemId: string;

const PAGE = [
  'REGISTER OF BAPTISMS - 1952',
  'Entry No. 101',
  'Name: Maria Elena Sample',
  'Date of Birth: March 2, 1952',
  'Date of Baptism: 05/14/1952',
  'Father: Joseph Sample',
  'Mother: Ana Example',
  'Sponsors: Peter Placeholder and Rosa Fictional',
  'Minister: Rev. John Example',
];

function textPdf(pages: string[][]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    for (const lines of pages) {
      doc.addPage();
      doc.fontSize(14);
      for (const l of lines) doc.text(l);
    }
    doc.end();
  });
}

function uploadForm(buf: Buffer, name: string, fields: Record<string, string>): FormData {
  const f = new FormData();
  f.append('document', new Blob([buf]), name);
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

async function processAndWait(id: string, token: string): Promise<any> {
  const started = await s.call('POST', `/documents/uploads/${id}/process`, undefined, token);
  assert.equal(started.status, 200, JSON.stringify(started.body));
  for (let i = 0; i < 100; i++) {
    const d = await s.call('GET', `/documents/uploads/${id}`, undefined, token);
    if (['completed', 'failed'].includes(d.body.upload.status)) return d.body;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('processing did not finish');
}

const docsDir = () => path.join(s.env.SRMS_DATA_DIR, 'uploads', 'documents');

before(async () => {
  s = await startServer();
  A = await s.login(USERS.adminA);
  S = await s.login(USERS.secretaryA);
  B = await s.login(USERS.adminB);
});
after(async () => s?.stop());

test('uploads that are not register scans are turned away, leaving no temp files', async () => {
  const fake = await s.upload('/documents/uploads', uploadForm(Buffer.from('this is not a pdf at all'), 'fake.pdf', { registerType: 'baptism' }), S.token);
  assert.equal(fake.status, 400);
  const pdf = await textPdf([PAGE]);
  const lang = await s.upload('/documents/uploads', uploadForm(pdf, 'book.pdf', { registerType: 'baptism', ocrLanguage: 'klingon' }), S.token);
  assert.equal(lang.status, 400);
  const reg = await s.upload('/documents/uploads', uploadForm(pdf, 'book.pdf', { registerType: 'nope' }), S.token);
  assert.equal(reg.status, 400);
  const leftovers = fs.existsSync(docsDir()) ? fs.readdirSync(docsDir()) : [];
  assert.deepEqual(leftovers, [], 'rejected uploads leave nothing on disk');
});

test('a PDF with a text layer is read page by page without OCR', async () => {
  const pdf = await textPdf([PAGE, ['REGISTER OF BAPTISMS - 1952', 'Entry No. 102', 'Name: Thomas James Testcase']]);
  const up = await s.upload('/documents/uploads', uploadForm(pdf, 'book.pdf', { registerType: 'baptism', bookVolume: '3', bookYears: '1950-1955' }), S.token);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.equal(up.body.fileType, 'pdf');
  assert.equal(up.body.status, 'pending');
  assert.equal(up.body.filePath, undefined, 'no server file path is sent to the browser');
  uploadId = up.body.id;

  const detail = await processAndWait(uploadId, S.token);
  assert.equal(detail.upload.status, 'completed', detail.upload.errorMessage || '');
  assert.equal(detail.upload.pageCount, 2);
  assert.equal(detail.reviewItems.length, 2);
  item1 = detail.reviewItems.find((i: any) => i.pageNumber === 1);
  assert.equal(item1.textSource, 'text');
  assert.equal(item1.confidenceScore, null);
  assert.match(item1.rawOcrText, /Maria/);
  assert.equal(item1.extractedData.firstName, 'Maria');
  assert.equal(item1.extractedData.lastName, 'Sample');
  assert.equal(item1.extractedData.date, '1952-05-14');
  assert.equal(item1.extractedData.dateOfBirth, '1952-03-02');

  const again = await s.call('POST', `/documents/uploads/${uploadId}/process`, undefined, S.token);
  assert.equal(again.status, 409, 'a finished book is not processed twice');

  const file = await s.call('GET', `/documents/uploads/${uploadId}/file`, undefined, S.token);
  assert.equal(file.status, 200);
  assert.equal(file.bytes!.subarray(0, 5).toString(), '%PDF-');
  const image = await s.call('GET', `/documents/uploads/${uploadId}/pages/1/image`, undefined, S.token);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  const missing = await s.call('GET', `/documents/uploads/${uploadId}/pages/3/image`, undefined, S.token);
  assert.equal(missing.status, 404);
});

test('a reviewed page becomes a register entry, once', async () => {
  const body = {
    person: { firstName: 'Maria', middleName: 'Elena', lastName: 'Sample', dateOfBirth: '1952-03-02', fatherName: 'Joseph Sample', motherMaidenName: 'Ana Example' },
    event: { date: '1952-05-14', minister: 'Rev. John Example', ministerType: 'priest', details: { sponsors: 'Peter Placeholder and Rosa Fictional' } },
  };
  const badDate = await s.call('POST', `/documents/review-queue/${item1.id}/create-record`, { ...body, event: { ...body.event, date: '05/14/1952' } }, S.token);
  assert.equal(badDate.status, 400);
  const noMinister = await s.call('POST', `/documents/review-queue/${item1.id}/create-record`, { ...body, event: { ...body.event, minister: '' } }, S.token);
  assert.equal(noMinister.status, 400);

  const r = await s.call('POST', `/documents/review-queue/${item1.id}/create-record`, body, S.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  created = r.body;
  assert.match(created.entryNumber, /^1952-BAP-\d{3}$/);
  const twice = await s.call('POST', `/documents/review-queue/${item1.id}/create-record`, body, S.token);
  assert.equal(twice.status, 409);

  const reg = await s.call('GET', '/sacraments/register/baptism?year=1952', undefined, S.token);
  assert.ok((reg.body as any[]).some((e) => e.eventId === created.eventId));
  const person = await s.call('GET', `/persons/${created.personId}`, undefined, S.token);
  const p = person.body.person || person.body;
  assert.equal(p.isBaptizedHere, true);
  assert.equal(p.baptismDate, '1952-05-14');
  assert.equal(p.baptismSponsors, 'Peter Placeholder and Rosa Fictional');
});

test('book numbers are kept, duplicates refused, and an unreadable minister is recorded honestly', async () => {
  const detail = await s.call('GET', `/documents/uploads/${uploadId}`, undefined, S.token);
  const item2 = detail.body.reviewItems.find((i: any) => i.pageNumber === 2);
  const person = { firstName: 'Thomas', lastName: 'Testcase', dateOfBirth: '1952-04-20' };

  const bPeople = await s.call('GET', '/persons?limit=1', undefined, B.token);
  const otherParishPerson = bPeople.body.data[0];
  const cross = await s.call('POST', `/documents/review-queue/${item2.id}/create-record`, { existingPersonId: otherParishPerson.id, event: { date: '1952-06-01', ministerNotLegible: true } }, S.token);
  assert.equal(cross.status, 404, "another parish's person cannot be attached");

  const taken = await s.call('POST', `/documents/review-queue/${item2.id}/create-record`, { person, event: { date: '1952-06-01', ministerNotLegible: true, entryNumber: created.entryNumber } }, S.token);
  assert.equal(taken.status, 409);
  const ok = await s.call('POST', `/documents/review-queue/${item2.id}/create-record`, { person, event: { date: '1952-06-01', ministerNotLegible: true, entryNumber: 'Vol3-102' } }, S.token);
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.entryNumber, 'Vol3-102');
  const ev = await s.call('GET', `/sacraments/${ok.body.eventId}`, undefined, S.token);
  assert.equal(ev.body.minister, 'Not recorded');
  assert.ok(ev.body.church);

  const extra = await s.call('POST', `/documents/review-queue/${item2.id}/another-entry`, undefined, S.token);
  assert.equal(extra.status, 201);
  assert.equal(extra.body.pageNumber, 2);
  assert.equal(extra.body.status, 'pending');
  extraItemId = extra.body.id;
});

test('skip, restore, and save a draft in the review queue', async () => {
  const skip = await s.call('POST', `/documents/review-queue/${extraItemId}/skip`, { reason: 'blank line' }, S.token);
  assert.equal(skip.body.status, 'skipped');
  const fromSkipped = await s.call('POST', `/documents/review-queue/${extraItemId}/create-record`, { person: { firstName: 'X', lastName: 'Y' }, event: { date: '1952-06-02', ministerNotLegible: true } }, S.token);
  assert.equal(fromSkipped.status, 409);
  const list = await s.call('GET', '/documents/review-queue?status=skipped', undefined, S.token);
  assert.ok(list.body.data.some((i: any) => i.id === extraItemId));
  const restore = await s.call('POST', `/documents/review-queue/${extraItemId}/restore`, undefined, S.token);
  assert.equal(restore.body.status, 'pending');
  assert.equal((await s.call('POST', `/documents/review-queue/${extraItemId}/restore`, undefined, S.token)).status, 409);
  const draft = await s.call('PUT', `/documents/review-queue/${extraItemId}`, { correctedData: { firstName: 'Draft' } }, S.token);
  assert.equal(draft.status, 200);
  assert.equal(draft.body.correctedData.firstName, 'Draft');

  const stats = await s.call('GET', '/documents/stats', undefined, S.token);
  assert.equal(stats.body.createdRecords, 2);
});

test('another parish cannot see or touch my scanned books', async () => {
  const calls: [string, string][] = [
    ['GET', `/documents/uploads/${uploadId}`],
    ['GET', `/documents/uploads/${uploadId}/file`],
    ['GET', `/documents/uploads/${uploadId}/pages/1/image`],
    ['POST', `/documents/uploads/${uploadId}/process`],
    ['DELETE', `/documents/uploads/${uploadId}`],
    ['GET', `/documents/review-queue/${item1.id}`],
    ['PUT', `/documents/review-queue/${extraItemId}`],
    ['POST', `/documents/review-queue/${extraItemId}/create-record`],
    ['POST', `/documents/review-queue/${extraItemId}/skip`],
    ['POST', `/documents/review-queue/${extraItemId}/another-entry`],
    ['GET', `/documents/review-queue?uploadId=${uploadId}`],
  ];
  for (const [method, p] of calls) {
    const body = method === 'GET' || method === 'DELETE' ? undefined : { correctedData: {}, person: { firstName: 'X', lastName: 'Y' }, event: { date: '1952-01-01', ministerNotLegible: true } };
    const r = await s.call(method, p, body, B.token);
    assert.equal(r.status, 404, `${method} ${p} returned ${r.status}`);
  }
  assert.equal((await s.call('GET', '/documents/uploads', undefined, B.token)).body.total, 0);
  assert.equal((await s.call('GET', '/documents/review-queue?status=all', undefined, B.token)).body.total, 0);
});

test('only an administrator can delete a book, and its entries stay in the register', async () => {
  assert.equal((await s.call('DELETE', `/documents/uploads/${uploadId}`, undefined, S.token)).status, 403);
  assert.equal((await s.call('DELETE', `/documents/uploads/${uploadId}`, undefined, A.token)).status, 204);
  assert.equal((await s.call('GET', `/sacraments/${created.eventId}`, undefined, A.token)).status, 200);
  assert.ok(!fs.readdirSync(docsDir()).some((f) => f.startsWith(uploadId)), 'the file is gone');
  assert.ok(!fs.existsSync(path.join(s.env.SRMS_DATA_DIR, 'uploads', 'pages', uploadId)), 'the page pictures are gone');
});
