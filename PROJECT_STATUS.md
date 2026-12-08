# Project Status: Sacramental Records

**Snapshot date:** 2026-12-08
**Branch:** `main` (work done on `claude/youthful-wozniak-574zc8`)
**Overall progress:** about 75% toward a version a real parish can rely on

The app is now safe to hold real records and every core feature works and is tested. What is left is proof with a real parish, plus off-site backup and email delivery.

---

## What's working

1. **Security.** Sign-in on every record route, a wall between parishes on every query, invitation-only joining, server-enforced roles, rate-limited sign-in, ten character passwords, 12 hour sessions, immediate effect when someone's access is turned off.
2. **Person records.** One record per person with every sacrament, notation, and notice. Duplicate warning before saving.
3. **Five registers.** Baptism, First Communion, Confirmation, Marriage, Death, laid out like the paper books, with register pages as PDFs.
4. **Register rules.** Entry numbers per parish, per register, per year of the sacrament. Once-only sacraments refused twice. Canon 877 facts required for new baptisms. Book numbers can be typed for old entries.
5. **Corrections and notations.** Correct an entry, add a notation, record a declaration of nullity. Every change is kept with its before and after values.
6. **Cross-parish notices.** Created automatically for confirmations, marriages (both spouses), deaths, and nullity. Digital when the other parish uses the app, a printable letter when not. Paper notices that arrive by mail can be logged.
7. **Record requests** between parishes.
8. **Certificates** as PDFs with every notation.
9. **Scanned books.** Upload PDF, PNG, JPEG, or single-page TIFF. Text layers are read directly, scans go through OCR, and every entry passes through a review queue before it becomes a record.
10. **Spreadsheet import** of whole classes from CSV or Excel, with a preview that shows exactly what will happen.
11. **Staff.** Invite, change roles, turn access off and on, make password reset links.
12. **Change history** page for pastors and administrators.
13. **Backups.** Automatic daily copies (newest 14), a parish-only download for administrators with a 30 day reminder, and a copy before every database upgrade.
14. **Logging and debugging.** JSON-lines logs with request ids and no personal data, a reference code on every error, and Help, Copy debug report for pasting into Claude Code.
15. **Tests.** 67 automated tests pass. Production build and start verified. Browser walkthrough of every screen found no problems.

## What's broken

Nothing known. Open limits, all documented:

1. The parish backup download does not include scanned page images. Copy `data/uploads/` as well.
2. Multi-page TIFF files are turned away with a message to use PDF.
3. The first scan needs an internet connection to download OCR language data.

## What's in progress

Nothing half-built. All work from this session is committed and pushed.

## Not built yet

1. Off-site encrypted backup
2. Email delivery of notices, invitations, and password reset links
3. Diocese verification of new parishes and a chancery view
4. Two-factor sign-in
5. Merging duplicate person records
6. Spreadsheet export and annual reports
7. First-run checklist for a new parish

## Next steps

1. **Pilot at one parish** with a copy of real data. The secretary enters one month of real work alongside the paper book.
2. **Scan one real old book** and measure how many entries the review queue reads correctly, especially handwriting and Latin.
3. **Off-site encrypted backup**, then email delivery.

## Last session

**2026-12-08.** Deep review of the whole app (see `docs/REVIEW_AND_PLAN.md`), a heavier README, and a security overhaul. The app had been open to anyone on the internet with no wall between parishes. Fixed every critical, high, medium, and low finding: sign-in and parish separation, invitations and roles, register numbering and Canon Law rules, notices, scanning, import, dates, backups, password resets, change history, logging, and dependency upgrades. Added a 67 test automated suite and walked every screen in a browser.

## How to run

```bash
cd ~/sacramentalrecords
```

```bash
sfw npm install
```

```bash
npm run db:seed
```

```bash
npm run dev
```

Open http://localhost:5173. Demo sign-ins are in the README (password `sacraments123`).
