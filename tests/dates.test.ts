// Calendar dates must never shift a day, whatever the computer's time zone.
process.env.TZ = 'America/Chicago';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, formatDateLong, yearsBetween, yearOf, formatDateTime } from '../src/client/utils/dates.js';

test('date-only values print as the same calendar day in the Americas', () => {
  assert.equal(formatDate('2015-03-15'), '3/15/2015');
  assert.equal(formatDate('2015-01-01'), '1/1/2015');
  assert.equal(formatDateLong('2015-03-15'), 'March 15, 2015');
  assert.equal(formatDateLong('1999-12-31'), 'December 31, 1999');
  // A naive implementation would print March 14 here
  assert.notEqual(new Date('2015-03-15').getDate(), 15, 'sanity: the time zone trap is real in this zone');
});

test('empty and unparseable input', () => {
  assert.equal(formatDate(null), '');
  assert.equal(formatDate(''), '');
  assert.equal(formatDate('unknown'), 'unknown');
  assert.equal(yearOf(null), null);
});

test('age at an event counts whole years', () => {
  assert.equal(yearsBetween('2010-05-05', '2024-05-04'), 13);
  assert.equal(yearsBetween('2010-05-05', '2024-05-05'), 14);
  assert.equal(yearsBetween(null, '2024-05-05'), null);
  assert.equal(yearOf('2024-04-20'), 2024);
});

test('SQLite timestamps are read as UTC', () => {
  const s = formatDateTime('2024-06-01 03:00:00');
  assert.match(s, /May 31, 2024/, 'UTC 3am is the evening before in Chicago');
});
