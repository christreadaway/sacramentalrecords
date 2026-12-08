// Person records, register entries, entry numbers, and Canon Law notices.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findPerson, startServer, TestServer, USERS } from './helpers.js';

let s: TestServer;
let A: any, B: any;

before(async () => {
  s = await startServer();
  A = await s.login(USERS.adminA);
  B = await s.login(USERS.adminB);
});
after(async () => s?.stop());

async function createPerson(token: string, body: Record<string, unknown>) {
  const r = await s.call('POST', '/persons', body, token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

const clergy = { church: 'St. Example Catholic Church', minister: 'Fr. John Doe', ministerType: 'priest' };
// Canon 877: a new baptism entry records date and place of birth and the parents
const born = { dateOfBirth: '2018-01-01', placeOfBirth: 'Springfield', fatherName: 'Father Example', motherMaidenName: 'Mother Demo' };

test('creating a person needs only a name; birth details may be unknown', async () => {
  const p = await createPerson(A.token, { firstName: 'Only', lastName: 'Names' });
  assert.equal(p.firstName, 'Only');
  assert.equal(p.dateOfBirth ?? null, null);
  const missing = await s.call('POST', '/persons', { firstName: 'No Last Name' }, A.token);
  assert.equal(missing.status, 400);
  assert.ok(missing.body.error);
});

test('invalid and future dates are rejected with a clear message, never a crash', async () => {
  const future = await s.call('POST', '/persons', { firstName: 'Fut', lastName: 'Ure', dateOfBirth: '2999-01-01' }, A.token);
  assert.equal(future.status, 400);
  const garbage = await s.call('POST', '/persons', { firstName: 'Bad', lastName: 'Date', dateOfBirth: '13/45/2020' }, A.token);
  assert.equal(garbage.status, 400);
  const p = await createPerson(A.token, { firstName: 'Event', lastName: 'Validation' });
  const noDate = await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'baptism', ...clergy }, A.token);
  assert.equal(noDate.status, 400);
  const badType = await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'ordination', date: '2020-01-01', ...clergy }, A.token);
  assert.equal(badType.status, 400);
  const badMinister = await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'baptism', date: '2020-01-01', church: 'X', minister: 'Y', ministerType: 'pope' }, A.token);
  assert.equal(badMinister.status, 400);
  const notJson = await fetch(`${s.base}/persons`, { method: 'POST', headers: { authorization: `Bearer ${A.token}`, 'content-type': 'application/json' }, body: '{bad json' });
  assert.equal(notJson.status, 400);
});

test('partial update changes only the fields sent', async () => {
  const p = await createPerson(A.token, { firstName: 'Partial', lastName: 'Update', confirmationName: 'Joseph', fatherName: 'Father Update', notes: 'keep me' });
  const r = await s.call('PUT', `/persons/${p.id}`, { phone: '555-0100' }, A.token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.phone, '555-0100');
  assert.equal(r.body.confirmationName, 'Joseph');
  assert.equal(r.body.fatherName, 'Father Update');
  assert.equal(r.body.notes, 'keep me');
  const cleared = await s.call('PUT', `/persons/${p.id}`, { notes: '' }, A.token);
  assert.ok(!cleared.body.notes);
  const blank = await s.call('PUT', `/persons/${p.id}`, { lastName: '' }, A.token);
  assert.equal(blank.status, 400);
});

test('search matches first, last, and full name', async () => {
  for (const q of ['maria', 'SAMPLE', 'Maria Sample', 'Elena']) {
    const r = await s.call('GET', `/persons?search=${encodeURIComponent(q)}`, undefined, A.token);
    assert.ok(r.body.data.some((p: any) => p.firstName === 'Maria' && p.lastName === 'Sample'), `search ${q}`);
  }
  const wild = await s.call('GET', `/persons?search=${encodeURIComponent('%')}`, undefined, A.token);
  assert.equal(wild.body.total, 0, 'a % is a literal, not a wildcard');
});

test('likely duplicates are found before saving', async () => {
  const r = await s.call('GET', '/persons/duplicates?firstName=maria&lastName=sample', undefined, A.token);
  assert.equal(r.status, 200);
  assert.ok((r.body as any[]).length >= 1);
  const other = await s.call('GET', '/persons/duplicates?firstName=maria&lastName=sample', undefined, B.token);
  assert.equal((other.body as any[]).length, 0);
});

test('a person with register entries cannot be deleted; an empty one can', async () => {
  const maria = await findPerson(s, A.token, 'Maria', 'Sample');
  const blocked = await s.call('DELETE', `/persons/${maria.id}`, undefined, A.token);
  assert.equal(blocked.status, 409);
  const p = await createPerson(A.token, { firstName: 'Delete', lastName: 'Me' });
  assert.equal((await s.call('DELETE', `/persons/${p.id}`, undefined, A.token)).status, 204);
  assert.equal((await s.call('GET', `/persons/${p.id}`, undefined, A.token)).status, 404);
});

test('entry numbers: per parish, by year of the sacrament, sequential, and unique', async () => {
  const p1 = await createPerson(A.token, { firstName: 'Entry', lastName: 'One', ...born });
  const p2 = await createPerson(A.token, { firstName: 'Entry', lastName: 'Two', ...born });
  const e1 = await s.call('POST', '/sacraments', { personId: p1.id, sacramentType: 'baptism', date: '2019-07-07', ...clergy }, A.token);
  assert.equal(e1.status, 201, JSON.stringify(e1.body));
  assert.match(e1.body.entryNumber, /^2019-BAP-\d{3,}$/, 'numbered by the year of the baptism, not today');
  const e2 = await s.call('POST', '/sacraments', { personId: p2.id, sacramentType: 'baptism', date: '2019-08-08', ...clergy }, A.token);
  const n1 = Number(e1.body.entryNumber.split('-')[2]);
  const n2 = Number(e2.body.entryNumber.split('-')[2]);
  assert.equal(n2, n1 + 1);

  // Parish B numbers independently
  const pb = await createPerson(B.token, { firstName: 'Other', lastName: 'Parish', ...born });
  const eb = await s.call('POST', '/sacraments', { personId: pb.id, sacramentType: 'baptism', date: '2019-09-09', church: 'Holy Sample Parish', minister: 'Fr. Sample', ministerType: 'priest' }, B.token);
  assert.equal(eb.body.entryNumber, '2019-BAP-001');

  // A failed save does not burn a number
  const fail = await s.call('POST', '/sacraments', { personId: p1.id, sacramentType: 'baptism', date: '2019-10-10', church: '', minister: '', ministerType: 'priest' }, A.token);
  assert.equal(fail.status, 400);
  const p3 = await createPerson(A.token, { firstName: 'Entry', lastName: 'Three', ...born });
  const e3 = await s.call('POST', '/sacraments', { personId: p3.id, sacramentType: 'baptism', date: '2019-11-11', ...clergy }, A.token);
  assert.equal(Number(e3.body.entryNumber.split('-')[2]), n2 + 1);

  // A manual number copied from a historical book is kept; a taken one is refused
  const p4 = await createPerson(A.token, { firstName: 'Manual', lastName: 'Number' });
  const manual = await s.call('POST', '/sacraments', { personId: p4.id, sacramentType: 'baptism', date: '1950-01-01', entryNumber: 'Vol 3 p 12 no 7', ...clergy }, A.token);
  assert.equal(manual.status, 201, JSON.stringify(manual.body));
  assert.equal(manual.body.entryNumber, 'Vol 3 p 12 no 7');
  const p5 = await createPerson(A.token, { firstName: 'Manual', lastName: 'Taken' });
  const taken = await s.call('POST', '/sacraments', { personId: p5.id, sacramentType: 'baptism', date: '1950-01-02', entryNumber: 'Vol 3 p 12 no 7', ...clergy }, A.token);
  assert.equal(taken.status, 409);
  // Each paper book numbers its own entries: the same number is fine in another register
  const otherBook = await s.call('POST', '/sacraments', { personId: p5.id, sacramentType: 'first_communion', date: '1958-05-01', entryNumber: 'Vol 3 p 12 no 7', ...clergy }, A.token);
  assert.equal(otherBook.status, 201, JSON.stringify(otherBook.body));
  // A profession of faith shares the Baptism register's numbering
  const p6 = await createPerson(A.token, { firstName: 'Received', lastName: 'Convert' });
  const pof = await s.call('POST', '/sacraments', { personId: p6.id, sacramentType: 'profession_of_faith', date: '1960-04-01', entryNumber: 'Vol 3 p 12 no 7', ...clergy }, A.token);
  assert.equal(pof.status, 409);
});

test('register order is numeric (2 before 10)', async () => {
  const made: string[] = [];
  for (let i = 0; i < 11; i++) {
    const p = await createPerson(A.token, { firstName: `Order${i}`, lastName: 'Test' });
    const e = await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'first_communion', date: '2012-05-0' + ((i % 9) + 1), ...clergy }, A.token);
    made.push(e.body.entryNumber);
  }
  const reg = await s.call('GET', '/sacraments/register/first_communion?year=2012', undefined, A.token);
  const nums = (reg.body as any[]).map((e) => Number(String(e.entryNumber).split('-')[2]));
  assert.deepEqual(nums, [...nums].sort((a, b) => a - b));
  assert.equal(nums.length, 11);
});

test('a new baptism entry needs birth date, birthplace, and a parent (canon 877)', async () => {
  const p = await createPerson(A.token, { firstName: 'Missing', lastName: 'Facts' });
  const r = await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'baptism', date: '2021-03-15', ...clergy }, A.token);
  assert.equal(r.status, 400);
  assert.ok(r.body.error);
});

test('a sacrament received once cannot be entered twice', async () => {
  const p = await createPerson(A.token, { firstName: 'Twice', lastName: 'Baptized', ...born });
  assert.equal((await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'baptism', date: '2021-03-15', ...clergy }, A.token)).status, 201);
  assert.equal((await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'baptism', date: '2021-04-15', ...clergy }, A.token)).status, 409);
});

test('recording a baptism fills in the person record', async () => {
  const p = await createPerson(A.token, { firstName: 'Baptism', lastName: 'Sync', ...born });
  const e = await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'baptism', date: '2021-03-15', ...clergy, details: { sponsors: 'Godparent Example and Godparent Demo' } }, A.token);
  assert.equal(e.status, 201);
  const after = await s.call('GET', `/persons/${p.id}`, undefined, A.token);
  const person = after.body.person;
  assert.equal(person.baptismDate, '2021-03-15');
  assert.equal(person.baptismChurch, clergy.church);
  assert.equal(person.baptismEntryNumber, e.body.entryNumber);
  assert.equal(person.baptismSponsors, 'Godparent Example and Godparent Demo');
  assert.equal(person.isBaptizedHere, true);
  assert.equal(person.baptismParishId, A.user.parishId);
});

test('confirmation of someone baptized at another platform parish sends a digital notice; first communion sends none', async () => {
  const james = await findPerson(s, A.token, 'James', 'Example');
  const fc = await createPerson(A.token, { firstName: 'Communion', lastName: 'Only', baptismChurch: 'Holy Sample Parish', baptismParishId: B.user.parishId, baptismDate: '2015-01-01' });
  const fcEvent = await s.call('POST', '/sacraments', { personId: fc.id, sacramentType: 'first_communion', date: '2023-05-05', ...clergy }, A.token);
  assert.equal(fcEvent.status, 201);
  assert.deepEqual(fcEvent.body.notificationIds ?? [], []);

  const conf = await createPerson(A.token, { firstName: 'Confirmed', lastName: 'Elsewhere', baptismChurch: 'Holy Sample Parish', baptismParishId: B.user.parishId, baptismDate: '2010-01-01' });
  const r = await s.call('POST', '/sacraments', { personId: conf.id, sacramentType: 'confirmation', date: '2025-04-26', church: clergy.church, minister: 'Most Rev. Richard Roe', ministerType: 'bishop', details: { confirmationName: 'Francis' } }, A.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.notificationIds.length, 1);
  const updated = await s.call('GET', `/persons/${conf.id}`, undefined, A.token);
  assert.equal(updated.body.person.confirmationName, 'Francis');

  const n = await s.call('GET', `/notifications/${r.body.notificationIds[0]}`, undefined, A.token);
  assert.equal(n.body.direction, 'outgoing');
  assert.equal(n.body.method, 'digital');
  assert.ok(String(n.body.receivingParishName).startsWith(B.parish.name));
  assert.equal(n.body.status, 'pending');
  void james;
});

test('confirmation of someone whose baptismal parish is unknown warns the user', async () => {
  const p = await createPerson(A.token, { firstName: 'Unknown', lastName: 'Baptism' });
  const r = await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'confirmation', date: '2025-04-26', church: clergy.church, minister: 'Most Rev. Richard Roe', ministerType: 'bishop' }, A.token);
  assert.equal(r.status, 201);
  assert.ok(r.body.warnings.length >= 1, 'a warning tells the secretary a notice could not be created');
});

test('notification workflow: send, receive, record; illegal steps refused', async () => {
  const conf = await createPerson(A.token, { firstName: 'Workflow', lastName: 'Notice', baptismChurch: 'Holy Sample Parish', baptismParishId: B.user.parishId, baptismDate: '2011-01-01' });
  const r = await s.call('POST', '/sacraments', { personId: conf.id, sacramentType: 'confirmation', date: '2025-04-26', church: clergy.church, minister: 'Most Rev. Richard Roe', ministerType: 'bishop' }, A.token);
  const id = r.body.notificationIds[0];

  assert.ok([404, 409].includes((await s.call('POST', `/notifications/${id}/receive`, undefined, B.token)).status), 'cannot receive before it is sent');
  assert.equal((await s.call('POST', `/notifications/${id}/send`, undefined, B.token)).status, 404, 'only the sender sends');
  const sent = await s.call('POST', `/notifications/${id}/send`, undefined, A.token);
  assert.equal(sent.status, 200);
  assert.equal(sent.body.status, 'sent');
  assert.ok(sent.body.personName, 'the response is a full item, not a blank');
  assert.equal((await s.call('POST', `/notifications/${id}/send`, undefined, A.token)).status, 409);

  const pending = await s.call('GET', '/notifications/pending-count', undefined, B.token);
  assert.ok(pending.body.incoming >= 1);
  const incoming = await s.call('GET', '/notifications?direction=incoming', undefined, B.token);
  const item = incoming.body.data.find((x: any) => x.id === id);
  assert.ok(item);
  assert.equal(item.direction, 'incoming');
  assert.equal(item.personId ?? null, null, 'the receiver does not get a link into the sender\'s records');

  const received = await s.call('POST', `/notifications/${id}/receive`, undefined, B.token);
  assert.equal(received.body.status, 'received');
  const local = await createPerson(B.token, { firstName: 'Workflow', lastName: 'Notice' });
  const recorded = await s.call('POST', `/notifications/${id}/record`, { localPersonId: local.id }, B.token);
  assert.equal(recorded.status, 200, JSON.stringify(recorded.body));
  assert.equal(recorded.body.status, 'recorded');
  const localAfter = await s.call('GET', `/persons/${local.id}`, undefined, B.token);
  assert.match(localAfter.body.person.notes || '', /onfirm/, 'a notation is added to the baptism record');
  assert.equal((await s.call('POST', `/notifications/${id}/record`, {}, B.token)).status, 409);
});

test('a paper notice that arrived by mail can be logged', async () => {
  const r = await s.call('POST', '/notifications/incoming', {
    sendingParishName: 'Our Lady of Placeholder', sacramentType: 'marriage', eventDate: '2024-06-01', personName: 'Someone Example',
    eventDetails: { church: 'Our Lady of Placeholder', spouseName: 'Partner Example' },
  }, A.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.direction, 'incoming');
  assert.equal(r.body.status, 'received');
  assert.equal(r.body.method, 'paper');
  assert.equal((await s.call('POST', '/notifications/incoming', { sacramentType: 'marriage' }, A.token)).status, 400);
});

test('marriage notifies both spouses\' baptismal parishes', async () => {
  const bride = await createPerson(A.token, { firstName: 'Bride', lastName: 'Example', baptismChurch: 'Holy Sample Parish', baptismParishId: B.user.parishId, baptismDate: '1995-01-01' });
  const groom = await createPerson(A.token, { firstName: 'Groom', lastName: 'Demo', baptismChurch: 'Holy Sample Parish', baptismParishId: B.user.parishId, baptismDate: '1994-01-01' });
  const r = await s.call('POST', '/sacraments', {
    personId: bride.id, sacramentType: 'marriage', date: '2024-06-15', ...clergy,
    details: { spousePersonId: groom.id, witnesses: 'Witness One and Witness Two' },
  }, A.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.notificationIds.length, 2);
  const groomView = await s.call('GET', `/persons/${groom.id}`, undefined, A.token);
  assert.ok(groomView.body.relatedEvents.some((e: any) => e.id === r.body.id), 'the spouse sees the marriage on their record');

  const early = await s.call('POST', `/sacraments/${r.body.id}/annulment`, { annulmentDate: '2020-01-01' }, A.token);
  assert.equal(early.status, 400, 'annulment cannot predate the marriage');
  const ann = await s.call('POST', `/sacraments/${r.body.id}/annulment`, { annulmentDate: '2026-01-10' }, A.token);
  assert.equal(ann.status, 200, JSON.stringify(ann.body));
  assert.equal(ann.body.notificationIds.length, 2);
  const again = await s.call('POST', `/sacraments/${r.body.id}/annulment`, { annulmentDate: '2026-02-10' }, A.token);
  assert.equal(again.status, 409, 'recorded once');
});

test('register entries can be corrected and annotated, with an audit trail', async () => {
  const p = await createPerson(A.token, { firstName: 'Correct', lastName: 'Me', ...born });
  const e = await s.call('POST', '/sacraments', { personId: p.id, sacramentType: 'baptism', date: '2018-02-02', ...clergy }, A.token);
  const fixed = await s.call('PUT', `/sacraments/${e.body.id}`, { minister: 'Fr. Michael Sample' }, A.token);
  assert.equal(fixed.status, 200);
  assert.equal(fixed.body.minister, 'Fr. Michael Sample');
  assert.equal(fixed.body.church, clergy.church);
  const note = await s.call('POST', `/sacraments/${e.body.id}/annotate`, { annotation: 'Name corrected per parent affidavit' }, A.token);
  assert.equal(note.status, 200);
  assert.match(note.body.remarks, /affidavit/);
  assert.equal((await s.call('POST', `/sacraments/${e.body.id}/annotate`, {}, A.token)).status, 400);
  const audit = await s.call('GET', `/admin/audit?entityId=${e.body.id}`, undefined, A.token);
  assert.ok(audit.body.data.length >= 2);
  const correction = audit.body.data.find((x: any) => x.action === 'update');
  assert.ok(correction, 'the correction is in the history');
  assert.equal(correction.personName, 'Correct Me');
  // One person's whole history: their record and every entry
  const forPerson = await s.call('GET', `/admin/audit?personId=${p.id}`, undefined, A.token);
  const kinds = new Set(forPerson.body.data.map((x: any) => `${x.entityType}:${x.action}`));
  for (const k of ['person:create', 'sacramental_event:create', 'sacramental_event:update', 'sacramental_event:annotate']) {
    assert.ok(kinds.has(k), `history includes ${k}`);
  }
  const other = await s.call('GET', `/admin/audit?personId=${p.id}`, undefined, B.token);
  assert.equal(other.body.total, 0, 'another parish sees none of it');
});

test('PDFs: certificate, register, and notification letter are real PDFs', async () => {
  const maria = await findPerson(s, A.token, 'Maria', 'Sample');
  for (const p of [`/export/certificate/baptism/${maria.id}`, '/export/register/baptism/2015']) {
    const r = await s.call('GET', p, undefined, A.token);
    assert.equal(r.status, 200, p);
    assert.equal(r.bytes!.subarray(0, 4).toString(), '%PDF', p);
  }
  const notes = await s.call('GET', '/notifications?direction=outgoing', undefined, A.token);
  const letter = await s.call('GET', `/export/notification-letter/${notes.body.data[0].id}`, undefined, A.token);
  assert.equal(letter.status, 200);
  assert.equal(letter.bytes!.subarray(0, 4).toString(), '%PDF');
});

test('dashboard stats load', async () => {
  const r = await s.call('GET', '/dashboard/stats', undefined, A.token);
  assert.equal(r.status, 200);
  assert.ok(r.body.totalPersons >= 5);
  assert.ok(r.body.eventCounts);
  assert.ok(Array.isArray(r.body.recentEntries));
  for (const n of r.body.pendingOutgoingNotifications) assert.ok(n.receivingParishName, 'receiving parish name is always filled');
});
