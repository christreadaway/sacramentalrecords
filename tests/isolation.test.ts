// One parish must never see or change another parish's records.
// Parish A (St. Example) and parish B (Holy Sample) both use the same install.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findPerson, startServer, TestServer, USERS } from './helpers.js';

let s: TestServer;
let A: any, B: any;
let maria: any;
let mariaEventId: string;
let outgoingNotificationId: string;

before(async () => {
  s = await startServer();
  A = await s.login(USERS.adminA);
  B = await s.login(USERS.adminB);
  maria = await findPerson(s, A.token, 'Maria', 'Sample');
  const detail = await s.call('GET', `/persons/${maria.id}`, undefined, A.token);
  mariaEventId = detail.body.events[0].id;
  const notes = await s.call('GET', '/notifications?direction=outgoing', undefined, A.token);
  outgoingNotificationId = notes.body.data[0].id;
});
after(async () => s?.stop());

test('person lists and searches show only my parish', async () => {
  const a = await s.call('GET', '/persons?limit=500', undefined, A.token);
  const b = await s.call('GET', '/persons?limit=500', undefined, B.token);
  const aIds = new Set(a.body.data.map((p: any) => p.id));
  assert.ok(a.body.total >= 5);
  assert.ok(b.body.data.every((p: any) => !aIds.has(p.id)));
  const search = await s.call('GET', '/persons?search=Maria', undefined, B.token);
  assert.equal(search.body.data.filter((p: any) => p.id === maria.id).length, 0);
  const quick = await s.call('GET', '/dashboard/quick-search?q=Maria', undefined, B.token);
  assert.ok(Array.isArray(quick.body));
  assert.equal(quick.body.filter((p: any) => p.id === maria.id).length, 0);
  const legacy = await s.call('GET', '/persons/search/Maria', undefined, B.token);
  assert.equal((legacy.body as any[]).filter((p: any) => p.id === maria.id).length, 0);
});

test("another parish cannot read, change, or delete my person record", async () => {
  assert.equal((await s.call('GET', `/persons/${maria.id}`, undefined, B.token)).status, 404);
  assert.equal((await s.call('PUT', `/persons/${maria.id}`, { notes: 'tampered' }, B.token)).status, 404);
  assert.equal((await s.call('DELETE', `/persons/${maria.id}`, undefined, B.token)).status, 404);
  const still = await s.call('GET', `/persons/${maria.id}`, undefined, A.token);
  assert.notEqual(still.body.person.notes, 'tampered');
});

test('another parish cannot read or change my register entries', async () => {
  assert.equal((await s.call('GET', `/sacraments/${mariaEventId}`, undefined, B.token)).status, 404);
  assert.equal((await s.call('PUT', `/sacraments/${mariaEventId}`, { remarks: 'tampered' }, B.token)).status, 404);
  assert.equal((await s.call('POST', `/sacraments/${mariaEventId}/annotate`, { annotation: 'tampered' }, B.token)).status, 404);
  const list = await s.call('GET', '/sacraments?limit=500', undefined, B.token);
  assert.ok(list.body.data.every((e: any) => e.id !== mariaEventId));
  const reg = await s.call('GET', '/sacraments/register/baptism?year=2015', undefined, B.token);
  assert.ok((reg.body as any[]).every((e: any) => e.eventId !== mariaEventId));
  const years = await s.call('GET', '/dashboard/register-years/baptism', undefined, B.token);
  assert.ok(!(years.body as number[]).includes(2015), 'parish B has no 2015 baptisms');
});

test("another parish cannot record a sacrament for my parishioner", async () => {
  const r = await s.call('POST', '/sacraments', {
    personId: maria.id, sacramentType: 'confirmation', date: '2024-05-05', church: 'Holy Sample Parish', minister: 'Fr. Sample', ministerType: 'priest',
  }, B.token);
  assert.ok([400, 404].includes(r.status), `expected 400/404, got ${r.status}`);
});

test('PDFs and letters are only for the parish that keeps the record', async () => {
  assert.equal((await s.call('GET', `/export/certificate/baptism/${maria.id}`, undefined, B.token)).status, 404);
  const own = await s.call('GET', `/export/certificate/baptism/${maria.id}`, undefined, A.token);
  assert.equal(own.status, 200);
  assert.match(own.headers.get('content-type') || '', /pdf/);
  assert.equal((await s.call('GET', `/export/notification-letter/${outgoingNotificationId}`, undefined, B.token)).status, 404);
});

test('dashboard counts are per parish', async () => {
  const a = await s.call('GET', '/dashboard/stats', undefined, A.token);
  const b = await s.call('GET', '/dashboard/stats', undefined, B.token);
  assert.equal(a.body.parish.id, A.user.parishId);
  assert.equal(b.body.parish.id, B.user.parishId);
  assert.notEqual(a.body.totalPersons, b.body.totalPersons);
});

test('our-parish settings: only my parish, only administrators', async () => {
  const sec = await s.login(USERS.secretaryA);
  const mine = await s.call('GET', '/parishes/our-parish', undefined, A.token);
  assert.equal(mine.body.id, A.user.parishId);
  assert.equal((await s.call('PUT', '/parishes/our-parish', { name: 'Renamed' }, sec.token)).status, 403);
  // The old endpoint that let anyone rename any parish is gone
  const old = await s.call('PUT', `/parishes/${B.user.parishId}`, { name: 'Hijacked' }, A.token);
  assert.ok([404, 405, 410].includes(old.status), `got ${old.status}`);
  const bParish = await s.call('GET', '/parishes/our-parish', undefined, B.token);
  assert.notEqual(bParish.body.name, 'Hijacked');
});

test('scanned books and review items are per parish', async () => {
  const b = await s.call('GET', '/documents/uploads', undefined, B.token);
  assert.equal(b.status, 200);
  const a = await s.call('GET', '/documents/uploads', undefined, A.token);
  const aIds = new Set((a.body.data || []).map((u: any) => u.id));
  assert.ok((b.body.data || []).every((u: any) => !aIds.has(u.id)));
});
