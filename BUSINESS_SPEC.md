# Sacramental Records Management System — Business Product Spec
**Version:** 1.0 | **Date:** 2026-02-16 | **Repo:** github.com/christreadaway/sacramentalrecords

---

## 1. Problem Statement
Catholic parishes maintain five physical register books (Baptismal, First Communion, Confirmation, Marriage, Death) by hand — literally handwriting entries in bound ledger books. When a parishioner receives a sacrament at one parish but is registered at another, the receiving parish must send a paper notification to the home parish for cross-referencing. This process is slow, error-prone, and relies on institutional memory. Finding a record means flipping through decades of handwritten pages. When a parish secretary retires, years of knowledge about the filing system walks out the door.

## 2. Solution
A digital sacramental records platform that replaces the five physical register books with a single integrated system. Each person has one canonical record that links all their sacraments. Cross-parish notifications are generated automatically and tracked through a status workflow. The system follows Canon Law requirements for record-keeping while making records searchable, exportable, and backed up.

## 3. Target Users
- **Parish Secretaries** — Primary users, entering and retrieving records daily
- **Pastors** — Reviewing and approving sacramental records
- **Religious Education Coordinators** — Batch importing sacrament data for classes (First Communion, Confirmation)
- **Diocesan Chancery** — Future: cross-parish record verification and reporting

## 4. Core Features

### Person Record Management
- Central hub for each individual's sacramental life
- Links all sacraments received to one person record
- Search by name, date, sacrament type
- Photo attachment support

### Five Register Views
- **Baptismal Register** — Date, minister, godparents, baptismal name, place of baptism
- **First Communion Register** — Date, minister, parish, preparation program
- **Confirmation Register** — Date, minister, sponsor, confirmation name
- **Marriage Register** — Date, minister, witnesses, place of marriage, dispensations
- **Death Register** — Date of death, date of funeral, place of burial, minister

### Sacramental Event Entry
- Form-based entry with validation per Canon Law requirements
- Automatic notification generation when sacrament recorded at non-home parish
- Batch import from CSV/Excel for Religious Education classes

### Cross-Parish Notification System
- **Outgoing:** Automatic notification when sacrament recorded for someone registered elsewhere
- **Incoming:** Receive and process notifications from other parishes
- **Status Workflow:** Pending → Sent → Received → Recorded → Verified
- **Letter Generation:** PDF notification letters in standard diocesan format

### Dashboard
- Parish overview with statistics
- Recent entries
- Pending notifications (outgoing/incoming)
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
- **Port:** localhost:5173

## 6. Data & Privacy
- **Extreme Sensitivity** — Sacramental records contain PII (names, dates, family relationships, godparents, sponsors)
- **Parish-Owned Data** — Records belong to the parish, not the software
- **Local-First** — SQLite database stays on parish computer
- **No Cloud (Phase 1)** — No external data transmission
- **Future:** Encrypted cloud backup with parish-controlled keys

## 7. Current Status
- **Built:** Complete full-stack application from spec
- **Built:** All five register views, person management, notification workflow, dashboard
- **Built:** Sample data (4 persons, 9 sacramental events, 1 pending notification)
- **Built:** PDF export for certificates and notifications
- **Branch:** claude/build-from-spec-x7arJ
- **Not Tested:** Real-world use with parish secretary
- **Not Built:** Multi-parish networking, diocesan admin view, cloud backup

## 8. Business Model
- **Free for Individual Parishes** — Single parish installation
- **Diocese License:** Networked installation enabling cross-parish notifications
- **Premium:** Cloud backup, multi-device access, diocesan reporting

## 9. Success Metrics
- Records digitized per parish
- Time to find a record (target: <10 seconds vs. minutes of page-flipping)
- Cross-parish notification delivery time (target: instant vs. days/weeks via mail)
- Parish secretary satisfaction score

## 10. Open Questions / Next Steps
- Parish secretary user testing (real workflow validation)
- Multi-parish notification protocol (how parishes discover and connect)
- Diocesan data model (aggregate reporting across parishes)
- Migration path from physical books (scanning + OCR?)
- Compliance review with diocesan chancellor
- Cloud backup architecture with encryption
- Integration with catholicevents for parish discovery
