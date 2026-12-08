# Claude Code Instructions - SacramentalRecords

## About This Project
Digital sacramental records management system (SRMS) for Catholic parishes. Replaces manual register books. Manages Baptismal, First Communion, Confirmation, Marriage, and Death registers. Cross-parish notification system per Canon Law. Person-centric data model tracking each individual's sacramental life.

## Working Style
- Bias toward action — just do it, don't argue
- Make terminal commands dummy-proof (always start with `cd ~/sacramentalrecords`)
- Minimize questions — make judgment calls and tell me what you chose
- I get interrupted frequently — always end sessions with clear handoff

## Tech Stack
- **Frontend:** React + TypeScript + Vite + Tailwind CSS
- **Backend:** Node.js + Express + TypeScript
- **Database:** SQLite (portable, no separate server)
- **PDF Generation:** PDFKit (certificates, notification letters)
- **Category:** Church

## File Paths
- **Always use:** `~/sacramentalrecords/`
- **Always start commands with:** `cd ~/sacramentalrecords`

## PII Rules (CRITICAL — Sacramental records are deeply personal)
❌ NEVER include: real parish names → [Parish Name], real person names → [Person Name], baptismal dates tied to real people, sponsor/godparent names → [Sponsor Name], marriage details, death records, Canon Law case numbers, personal file paths → use ~/
✅ ALWAYS use placeholders
**MAXIMUM SENSITIVITY:** These are sacred religious records.

## Key Features
- Person Record Management (central hub per Canon Law)
- Five Register Views (Baptism, First Communion, Confirmation, Marriage, Death)
- Cross-Parish Notification System with status workflow
- Batch Import from CSV/Excel
- PDF Certificate Export
- Dashboard with parish stats and pending notifications

## Running Locally
Install packages through Socket Firewall (`sfw`), never plain `npm install`. One-time setup is `npm install -g sfw`.
```
cd ~/sacramentalrecords
sfw npm install
npm run db:seed
npm run dev
```
Opens at http://localhost:5173. Demo users (password `sacraments123`, all fictional) are admin@parish-a.example.org, secretary@parish-a.example.org, and admin@parish-b.example.org (a second parish, for cross-parish notices).
- `npm run db:seed -- --reset` wipes and reseeds (backs the database up first)
- `npm test` runs the automated suite, 67 tests (each test file starts its own server on a throwaway database in the OS temp folder; scanned-book tests use a text-layer PDF so no OCR download is needed)
- `npm run build` then `JWT_SECRET=<48+ random chars> NODE_ENV=production npm start` for production on port 3000
- `npm run reset-password -- someone@example.org` prints a one-time reset link (for a locked-out administrator)

## Where Data Lives (never commit any of it; all are gitignored)
- `data/srms.db` database (`SRMS_DATA_DIR` moves it), `data/uploads/documents/` scanned pages
- `backups/auto-*.db` daily automatic backups (newest 14), `backups/pre-upgrade-*.db` before schema upgrades
- `logs/srms-YYYY-MM-DD.log` JSON-lines logs, 30 days, no personal data

## Debugging and Logging
- Server logger is `src/server/lib/logger.ts`. Every request gets a request id (shown to users as "Reference"). Never log names, dates, search terms, or request bodies; log ids, routes, counts, statuses.
- Client logger is `src/client/utils/logger.ts` (ring buffer, errors beaconed to `/api/logs/client`).
- The user can copy a debug report from Help (Copy debug report) and paste it here. Admins' reports include recent server log entries.

## Code Rules (keep these true)
- Every query on persons, sacramental_events, notifications, audit_logs, document_uploads is scoped by `req.user.parishId`. Cross-parish access returns 404. `tests/isolation.test.ts` guards this.
- Wrap async handlers in `asyncHandler`; throw `HttpError` helpers from `lib/http.ts`; never `res.status(500)` by hand.
- Entry numbers come from `nextEntryNumber()` inside the same `db.transaction` as the insert.
- Dates are YYYY-MM-DD calendar dates. On the client use `utils/dates.ts`; never `new Date('YYYY-MM-DD').toLocale...` (shifts a day in the Americas).
- Schema changes: bump `SCHEMA_VERSION`, update `LATEST_SCHEMA`, add a migration step in `db/migrations.ts`, extend `tests/migration.test.ts`.
- All API calls from the client go through `src/client/utils/api.ts`.
- User-facing text is plain and warm, with no em dashes.

## Git Branch Strategy
- Claude Code creates new branch per session
- Merge to main when stable
- Delete merged branches immediately

## Session End Routine

At the end of EVERY session — or when I say "end session" — do ALL of the following:

### A. Update SESSION_NOTES.md
Append a detailed entry at the TOP of SESSION_NOTES.md (most recent first) with: What We Built, Technical Details, Current Status (✅/❌/🚧), Branch Info, Decisions Made, Next Steps, Questions/Blockers.

### B. Update PROJECT_STATUS.md
Overwrite PROJECT_STATUS.md with the CURRENT state of the project — progress %, what's working, what's broken, what's in progress, next steps, last session date/summary. This is a snapshot, not a log.

### C. Commit Both Files
```
git add SESSION_NOTES.md PROJECT_STATUS.md
git commit -m "Session end: [brief description of what was done]"
git push
```

### D. Tell the User
- What branch you're on
- Whether it's ready to merge to main (and if not, why)
- Top 3 next steps for the next session

---
Last Updated: December 8, 2026


## Branch Rules
Always work on the main branch. Do not create new branches unless explicitly asked. Commit and push all changes directly to main.

