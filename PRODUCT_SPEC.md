# Sacramental Records Management System - Product Specification
**Version:** 2.1 | **Last Updated:** 2026-12-08

---

## 1. Problem Statement
Catholic parishes maintain five physical register books (Baptismal, First Communion, Confirmation, Marriage, Death) by hand. When a parishioner receives a sacrament at one parish but is registered at another, the receiving parish must send a paper notification to the home parish for cross-referencing. This process is slow, error-prone, and relies on institutional memory. Finding a record means flipping through decades of handwritten pages.

## 2. Solution
A digital sacramental records platform that replaces the five physical register books with a single integrated system. Each person has one canonical record that links all their sacraments. Cross-parish notifications are generated automatically and tracked through a status workflow. The system follows Canon Law requirements for record-keeping while making records searchable, exportable, and backed up.

## 3. Target Users
- **Parish Secretaries** - Primary users, entering and retrieving records daily
- **Pastors** - Reviewing and approving sacramental records
- **Religious Education Coordinators** - Batch importing sacrament data for classes
- **Diocesan Chancery** - Future: cross-parish record verification and reporting

## 4. Core Features

### Person Record Management
- Central hub for each individual's sacramental life
- Links all sacraments received to one person record
- Search by name, date, sacrament type
- Photo attachment support

### Five Register Views
- **Baptismal Register** - Date, minister, godparents, baptismal name, place of baptism
- **First Communion Register** - Date, minister, parish, preparation program
- **Confirmation Register** - Date, minister, sponsor, confirmation name
- **Marriage Register** - Date, minister, witnesses, place of marriage, dispensations
- **Death Register** - Date of death, date of funeral, place of burial, minister

### Sacramental Event Entry
- Form-based entry with validation per Canon Law requirements
- Automatic notification generation when sacrament recorded at non-home parish
- Batch import from CSV/Excel for Religious Education classes

### Cross-Parish Notification System
- **Outgoing:** Automatic notification when sacrament recorded for someone registered elsewhere
- **Incoming:** Receive and process notifications from other parishes
- **Status Workflow:** Pending -> Sent -> Received -> Recorded (enforced in order; only the sending parish sends, only the receiving parish receives and records)
- **Who gets notices:** Confirmation, marriage (both spouses), death, and declarations of nullity notify the parish of baptism. First Communion does not.
- **Paper notices:** A notice that arrives by mail can be logged and recorded against a local person, which adds a dated notation to their record
- **Letter Generation:** PDF notification letters in standard diocesan format

### Document Scanning & OCR (NEW - v2.0)
- **PDF/Image Upload:** Upload scanned sacramental record books
- **Book Identification:** Specify register type, volume, date range
- **OCR Processing:** Automated text extraction using Tesseract.js
- **Review Queue:** Flagged items for illegible/uncertain entries
- **Record Creation:** Parish secretary reviews and creates records from OCR data
- **Status Tracking:** Track first/last page dates, entry numbers per upload

### Dashboard
- Parish overview with statistics
- Recent entries
- Pending notifications (outgoing/incoming)
- OCR review queue status
- Quick access to all five registers

### PDF Export
- Sacramental certificates (Baptism, Confirmation, Marriage)
- Notification letters
- Register pages for physical backup

## 5. Tech Stack
- **Frontend:** React + TypeScript, Tailwind CSS, Vite
- **Backend:** Node.js + Express + TypeScript
- **Database:** SQLite (portable, no separate server)
- **PDF:** PDFKit for certificate and letter generation
- **OCR:** Tesseract.js for optical character recognition
- **PDF Parsing:** pdf-parse (text layer and page images of scanned PDFs)
- **Spreadsheets:** SheetJS (from its maintained CDN build)
- **Tests:** node:test with a real server on a throwaway database (`npm test`)
- **Port:** localhost:5173 (frontend), localhost:3000 (backend)

## 6. Data, Privacy, and Security
- **Extreme Sensitivity** - Sacramental records contain PII (names, dates, family relationships)
- **Parish-Owned Data** - Records belong to the parish, not the software
- **Local-First** - SQLite database stays on the parish computer (or the diocese's server)
- **Sign-in Required** - Every record, PDF, and report requires a signed-in staff member. Sessions last 12 hours and end after 30 minutes idle
- **Parish Separation** - Every query is scoped to the user's parish. One install can serve several parishes without any of them seeing another's registers
- **Joining a Parish** - Only by an invitation link from that parish's administrator, tied to the invited email. Free email domains never identify a parish
- **Roles** - Secretary (keeps the registers), Pastor (also reads the audit trail and backup status), Administrator (also manages staff, parish details, and backups). A parish always keeps one active administrator
- **Passwords** - At least 10 characters, bcrypt hashed, sign-in rate limited. Administrators make one-time reset links; `npm run reset-password` covers a locked-out administrator
- **Audit Trail** - Every create, correction, notation, status change, export, sign-in, and backup is recorded with who and when. Corrections keep the previous values. Pastors and administrators read it on the Change history page (`/history`), filtered by kind of change or by one person
- **Backups** - Automatic daily server backups (newest 14 kept), a parish-only backup download for administrators with a 30 day reminder, and a full backup before any schema upgrade
- **Logging** - JSON-lines log files with request ids and no personal data; a "Copy debug report" button for troubleshooting
- **Future** - Encrypted off-site backup with parish-controlled keys, two-factor sign-in, diocese verification of new parishes

### Register Rules
- Entry numbers are YEAR-TYPE-NNN per parish, per register, by the year of the sacrament, assigned inside the save (a failed save uses no number) and unique within that register (profession of faith shares the baptismal register). A historical book number can be typed instead, and the same book number may appear in different registers
- A new baptism entry records date and place of birth and at least one parent (canon 877). Historical entries with a book number are exempt
- Baptism, First Communion, Confirmation, Death, and Profession of Faith are recorded once per person; corrections edit the existing entry
- Recording a baptism or confirmation keeps the person record in step; baptismal certificates list every notation

## 7. Database Schema

### Core Tables
- `parishes` - Parish information and platform status
- `persons` - Central hub for each individual (baptism info stored here)
- `sacramental_events` - Individual sacrament records linked to persons
- `notifications` - Cross-parish notification tracking
- `users` - Parish staff accounts
- `audit_logs` - Complete change history

### OCR/Scanning Tables (NEW)
- `document_uploads` - Uploaded scanned documents with metadata
- `ocr_review_queue` - Items flagged for manual review

### Multi-Parish Tables
- `parish_domains` - Email domain verification
- `invitations` - Parish and staff invitations, and one-time password reset links (stored hashed)
- `record_requests` - Cross-parish record requests
- `register_sequences` - Next entry number per parish, register, and year

Schema version is kept in SQLite `PRAGMA user_version` (currently 3). Upgrades run at startup, back up first, and never drop a row.

## 8. API Endpoints
All endpoints except sign-in, registration, invitation and reset-link lookups, health, and the client error log require `Authorization: Bearer <token>`. Errors are always `{ error, requestId, details? }` with 400 validation, 401 not signed in, 403 role, 404 not found or another parish's record, 409 conflict.

### Auth and Staff
- `POST /api/auth/login`, `POST /api/auth/register` (new parish, or join with an invitation), `GET /api/auth/me`, `POST /api/auth/change-password`
- `GET /api/auth/check-domain/:domain`, `GET /api/auth/invitation/:token`
- `GET /api/auth/password-reset/:token`, `POST /api/auth/password-reset`
- `GET /api/staff`; admin only `POST /api/staff/invitations`, `GET /api/staff/invitations`, `POST /api/staff/invitations/:id/revoke`, `PUT /api/staff/:id/role`, `POST /api/staff/:id/deactivate`, `POST /api/staff/:id/reactivate`, `POST /api/staff/:id/password-reset`

### Persons
- `GET /api/persons?search&page&limit`, `GET /api/persons/duplicates`, `GET /api/persons/:id` (with events, related marriages, and notices)
- `POST /api/persons`, `PUT /api/persons/:id` (partial), `DELETE /api/persons/:id` (only with no entries or notices)

### Sacraments
- `GET /api/sacraments`, `GET /api/sacraments/register/:type?year`, `GET /api/sacraments/:id`
- `POST /api/sacraments`, `POST /api/sacraments/batch` (all or nothing), `PUT /api/sacraments/:id`
- `POST /api/sacraments/:id/annotate`, `POST /api/sacraments/:id/annulment`

### Notifications
- `GET /api/notifications?direction&status`, `GET /api/notifications/pending-count`, `GET /api/notifications/:id`
- `POST /api/notifications/:id/send`, `/receive`, `/record` (optionally linking a local person), `POST /api/notifications/incoming` (log a paper notice)

### Parishes, Dashboard, Export, Record Requests
- `GET /api/parishes`, `POST /api/parishes` (directory entry), `GET|PUT /api/parishes/our-parish` (PUT admin only)
- `GET /api/dashboard/stats`, `/quick-search`, `/register-years/:type`
- `GET /api/export/certificate/:type/:personId`, `/notification-letter/:id`, `/register/:type/:year` (PDFs)
- `GET|POST /api/record-requests`, `GET /api/record-requests/counts`, `/:id`, `/:id/fulfill|deny|cancel`, `POST /api/record-requests/invite`, `GET /api/record-requests/invitations/sent`

### Import and Document Ingestion
- `POST /api/import/preview`, `POST /api/import/execute`, `GET /api/import/template/:type`
- `GET|POST /api/documents/uploads`, `GET|DELETE /api/documents/uploads/:id`, `POST /api/documents/uploads/:id/process`, `GET /api/documents/uploads/:id/file`, `GET /api/documents/uploads/:id/pages/:page/image`
- `GET /api/documents/review-queue`, `GET|PUT /api/documents/review-queue/:id`, `POST /api/documents/review-queue/:id/create-record|skip|restore`, `GET /api/documents/stats`

### Administration and Diagnostics
- `GET /api/admin/backup` (admin, parish-only copy), `GET /api/admin/backup/status`, `GET /api/admin/audit` (admin or pastor; filters `action`, `entityType`, `entityId`, `personId`, where `personId` includes that person's register entries)
- `GET /api/health`, `POST /api/logs/client`, `GET /api/logs/info`, `GET /api/logs/recent` (admin)

## 9. Business Model
- **Free for Individual Parishes** - Single parish installation
- **Diocese License:** Networked installation enabling cross-parish notifications
- **Premium:** Cloud backup, multi-device access, diocesan reporting

## 10. Success Metrics
- Records digitized per parish
- Time to find a record (target: <10 seconds vs. minutes of page-flipping)
- Cross-parish notification delivery time (target: instant vs. days/weeks via mail)
- Parish secretary satisfaction score
- OCR accuracy rate and review queue throughput

## 11. Open Questions / Next Steps
- Parish secretary user testing (real workflow validation)
- Multi-parish notification protocol (how parishes discover and connect)
- Diocesan data model (aggregate reporting across parishes)
- OCR model training for handwritten records
- Cloud backup architecture with encryption
- Integration with catholicevents for parish discovery

---

## Development Status

### Built and Tested (December 2026)
- Full-stack application with sign-in on every route, parish separation, roles, staff invitations, and password reset links
- All five register views, person records with full sacramental history, corrections, notations, and declarations of nullity
- Cross-parish notices with an enforced workflow, paper notice logging, and PDF letters
- PDF certificates (with notations), register pages, and notification letters with correct calendar dates
- CSV/Excel batch import with exact counts
- Scanned register books with text recognition and a review queue
- Automatic and on-demand backups, audit trail, structured logging, and a debug report
- Automated test suite (`npm test`) and a browser walkthrough of every screen

### Not Yet Built
- Real-world parish secretary testing
- Email delivery of notices and invitations
- Diocesan admin view and verification of new parishes
- Encrypted off-site backup
- Merging duplicate person records
- Two-factor sign-in
- Text recognition tuned for old handwriting and Latin

See `docs/REVIEW_AND_PLAN.md` for the full review and plan of attack.

---

*This spec is the single source of truth for what the system does and how it works.*
