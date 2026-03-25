# Sacramental Records Management System - Product Specification
**Version:** 2.0 | **Last Updated:** 2026-03-25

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
- **Status Workflow:** Pending -> Sent -> Received -> Recorded -> Verified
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
- **Image Processing:** Sharp for image manipulation
- **PDF Parsing:** pdf-lib, pdf-parse for document handling
- **Port:** localhost:5173 (frontend), localhost:3000 (backend)

## 6. Data & Privacy
- **Extreme Sensitivity** - Sacramental records contain PII (names, dates, family relationships)
- **Parish-Owned Data** - Records belong to the parish, not the software
- **Local-First** - SQLite database stays on parish computer
- **No Cloud (Phase 1)** - No external data transmission
- **Future:** Encrypted cloud backup with parish-controlled keys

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
- `invitations` - Platform join invitations
- `record_requests` - Cross-parish record requests

## 8. API Endpoints

### Persons
- `GET /api/persons` - List persons with search/pagination
- `GET /api/persons/:id` - Get person with full history
- `POST /api/persons` - Create person
- `PUT /api/persons/:id` - Update person

### Sacraments
- `GET /api/sacraments` - List events by type
- `POST /api/sacraments` - Create event
- `PUT /api/sacraments/:id` - Update event

### Notifications
- `GET /api/notifications` - List with filters
- `POST /api/notifications/:id/send` - Mark as sent
- `POST /api/notifications/:id/receive` - Mark as received
- `POST /api/notifications/:id/record` - Mark as recorded

### Document Ingestion (NEW)
- `GET /api/documents/uploads` - List document uploads
- `POST /api/documents/uploads` - Upload new document
- `POST /api/documents/uploads/:id/process` - Start OCR processing
- `GET /api/documents/review-queue` - List items needing review
- `PUT /api/documents/review-queue/:id` - Update corrections
- `POST /api/documents/review-queue/:id/create-record` - Create person/event
- `GET /api/documents/stats` - OCR queue statistics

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

### Built (Production-Ready)
- Complete full-stack application
- All five register views
- Person management with full sacramental history
- Cross-parish notification workflow
- PDF export for certificates and notifications
- CSV/Excel batch import
- Authentication system
- Multi-parish networking (invitations, record requests)
- Document scanning & OCR ingestion with review queue

### Not Yet Built
- Real-world user testing
- Diocesan admin view
- Cloud backup
- Mobile-responsive improvements
- OCR model fine-tuning for handwritten text

---

*This spec is the single source of truth for what the system does and how it works.*
