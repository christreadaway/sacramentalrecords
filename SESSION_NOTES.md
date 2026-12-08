# SacramentalRecords - Session Notes & Project Status

**Repository:** `sacramentalrecords`
**Last Updated:** 2026-12-08

---

## Current Project Status

See [PROJECT_STATUS.md](PROJECT_STATUS.md) for the full snapshot. In short, as of 2026-12-08: about 75% toward a version a real parish can rely on. Security, parish separation, and every core feature now work and are covered by 67 automated tests. Not yet tried by a real parish secretary on real records.

---

## Session History

### 2026-12-08 - Deep review, security overhaul, and every core feature fixed and tested

**Branch:** `claude/youthful-wozniak-574zc8` (also pushed to `main` at the user's request)

#### What We Built
- A deep review of the whole app, written up in `docs/REVIEW_AND_PLAN.md` with 9 critical, 20 high, 15 medium, and 7 low findings, their status, and a phased plan
- A much heftier README that opens with the problem: records kept by hand in one book, easily lost, hard to search, and not easily shared between parishes
- Sign-in required on every record route, and a wall between parishes on every query (it was fully open before)
- Invitations to join a parish (no more joining by email domain), roles enforced on the server, staff management (invite, change role, turn off, turn back on)
- Password reset links made by an administrator, plus `npm run reset-password` for a locked-out sole administrator
- Change history page for pastors and administrators, with before and after values for corrections and a per-person view
- Register rules: entry numbers per parish, per register, per year of the sacrament, assigned inside the save; once-only sacraments refused twice; Canon 877 facts required for new baptisms; book numbers unique within a register only
- Cross-parish notices fixed (both spouses for marriage, none for First Communion, status moves in order), incoming paper notices, notations, declarations of nullity
- Scanned books actually work now: PDF text layers, OCR on scans, page pictures, review queue with skip, restore, drafts, and more than one entry per page
- Spreadsheet import fixed: exact counts, two-digit years, Excel dates without a day shift, godparents kept, duplicates skipped
- Dates no longer show a day early in the Americas, on screen or in PDFs
- Automatic daily backups, a parish-only backup download, a 30 day reminder, and a backup before every database upgrade
- Logging: JSON-lines logs with request ids and no personal data, a reference code on every error, and a Copy debug report button on the Help page
- Automated test suite (`npm test`, 67 tests in 7 files) and a browser walkthrough of every screen

#### Technical Details
- 100 files changed against `main` (11 commits)
- Schema version 3 with migrations: v1 to v2 rebuilds tables with parish scoping and constraints; v2 to v3 swaps the parish-wide entry number index for a per-register expression index
- New server pieces: `lib/http.ts` (validation and HttpError helpers), `lib/logger.ts`, `lib/registers.ts` (numbering and audit), `lib/notifications.ts`, `lib/backup.ts`, `lib/password-reset.ts`, `middleware/rate-limit.ts`, `routes/staff.ts`, `routes/admin.ts`, `routes/logs.ts`, `services/ocr.ts`, `services/spreadsheet.ts`, `services/date-parse.ts`, `services/register-text.ts`, `services/parish-match.ts`
- New client pages: `ChangeHistory.tsx`, `ResetPassword.tsx`, `Help.tsx`, `NotFound.tsx`; shared `components/ui.tsx`; `utils/dates.ts` and `utils/logger.ts`
- Packages: removed `uuid`, `pdf-lib`, `sharp`; upgraded `react-router-dom` to 7, `vite` to 6, `multer` to 2; SheetJS from its maintained source. `npm audit` reports zero
- Work was split across four agents (record routes, scanning and import, record pages, settings and notices pages), then verified together

#### Current Status
- ✅ `npm test`: 67 of 67 pass
- ✅ Both TypeScript configs compile clean; `npm run build` and production `npm start` work
- ✅ Browser walkthrough of 23 screens as three users at desktop width and one at phone width: no errors, no broken text, no sideways scrolling
- ✅ Parish backup download holds only that parish's rows
- 🚧 Not yet tested by a real parish secretary or on real handwritten pages
- ❌ Parish backup download does not include scanned page images (documented; copy `data/uploads/`)

#### Decisions Made
- Joining an existing parish needs an invitation; the first person to register a new parish becomes its administrator
- Canon 877 facts (date and place of birth, a parent) are required for new baptisms only; entries copied from old books keep whatever the book holds
- Profession of faith shares the baptismal register's numbering, as on paper
- Forgotten passwords go through the parish administrator (no email sending yet)
- Multi-page TIFF is turned away with a message to use PDF
- `sfw` could not be installed in the cloud container, so packages were installed with plain npm there; CLAUDE.md and README still tell you to use `sfw npm install` locally
- Pushed to `main` because the user asked for it in this session, even though the usual rule is that the user merges

#### Next Steps
1. Pilot at one parish with a copy of real data: one month of real entries alongside the paper book
2. Scan one real old book and measure how many entries the review queue gets right
3. Off-site encrypted backup, then email delivery of notices and invitations

#### Questions/Blockers
- Who verifies a newly registered parish (diocese chancery)? Until then anyone can register "St. Anything Parish"
- Certificate layout needs a check against what the diocese expects

---

### 2026-03-25 - Document Scanning & OCR Feature

**Branch:** `claude/build-from-spec-x7arJ`

#### What We Built
- Complete document scanning and OCR ingestion system
- PDF/image upload with register book identification
- OCR processing using Tesseract.js
- Review queue for items needing manual correction
- Integration with person/sacrament record creation

#### Technical Details
**New Database Tables:**
- `document_uploads` - Stores uploaded scanned documents with metadata (register type, volume, date range, processing status)
- `ocr_review_queue` - Flagged items needing review (low confidence, illegible, incomplete, validation errors)

**New Backend Routes (`/api/documents/`):**
- `GET /uploads` - List document uploads with filtering
- `POST /uploads` - Upload new document with book metadata
- `POST /uploads/:id/process` - Start OCR processing
- `GET /review-queue` - List items needing review
- `PUT /review-queue/:id` - Save corrections
- `POST /review-queue/:id/create-record` - Create person/event from OCR data
- `POST /review-queue/:id/skip` - Skip/dismiss item
- `GET /stats` - Queue statistics

**New Frontend Pages:**
- `DocumentUpload.tsx` - Upload interface with drag-drop, book identification
- `ReviewQueue.tsx` - Split-panel review interface with OCR text and editable fields

**Dependencies Added:**
- `tesseract.js` - OCR engine
- `pdf-parse` - PDF text extraction
- `pdf-lib` - PDF manipulation
- `sharp` - Image processing

#### Files Modified/Created
- `src/server/db/schema.ts` - Added document_uploads and ocr_review_queue tables
- `src/server/routes/document-ingestion.ts` - New route file
- `src/server/index.ts` - Registered new routes
- `src/client/pages/DocumentUpload.tsx` - New upload interface
- `src/client/pages/ReviewQueue.tsx` - New review queue interface
- `src/client/App.tsx` - Added routes
- `src/client/components/Layout.tsx` - Updated navigation
- `PRODUCT_SPEC.md` - New unified spec (merged BUSINESS_SPEC.md)

#### Decisions Made
- Used Tesseract.js for OCR (runs entirely in Node.js, no external service needed)
- Each page creates one review queue item (can be split into multiple records later)
- Book identification includes: register type, volume, years, first/last page dates, entry numbers
- Flag reasons: low_confidence, illegible, incomplete, validation_error, manual_review

#### Current Status
- **Server:** Running successfully on localhost:3000
- **Frontend:** Running successfully on localhost:5173
- **Database:** Seeded with sample data
- **OCR Feature:** Complete and functional

#### Blockers
- None identified

---

### 2026-03-25 - Personal Name Removal

**What We Did:**
- Removed personal name references from CLAUDE.md, BUSINESS_SPEC.md, PROJECT_STATUS.md
- Added contact email to README.md

---

### 2025-02-03 - Initial Build

**What Was Accomplished:**
- Built complete Sacramental Records Management System from product spec PDF
- Full-stack application with React frontend and Express backend
- All five register views implemented
- Person management with sacramental history
- Cross-parish notification system
- PDF export functionality
- CSV/Excel batch import

**Technical Details:**
- React + TypeScript + Vite + Tailwind CSS
- Node.js + Express + TypeScript
- SQLite with better-sqlite3
- PDFKit for PDF generation

---

*Session notes are appended at the top. See PRODUCT_SPEC.md for complete feature documentation.*
