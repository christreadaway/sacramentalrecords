// Sign-in, registration rules, staff management, backups, audit trail, record requests.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { ROOT, startServer, TestServer, USERS } from './helpers.js';

let s: TestServer;
let A: any, SEC: any, B: any;

before(async () => {
  s = await startServer();
  A = await s.login(USERS.adminA);
  SEC = await s.login(USERS.secretaryA);
  B = await s.login(USERS.adminB);
});
after(async () => s?.stop());

test('sign-in rejects bad credentials with one generic message', async () => {
  let r = await s.call('POST', '/auth/login', { email: USERS.adminA, password: 'wrong-password' });
  assert.equal(r.status, 401);
  assert.equal(r.body.error, 'Invalid email or password');
  assert.ok(r.body.requestId);
  r = await s.call('POST', '/auth/login', { email: 'nobody@example.org', password: 'wrong-password' });
  assert.equal(r.status, 401);
  assert.equal(r.body.error, 'Invalid email or password');
});

test('every records endpoint requires sign-in', async () => {
  for (const p of ['/persons', '/sacraments', '/notifications', '/dashboard/stats', '/parishes', '/documents/uploads', '/staff', '/admin/audit', '/record-requests', '/export/register/baptism/2015']) {
    const r = await s.call('GET', p);
    assert.equal(r.status, 401, `${p} should need sign-in`);
  }
  const bad = await s.call('GET', '/persons', undefined, 'not-a-token');
  assert.equal(bad.status, 401);
});

test('/me returns the user and parish', async () => {
  const r = await s.call('GET', '/auth/me', undefined, A.token);
  assert.equal(r.status, 200);
  assert.equal(r.body.user.email, USERS.adminA);
  assert.equal(r.body.user.role, 'admin');
  assert.equal(r.body.parish.id, A.user.parishId);
  assert.equal(r.body.user.passwordHash, undefined);
});

test('nobody can join a parish by email domain alone', async () => {
  const r = await s.call('POST', '/auth/register', {
    email: 'intruder@parish-a.example.org', password: 'long-enough-1', firstName: 'In', lastName: 'Truder', parishName: 'Anything',
  });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /invitation/);
});

test('passwords must be at least 10 characters', async () => {
  const r = await s.call('POST', '/auth/register', { email: 'short@example.net', password: 'short', firstName: 'A', lastName: 'B', parishName: 'P' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /10 characters/);
});

test('free email domains never claim or share a parish', async () => {
  const one = await s.call('POST', '/auth/register', { email: 'office1@gmail.com', password: 'long-enough-1', firstName: 'O', lastName: 'One', parishName: 'Free Mail Parish One' });
  const two = await s.call('POST', '/auth/register', { email: 'office2@gmail.com', password: 'long-enough-1', firstName: 'O', lastName: 'Two', parishName: 'Free Mail Parish Two' });
  assert.equal(one.status, 201);
  assert.equal(two.status, 201);
  assert.notEqual(one.body.user.parishId, two.body.user.parishId);
  assert.equal(one.body.user.role, 'admin');
  const dom = await s.call('GET', '/auth/check-domain/gmail.com');
  assert.deepEqual({ claimed: dom.body.claimed, publicDomain: dom.body.publicDomain }, { claimed: false, publicDomain: true });
  // The second parish cannot see the first one's people
  const list = await s.call('GET', '/persons', undefined, two.body.token);
  assert.equal(list.body.total, 0);
});

test('duplicate email cannot register twice', async () => {
  const r = await s.call('POST', '/auth/register', { email: USERS.adminA, password: 'long-enough-1', firstName: 'A', lastName: 'B', parishName: 'P' });
  assert.equal(r.status, 409);
});

test('staff invitation flow: invite, register with matching email, joins with the invited role', async () => {
  const denied = await s.call('POST', '/staff/invitations', { email: 'helper@parish-a.example.org', role: 'secretary' }, SEC.token);
  assert.equal(denied.status, 403, 'secretaries cannot invite');

  const inv = await s.call('POST', '/staff/invitations', { email: 'helper@parish-a.example.org', role: 'pastor' }, A.token);
  assert.equal(inv.status, 201);
  assert.ok(inv.body.registrationLink.includes(inv.body.token));

  const dupe = await s.call('POST', '/staff/invitations', { email: 'helper@parish-a.example.org', role: 'pastor' }, A.token);
  assert.equal(dupe.status, 409);

  const look = await s.call('GET', `/auth/invitation/${inv.body.token}`);
  assert.equal(look.body.kind, 'staff');
  assert.equal(look.body.role, 'pastor');

  const wrongEmail = await s.call('POST', '/auth/register', { email: 'other@parish-a.example.org', password: 'long-enough-1', firstName: 'H', lastName: 'P', invitationToken: inv.body.token });
  assert.equal(wrongEmail.status, 400);

  const ok = await s.call('POST', '/auth/register', { email: 'helper@parish-a.example.org', password: 'long-enough-1', firstName: 'Helper', lastName: 'Person', invitationToken: inv.body.token });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.user.parishId, A.user.parishId);
  assert.equal(ok.body.user.role, 'pastor');

  const reuse = await s.call('POST', '/auth/register', { email: 'helper2@parish-a.example.org', password: 'long-enough-1', firstName: 'H', lastName: 'P', invitationToken: inv.body.token });
  assert.equal(reuse.status, 400, 'an invitation works once');

  const staff = await s.call('GET', '/staff', undefined, SEC.token);
  assert.ok(staff.body.some((u: any) => u.email === 'helper@parish-a.example.org'));
  assert.ok(staff.body.every((u: any) => !('passwordHash' in u) && !('password_hash' in u)));
});

test('revoked invitations stop working; other parishes cannot touch them', async () => {
  const inv = await s.call('POST', '/staff/invitations', { email: 'later@parish-a.example.org' }, A.token);
  assert.equal((await s.call('POST', `/staff/invitations/${inv.body.id}/revoke`, undefined, B.token)).status, 404);
  assert.equal((await s.call('POST', `/staff/invitations/${inv.body.id}/revoke`, undefined, A.token)).status, 200);
  assert.equal((await s.call('GET', `/auth/invitation/${inv.body.token}`)).status, 404);
  const reg = await s.call('POST', '/auth/register', { email: 'later@parish-a.example.org', password: 'long-enough-1', firstName: 'L', lastName: 'R', invitationToken: inv.body.token });
  assert.equal(reg.status, 400);
});

test('a parish always keeps an active administrator; deactivated users are locked out at once', async () => {
  assert.equal((await s.call('PUT', `/staff/${A.user.id}/role`, { role: 'secretary' }, A.token)).status, 409);
  assert.equal((await s.call('POST', `/staff/${A.user.id}/deactivate`, undefined, A.token)).status, 400);
  assert.equal((await s.call('POST', `/staff/${SEC.user.id}/deactivate`, undefined, B.token)).status, 404, 'other parish');
  assert.equal((await s.call('PUT', `/staff/${SEC.user.id}/role`, { role: 'owner' }, A.token)).status, 400);

  const inv = await s.call('POST', '/staff/invitations', { email: 'temp@parish-a.example.org', role: 'secretary' }, A.token);
  const temp = await s.call('POST', '/auth/register', { email: 'temp@parish-a.example.org', password: 'long-enough-1', firstName: 'T', lastName: 'Emp', invitationToken: inv.body.token });
  assert.equal((await s.call('POST', `/staff/${temp.body.user.id}/deactivate`, undefined, A.token)).body.isActive, false);
  assert.equal((await s.call('GET', '/persons', undefined, temp.body.token)).status, 401, 'existing token stops working');
  const login = await s.call('POST', '/auth/login', { email: 'temp@parish-a.example.org', password: 'long-enough-1' });
  assert.equal(login.status, 401);
  assert.match(login.body.error, /deactivated/);
  assert.equal((await s.call('POST', `/staff/${temp.body.user.id}/reactivate`, undefined, A.token)).body.isActive, true);
  assert.equal((await s.call('GET', '/persons', undefined, temp.body.token)).status, 200);
});

test('change password', async () => {
  const inv = await s.call('POST', '/staff/invitations', { email: 'pw@parish-a.example.org' }, A.token);
  const u = await s.call('POST', '/auth/register', { email: 'pw@parish-a.example.org', password: 'first-password', firstName: 'P', lastName: 'W', invitationToken: inv.body.token });
  assert.equal((await s.call('POST', '/auth/change-password', { currentPassword: 'nope-nope-nope', newPassword: 'second-password' }, u.body.token)).status, 400);
  assert.equal((await s.call('POST', '/auth/change-password', { currentPassword: 'first-password', newPassword: 'short' }, u.body.token)).status, 400);
  assert.equal((await s.call('POST', '/auth/change-password', { currentPassword: 'first-password', newPassword: 'second-password' }, u.body.token)).status, 200);
  assert.equal((await s.call('POST', '/auth/login', { email: 'pw@parish-a.example.org', password: 'second-password' })).status, 200);
  assert.equal((await s.call('POST', '/auth/login', { email: 'pw@parish-a.example.org', password: 'first-password' })).status, 401);
});

test('password reset links: admin only, same parish, one use, hashed in storage', async () => {
  const inv = await s.call('POST', '/staff/invitations', { email: 'forgot@parish-a.example.org' }, A.token);
  const u = await s.call('POST', '/auth/register', { email: 'forgot@parish-a.example.org', password: 'original-pass', firstName: 'For', lastName: 'Got', invitationToken: inv.body.token });
  assert.equal((await s.call('POST', `/staff/${u.body.user.id}/password-reset`, undefined, SEC.token)).status, 403);
  assert.equal((await s.call('POST', `/staff/${u.body.user.id}/password-reset`, undefined, B.token)).status, 404);
  const made = await s.call('POST', `/staff/${u.body.user.id}/password-reset`, undefined, A.token);
  assert.equal(made.status, 201);
  const token = new URL(made.body.resetLink, 'http://x').searchParams.get('token')!;
  // The token is not stored as-is, and it is not an invitation
  const dbFile = path.join(s.dir, 'data', 'srms.db');
  const raw = new Database(dbFile, { readonly: true });
  assert.equal((raw.prepare('SELECT COUNT(*) c FROM invitations WHERE token = ?').get(token) as any).c, 0);
  raw.close();
  assert.equal((await s.call('GET', `/auth/invitation/${token}`)).status, 404);
  const look = await s.call('GET', `/auth/password-reset/${token}`);
  assert.equal(look.body.email, 'forgot@parish-a.example.org');
  assert.equal((await s.call('POST', '/auth/password-reset', { token, newPassword: 'short' })).status, 400);
  const done = await s.call('POST', '/auth/password-reset', { token, newPassword: 'brand-new-pass' });
  assert.equal(done.status, 200);
  assert.ok(done.body.token, 'signed in after reset');
  assert.equal((await s.call('POST', '/auth/login', { email: 'forgot@parish-a.example.org', password: 'brand-new-pass' })).status, 200);
  assert.equal((await s.call('POST', '/auth/login', { email: 'forgot@parish-a.example.org', password: 'original-pass' })).status, 401);
  assert.equal((await s.call('POST', '/auth/password-reset', { token, newPassword: 'another-pass-1' })).status, 400, 'works once');
  // A newer link replaces an older one
  const first = await s.call('POST', `/staff/${u.body.user.id}/password-reset`, undefined, A.token);
  await s.call('POST', `/staff/${u.body.user.id}/password-reset`, undefined, A.token);
  const firstToken = new URL(first.body.resetLink, 'http://x').searchParams.get('token')!;
  assert.equal((await s.call('GET', `/auth/password-reset/${firstToken}`)).status, 404);
});

test('command line reset link for a locked-out administrator', async () => {
  const out = execFileSync(process.execPath, ['--import', 'tsx', 'src/server/db/reset-password.ts', USERS.adminB], { env: s.env, cwd: ROOT }).toString();
  const m = /reset-password\?token=([a-f0-9]{64})/.exec(out);
  assert.ok(m, out);
  const done = await s.call('POST', '/auth/password-reset', { token: m![1], newPassword: 'admin-b-new-pass' });
  assert.equal(done.status, 200);
  assert.equal(done.body.user.email, USERS.adminB);
  B = await s.login(USERS.adminB, 'admin-b-new-pass');
});

test('parish backup holds only that parish and updates the reminder', async () => {
  assert.equal((await s.call('GET', '/admin/backup', undefined, SEC.token)).status, 403);
  const before = await s.call('GET', '/admin/backup/status', undefined, A.token);
  assert.equal(before.body.backupRecommended, true);

  const r = await s.call('GET', '/admin/backup', undefined, A.token);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition') || '', /attachment/);
  const file = path.join(s.dir, 'downloaded.db');
  fs.writeFileSync(file, r.bytes!);
  const copy = new Database(file, { readonly: true });
  try {
    assert.equal(copy.pragma('integrity_check', { simple: true }), 'ok');
    const parishIds = copy.prepare('SELECT DISTINCT parish_id FROM persons').all().map((x: any) => x.parish_id);
    assert.deepEqual(parishIds, [A.user.parishId]);
    const eventParishes = copy.prepare('SELECT DISTINCT parish_id FROM sacramental_events').all().map((x: any) => x.parish_id);
    assert.deepEqual(eventParishes, [A.user.parishId]);
    const users = copy.prepare('SELECT parish_id FROM users').all() as any[];
    assert.ok(users.every((u) => u.parish_id === A.user.parishId));
    assert.ok((copy.prepare('SELECT COUNT(*) c FROM persons').get() as any).c >= 5);
  } finally {
    copy.close();
  }
  const after = await s.call('GET', '/admin/backup/status', undefined, A.token);
  assert.equal(after.body.backupRecommended, false);
  assert.equal(after.body.daysSinceBackup, 0);
  // The temporary file is cleaned up
  const tmp = path.join(s.dir, 'backups', 'tmp');
  assert.equal(fs.existsSync(tmp) ? fs.readdirSync(tmp).length : 0, 0);
});

test('audit trail is parish-scoped and restricted to admin or pastor', async () => {
  assert.equal((await s.call('GET', '/admin/audit', undefined, SEC.token)).status, 403);
  const a = await s.call('GET', '/admin/audit?limit=200', undefined, A.token);
  assert.equal(a.status, 200);
  assert.ok(a.body.data.some((e: any) => e.action === 'login'));
  const b = await s.call('GET', '/admin/audit?limit=200', undefined, B.token);
  const aIds = new Set(a.body.data.map((e: any) => e.id));
  assert.ok(b.body.data.every((e: any) => !aIds.has(e.id)), 'no shared audit rows');
});

test('record requests: counts route works, scoped, state machine enforced', async () => {
  const counts = await s.call('GET', '/record-requests/counts', undefined, A.token);
  assert.equal(counts.status, 200);
  assert.equal(typeof counts.body.incomingPending, 'number');

  const created = await s.call('POST', '/record-requests', {
    targetParishId: B.user.parishId, personFirstName: 'Test', personLastName: 'Person', personDob: '2000-01-02', sacramentType: 'baptism',
  }, A.token);
  assert.equal(created.status, 201);
  assert.equal(created.body.direction, 'outgoing');
  assert.equal(created.body.targetParishName, B.parish.name);

  assert.equal((await s.call('POST', '/record-requests', { targetParishId: A.user.parishId, personFirstName: 'T', personLastName: 'P', sacramentType: 'baptism' }, A.token)).status, 400);
  assert.equal((await s.call('POST', '/record-requests', { targetParishName: 'Paper Parish', personFirstName: 'T', personLastName: 'P', sacramentType: 'nonsense' }, A.token)).status, 400);
  assert.equal((await s.call('POST', '/record-requests', { personFirstName: 'T', personLastName: 'P', sacramentType: 'baptism' }, A.token)).status, 400);

  const third = await s.call('POST', '/auth/register', { email: 'third@third-parish.example.org', password: 'long-enough-1', firstName: 'T', lastName: 'P', parishName: 'Third Parish' });
  assert.equal((await s.call('GET', `/record-requests/${created.body.id}`, undefined, third.body.token)).status, 404);

  const incoming = await s.call('GET', '/record-requests?direction=incoming', undefined, B.token);
  assert.ok(incoming.body.data.some((x: any) => x.id === created.body.id && x.direction === 'incoming'));

  const data = { date: '2000-03-04', church: 'Holy Sample Parish', minister: 'Fr. Sample', entryNumber: '2000-BAP-001' };
  assert.equal((await s.call('POST', `/record-requests/${created.body.id}/fulfill`, { responseData: data }, A.token)).status, 404, 'requester cannot fulfill');
  assert.equal((await s.call('POST', `/record-requests/${created.body.id}/fulfill`, {}, B.token)).status, 400);
  const done = await s.call('POST', `/record-requests/${created.body.id}/fulfill`, { responseData: data }, B.token);
  assert.equal(done.status, 200);
  assert.equal(done.body.status, 'fulfilled');
  assert.equal(done.body.responseData.sacramentType, 'baptism');
  assert.equal((await s.call('POST', `/record-requests/${created.body.id}/cancel`, undefined, A.token)).status, 409);
  assert.equal((await s.call('POST', `/record-requests/${created.body.id}/deny`, undefined, B.token)).status, 409);
});

test('parish invitations create a new parish, never join the inviter', async () => {
  const inv = await s.call('POST', '/record-requests/invite', { email: 'office@new-parish.example.org', parishName: 'New Example Parish' }, A.token);
  assert.equal(inv.status, 201);
  assert.equal((await s.call('POST', '/record-requests/invite', { email: 'someone@parish-b.example.org', parishName: 'B' }, A.token)).status, 409);
  const sent = await s.call('GET', '/record-requests/invitations/sent', undefined, A.token);
  assert.ok(sent.body.some((x: any) => x.id === inv.body.id && x.registrationLink));
  const reg = await s.call('POST', '/auth/register', { email: 'office@new-parish.example.org', password: 'long-enough-1', firstName: 'O', lastName: 'F', invitationToken: inv.body.token });
  assert.equal(reg.status, 201);
  assert.notEqual(reg.body.user.parishId, A.user.parishId);
  assert.equal(reg.body.parish.name, 'New Example Parish');
  assert.equal(reg.body.user.role, 'admin');
});

test('diagnostics: server info, recent logs for admins, JSON 404 for unknown API paths', async () => {
  const info = await s.call('GET', '/logs/info', undefined, A.token);
  assert.equal(info.status, 200);
  assert.equal(info.body.schemaVersion, info.body.databaseSchemaVersion);
  assert.equal((await s.call('GET', '/logs/recent', undefined, SEC.token)).status, 403);
  assert.equal((await s.call('GET', '/logs/recent', undefined, A.token)).status, 200);
  const nf = await s.call('GET', '/does-not-exist', undefined, A.token);
  assert.equal(nf.status, 404);
  assert.ok(nf.body.error);
  const client = await s.call('POST', '/logs/client', { level: 'error', message: 'test client error', route: '/x' });
  assert.ok([200, 204].includes(client.status));
});

test('log files never contain passwords or names', async () => {
  const logDir = path.join(s.dir, 'logs');
  const text = fs.readdirSync(logDir).map((f) => fs.readFileSync(path.join(logDir, f), 'utf8')).join('\n');
  for (const secret of ['sacraments123', 'long-enough-1', 'Maria', 'Isabella', 'Helper Person']) {
    assert.ok(!text.includes(secret), `logs must not contain ${secret}`);
  }
});
