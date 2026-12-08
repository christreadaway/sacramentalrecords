// Spreadsheet import: exact counts, date handling, duplicates, Excel files, templates,
// and parish separation. All names here are fictional.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { startServer, TestServer, USERS } from './helpers.js';

let s: TestServer;
let S: any; // parish A secretary
let B: any; // parish B administrator

function form(buf: Buffer, name: string, fields: Record<string, string>): FormData {
  const f = new FormData();
  f.append('file', new Blob([buf]), name);
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

const CONFIRMATIONS = [
  'First Name,Middle Name,Last Name,Date of Birth,Baptism Church,Baptism City,Baptized Here,Confirmation Name,Sponsor,Confirmation Date',
  'Rosa,Marie,Fictional,2010-03-22,Holy Sample Parish,Riverton,no,Theresa,Ana Example,2026-04-15', // row 2: new person, notice to parish B
  'JAMES,,example,2010-08-22,,,,Francis,Peter Placeholder,8/1/24', // row 3: matches a seeded person, two-digit year
  'Joseph,,Sample,5/15/45,,,yes,Paul,,6/1/60', // row 4: two-digit years in the past
  ',,,13/45/2001,,,,,,2020-01-01', // row 5: no name, impossible date
  'Rosa,Marie,Fictional,2010-03-22,Holy Sample Parish,Riverton,no,Theresa,Ana Example,2026-04-15', // row 6: same as row 2
  'Future,,Person,2000-01-01,,,,,,2099-01-01', // row 7: future date
  'Year,,Only,1952,,,,,,2000-05-05', // row 8: a year is not a date
].join('\n');

before(async () => {
  s = await startServer();
  S = await s.login(USERS.secretaryA);
  B = await s.login(USERS.adminB);
});
after(async () => s?.stop());

test('preview counts every row exactly and reads two-digit years', async () => {
  const r = await s.upload('/import/preview', form(Buffer.from(CONFIRMATIONS), 'conf.csv', { sacramentType: 'confirmation' }), S.token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.totalRows, 7);
  assert.equal(r.body.validRows, 3);
  assert.equal(r.body.invalidRows, 3);
  assert.equal(r.body.duplicateRows, 1);
  assert.equal(r.body.newPersons, 2);
  assert.equal(r.body.existingPersons, 1);
  const byRow = Object.fromEntries(r.body.data.map((d: any) => [d.rowNumber, d]));
  assert.equal(byRow[3].sacramentDate, '2024-08-01');
  assert.equal(byRow[4].dateOfBirth, '1945-05-15');
  assert.equal(byRow[4].sacramentDate, '1960-06-01');
  assert.ok(byRow[3].existingPersonId, 'case-insensitive match to the seeded person');
  assert.equal(byRow[3].isNewPerson, false);
  for (const row of [5, 7, 8]) assert.ok(byRow[row].errors.length > 0, `row ${row} should have errors`);
});

test('import creates exactly what the preview promised, and a second run creates nothing', async () => {
  const fields = { sacramentType: 'confirmation', minister: 'Bishop Example', ministerType: 'bishop' };
  const r = await s.upload('/import/execute', form(Buffer.from(CONFIRMATIONS), 'conf.csv', fields), S.token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.totalRows, 7);
  assert.equal(r.body.eventsCreated, 3);
  assert.equal(r.body.personsCreated, 2);
  assert.equal(r.body.personsMatched, 1);
  assert.deepEqual(r.body.skipped.map((x: any) => x.row), [5, 6, 7, 8]);
  assert.equal(r.body.notificationsCreated, 2);

  const reg = await s.call('GET', '/sacraments/register/confirmation?year=1960', undefined, S.token);
  const joseph = (reg.body as any[]).find((e) => /Sample, Joseph/.test(e.personName));
  assert.ok(joseph, 'the 1960 confirmation is in the register');
  assert.match(joseph.entryNumber, /^1960-CON-\d{3}$/);

  const notes = await s.call('GET', '/notifications?direction=outgoing&limit=100', undefined, S.token);
  const rosa = notes.body.data.find((n: any) => /Rosa/.test(n.personName || '') && n.eventDate === '2026-04-15');
  assert.ok(rosa, 'a notice was made for the person baptized at another parish');
  assert.equal(rosa.method, 'digital', 'the other parish uses the system, so the notice is digital');
  assert.ok(rosa.receivingParishId);

  const again = await s.upload('/import/execute', form(Buffer.from(CONFIRMATIONS), 'conf.csv', fields), S.token);
  assert.equal(again.body.eventsCreated, 0);
  assert.equal(again.body.personsCreated, 0);
  assert.equal(again.body.skipped.length, 7);
});

test('import needs a minister', async () => {
  const csv = CONFIRMATIONS.replace(/2026-04-15/g, '2026-04-16');
  const r = await s.upload('/import/execute', form(Buffer.from(csv), 'conf.csv', { sacramentType: 'confirmation' }), S.token);
  assert.equal(r.status, 400);
});

test("another parish's import never matches my people", async () => {
  const csv = 'First Name,Last Name,Date of Birth,Date\nmaria,sample,2015-03-15,2026-01-10\n';
  const r = await s.upload(
    '/import/execute',
    form(Buffer.from(csv), 'b.csv', { sacramentType: 'first_communion', minister: 'Fr. Example', ministerType: 'priest' }),
    B.token
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.personsCreated, 1);
  assert.equal(r.body.personsMatched, 0);
  assert.equal(r.body.eventsCreated, 1);
});

test('Excel dates import exactly, with no day shift', async () => {
  const rows = [
    ['First Name', 'Last Name', 'Date of Birth', 'Baptism Date', 'Sponsors', 'Father Name', 'Mother Maiden Name', 'Entry Number'],
    ['Lucia', 'Demo', new Date(Date.UTC(1950, 0, 3)), new Date(Date.UTC(1950, 1, 12)), 'Mark Mockname; Clara Demo', 'Paul Demo', 'Ruth Example', ''],
    ['Peter', 'Placeholderson', 18264, '3/1/1950', 'Ana Example', '', '', 'B-1950-7'],
    ['Bad', 'Year', 1950, '1950-02-02', '', '', '', ''],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true, UTC: true } as any);
  (ws['C3'] as any).z = 'm/d/yyyy';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Baptisms');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  const r = await s.upload(
    '/import/execute',
    form(buf, 'baptisms.xlsx', { sacramentType: 'baptism', minister: 'Rev. John Example', ministerType: 'priest' }),
    S.token
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.eventsCreated, 2);
  assert.equal(r.body.personsCreated, 2);
  assert.deepEqual(r.body.skipped.map((x: any) => x.row), [4]);

  const reg = await s.call('GET', '/sacraments/register/baptism?year=1950', undefined, S.token);
  const lucia = (reg.body as any[]).find((e) => /Demo, Lucia/.test(e.personName));
  const peter = (reg.body as any[]).find((e) => /Placeholderson, Peter/.test(e.personName));
  assert.equal(lucia.date, '1950-02-12');
  assert.equal(lucia.dateOfBirth, '1950-01-03');
  assert.equal(peter.dateOfBirth, '1950-01-01');
  assert.equal(peter.date, '1950-03-01');
  assert.equal(lucia.sponsors, 'Mark Mockname; Clara Demo');
  assert.equal(peter.entryNumber, 'B-1950-7', 'the book number from the sheet is kept');
  assert.match(lucia.entryNumber, /^1950-BAP-\d{3}$/);

  const person = await s.call('GET', `/persons/${lucia.personId}`, undefined, S.token);
  const p = person.body.person || person.body;
  assert.equal(p.isBaptizedHere, true);
  assert.equal(p.baptismDate, '1950-02-12');
  assert.equal(p.baptismSponsors, 'Mark Mockname; Clara Demo');
});

test('every template downloads and previews without errors', async () => {
  for (const t of ['baptism', 'first_communion', 'confirmation', 'marriage', 'death']) {
    const r = await s.call('GET', `/import/template/${t}`, undefined, S.token);
    assert.equal(r.status, 200, t);
    assert.match(r.headers.get('content-disposition') || '', /attachment/);
    const text = typeof r.body === 'string' ? r.body : Buffer.from(r.bytes!).toString('utf8');
    const p = await s.upload('/import/preview', form(Buffer.from(text), `${t}.csv`, { sacramentType: t }), S.token);
    assert.equal(p.body.totalRows, 1, `${t}: ${JSON.stringify(p.body)}`);
    assert.equal(p.body.invalidRows, 0, `${t}: ${JSON.stringify(p.body.data?.[0]?.errors)}`);
  }
  assert.equal((await s.call('GET', '/import/template/nope', undefined, S.token)).status, 400);
  assert.equal((await s.call('GET', '/import/template/baptism')).status, 401);
});

test('files that are not spreadsheets, or have no usable headings, are turned away', async () => {
  const junk = await s.upload('/import/preview', form(Buffer.from('%PDF-1.4 junk\0\0\0'), 'x.csv', { sacramentType: 'baptism' }), S.token);
  assert.equal(junk.status, 400);
  const noHeadings = await s.upload('/import/preview', form(Buffer.from('Foo,Bar\n1,2\n'), 'x.csv', { sacramentType: 'baptism' }), S.token);
  assert.equal(noHeadings.status, 400);
});
