// Link a typed "church of baptism" to a parish in the directory, so the Canon Law notice
// can go to that parish directly (digitally when it is on the platform) instead of on paper.
// Only an exact name AND city match counts: many parishes share a name.
import db from '../db/index.js';

const fold = (s: string | null | undefined) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function findDirectoryParishId(churchName: string | null | undefined, city: string | null | undefined): string | null {
  const name = fold(churchName);
  const town = fold(city);
  if (!name || !town) return null;
  const parishes = db.prepare(`SELECT id, name, city FROM parishes`).all() as { id: string; name: string; city: string }[];
  const matches = parishes.filter((p) => fold(p.name) === name && fold(p.city) === town);
  return matches.length === 1 ? matches[0].id : null;
}
