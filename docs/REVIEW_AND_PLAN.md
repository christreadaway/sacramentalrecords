# Sacramental Records: Deep Review and Plan of Attack

Reviewed December 8, 2026. This document covers what was broken, what was fixed in this session, what is still open, and the order to tackle the rest.

---

## The short version

The old session notes called the app 85% done. On the surface that looked right. Every screen existed, the five registers rendered, PDFs printed.

Underneath, it was not safe to hold a single real record.

1. **Anyone on the internet could read every record without signing in.** Names, birth dates, parents, godparents, marriages, deaths. Certificates downloaded with no password.
2. **There was no wall between parishes.** Every parish on the platform saw every other parish's registers. "Our parish" meant whichever parish happened to register first.
3. **Anyone could join any parish** by signing up with an email address at its domain. Nobody checked. Every Gmail user who signed up landed in the same shared "Gmail parish."
4. **Several headline features did not work at all.** Scanned PDF books were never read. Uploading a scan failed. Creating a record from a scan failed. The incoming notices page crashed.
5. **Dates printed one day early** across the screens and on certificates, anywhere in the Americas.

None of this was visible in a demo, which is exactly why it matters. A secretary would have typed in fifty years of baptisms before anyone noticed.

This session fixed every critical and high item, and most of the medium and low ones. The table below shows each finding and its status. The plan at the end covers what is left.

---

## Why this app exists

Every Catholic parish keeps five register books by hand. Baptism, First Communion, Confirmation, Marriage, Death. Some of those books are a century old. They are kept in one place, often one copy, and they are the only proof that a person received a sacrament.

Three problems follow from that.

1. **Records get lost.** Fire, flood, water damage, a book misplaced in a move. There is usually no second copy.
2. **Records are hard to find.** Finding one baptism means knowing the year and paging through handwriting, sometimes in Latin.
3. **Records do not travel.** When someone baptized here is confirmed or married somewhere else, Canon Law requires that parish to send a notice back so a notation goes in the baptismal book. Today that is a paper letter. Letters get lost, and the notation never gets made. Years later the person asks for a baptismal certificate for marriage prep and it is missing half their sacramental life.

The app answers all three. One digital record per person, searchable in seconds, backed up automatically, with the cross-parish notices generated and tracked for you.

---

## Findings and status

Severity scale. **Critical** means records could be exposed or lost. **High** means a core feature is broken or produces wrong records. **Medium** means real friction or a quieter correctness problem. **Low** means polish.

### Critical (security and privacy)

| # | Finding | Status |
|---|---|---|
| C1 | Almost every API route answered without sign-in (records, PDFs, renaming a parish) | Fixed. Every route except sign-in, health, and the client error log now requires a valid session |
| C2 | No separation between parishes. Lists, searches, PDFs, dashboard, and notices returned every parish's data | Fixed. Every query is scoped to the signed-in user's parish. Cross-parish tests prove it |
| C3 | Self-service join by email domain with no verification. Free email domains created one shared parish | Fixed. Joining an existing parish now requires an invitation link from its administrator, tied to the invited email. Free email domains never claim a parish |
| C4 | Hard-coded fallback signing secret meant anyone could forge a session | Fixed. Production refuses to start without a strong secret. Development generates a random one per install |
| C5 | Any password accepted (even one character). No limit on sign-in attempts | Fixed. Ten character minimum, sign-in and registration rate limits, failed sign-ins recorded in the audit trail |
| C6 | Roles stored but never checked. Any secretary could do anything | Fixed. Administrator, pastor, and secretary permissions enforced on the server |
| C7 | Old session tokens kept working after a user was deactivated | Fixed. The user is re-checked on every request, so deactivation is immediate |
| C8 | Known vulnerable packages (Express chain, the spreadsheet library, the router, the build tool) and a deprecated upload library with known denial-of-service flaws | Fixed. `npm audit` reports zero. The spreadsheet library comes from its maintained source, the router and build tool are on patched versions, the upload library is on its supported 2.x line, and an unneeded id package was removed |
| C9 | Scanned page images and the database were not excluded from git | Fixed. `data/`, `uploads/`, `backups/`, `logs/`, and database files are ignored |

### High (broken features and wrong records)

| # | Finding | Status |
|---|---|---|
| H1 | Scanned PDF books were never read (wrong library import) | Fixed |
| H2 | Uploading a scan failed on a database constraint | Fixed |
| H3 | "Create record" from a scanned entry failed when birth details were missing, which is most old entries | Fixed. Birth date, place, and parent names are now optional, as they are in real books |
| H4 | Incoming notices page crashed | Fixed |
| H5 | Record request counts always returned "not found" (route order) | Fixed |
| H6 | Editing one field of a person crashed, or silently erased the confirmation name | Fixed. Edits change only the fields sent |
| H7 | Bad input (missing date, wrong type) produced server crashes instead of messages | Fixed. Every form gets a plain-language message |
| H8 | Entry numbers were shared across all parishes, used today's year instead of the sacrament's year, were burned when a save failed, and sorted as text (10 before 2) | Fixed. Per parish, per register, per year of the sacrament, assigned inside the save, sorted numerically, and unique |
| H9 | Dates displayed and printed one day early in American time zones | Fixed on every screen and PDF |
| H10 | Recording a baptism did not update the person's baptism details | Fixed |
| H11 | Marriage notified only one spouse's baptismal parish | Fixed. Both spouses |
| H12 | First Communion generated notices that Canon Law does not require | Fixed |
| H13 | Notice status could jump to any state, and status changes blanked the screen | Fixed. Pending, sent, received, recorded, in order only |
| H14 | Import counted rows twice, read two-digit years wrong, and dropped godparents | Fixed |
| H15 | Register PDF rows overlapped when remarks were long | Fixed |
| H16 | Production build failed on type errors, and the production server looked for the client in the wrong folder | Fixed. `npm run build` and `npm start` work |
| H17 | Demo data used real-looking names and a real cathedral address | Fixed. All demo data is fictional |
| H18 | The same person could be given two baptisms, two confirmations, or two deaths | Fixed. Once-only sacraments are refused a second time with a clear message |
| H19 | A new baptism could be saved without the facts Canon 877 requires (date and place of birth, a parent) | Fixed for new entries. The form asks for them before saving. Entries copied from old books keep whatever the book holds |
| H20 | A hand-written book number in one register (say "101" in the baptism book) blocked the same number in every other register | Fixed. Book numbers are unique within each register only. Profession of faith shares the baptismal register, as it does on paper. Database upgrade v3 |

### Medium (usability and quieter correctness)

| # | Finding | Status |
|---|---|---|
| M1 | A failed load showed "No records found," so an outage looked like missing records | Fixed. Errors show as errors, with a reference code |
| M2 | Certificate downloads opened a new tab without the session, so they failed | Fixed |
| M3 | An expired session left the user on a broken page | Fixed. They are sent to sign in with a message |
| M4 | Navigation menus opened only on mouse hover, so they did not work on tablets | Fixed |
| M5 | No paging on notices and the review queue | Fixed |
| M6 | No way in the app to correct an entry, add a notation, record a declaration of nullity, or log a paper notice that arrived by mail | Fixed. All four have screens |
| M7 | No backups and no reminder to make one | Fixed. Automatic daily backups on the server, plus a one-click parish backup download with a 30 day reminder |
| M8 | No audit trail screen | Fixed. Administrators and pastors can see who changed what |
| M9 | No way to manage staff (invite, change role, deactivate) | Fixed |
| M10 | Server file paths leaked in API responses | Fixed |
| M11 | No duplicate check when adding a person | Fixed. Likely duplicates are shown before saving |
| M12 | No error logging to diagnose problems | Fixed. Daily log files with request ids, no personal data, plus a "Copy debug report" button for Claude Code |
| M13 | No way back in after a forgotten password | Fixed. Administrators make a one-time reset link (24 hours) under Settings, Staff. A locked-out sole administrator can run `npm run reset-password` on the server |
| M14 | The change history existed in the database but nobody could read it | Fixed. A Change history page for pastors and administrators, in plain words, with before and after values for every correction, and a link from each person's record |
| M15 | Search terms and invitation tokens could appear in the server access log through the address bar | Fixed. Those paths are redacted before logging |

### Low (polish)

| # | Finding | Status |
|---|---|---|
| L1 | Inconsistent loading and empty states | Fixed |
| L2 | Form labels not tied to inputs (screen readers) | Fixed on the main forms |
| L3 | Unknown API paths returned the web page instead of an error | Fixed |
| L4 | Thin README | Fixed |
| L5 | Dashboard "recent entries" could list entries saved in the same second in a shifting order | Fixed |
| L6 | Secretaries saw a hidden permission error in the background on every dashboard load (backup status is for administrators) | Fixed. The app only asks for what the role can see |
| L7 | Two unused packages, one a large native image library, made installs slower and more fragile on parish computers | Fixed. Removed |

---

## Security posture now

What is in place.

1. Every record route requires a signed session. Sessions last 12 hours.
2. Every query is filtered to the user's parish. A parish backup download contains only that parish.
3. Joining a parish requires an invitation from its administrator. A parish always keeps at least one active administrator.
4. Passwords are hashed with bcrypt, minimum ten characters. Sign-in is rate limited. Unknown emails and wrong passwords get the same message and take the same time. Password reset links are stored only as a fingerprint, work once, and expire in 24 hours.
5. Security headers are set, the API is never cached, and cross-origin access is off unless configured.
6. Log files never contain names, dates, or anything typed into a form. The audit trail, which does hold record content, stays inside the database with the records.
7. Database upgrades take a full backup first and never discard a row.

What is still open (see the plan below).

1. **Email is not verified** for the first person who registers a parish. Anyone can register "St. Anything Parish." The fix is diocese verification of new parishes.
2. **No two-factor sign-in.**
3. **Backups are not encrypted** and the automatic ones live on the same machine. An off-site encrypted copy is the next step.
4. **The audit trail can be read but not exported**, and nothing alerts on unusual activity.
5. **Rate limits are in memory.** Fine for one server, not for several.
6. **The parish backup download does not include scanned page images.** They live in `data/uploads/` and need to be copied separately. The README says so.

### Known limits (by design for now)

1. Multi-page TIFF files are turned away with a message asking for PDF instead. Single-page TIFF, PNG, JPEG, and PDF all work.
2. Text recognition downloads its language data the first time a scan is read, so the first scan needs an internet connection.

---

## Usability review

Who uses this. A parish secretary, often part time, interrupted constantly, not technical, working on an aging Windows PC or a tablet. Every screen should answer "where am I, what do I do next" in two seconds.

What works well now.

1. The person record is the hub. Every sacrament, notation, and notice for one person on one page.
2. Register views mirror the paper books the secretary already knows.
3. Notices tell you exactly what to do next (send, mark received, record).
4. Errors say what went wrong in plain words and give a reference code to quote.

What still needs a real secretary to test.

1. **Entering from an old book.** The manual entry number field supports "Vol 3, page 12, no. 7," but the flow for back-entering a whole book is still one record at a time unless you scan it.
2. **Scanned handwriting.** Text recognition on old handwriting, especially Latin, will be rough. The review queue is designed for that, but the real accuracy needs testing on real pages.
3. **Printing.** Certificate layout should be checked against what the diocese expects.
4. **First run.** A new parish lands on an empty dashboard. A short "start here" checklist would help.

---

## Opportunities

Ranked by value to a parish, not by effort.

1. **Off-site encrypted backup.** The core promise is "your records will never be lost." Today backups are local. Encrypt with a parish-held key and copy off-site.
2. **Email delivery of notices and invitations.** Today the app produces the letter or link and the secretary sends it. Sending directly closes the loop.
3. **Diocese verification.** A diocesan chancery account that approves new parishes and can search across its parishes for record requests.
4. **Merge duplicates.** Detection exists. Merging two records for the same person is the next step.
5. **Better reading of old books.** Latin and Spanish handwriting models, and showing the scanned page beside each record forever as provenance.
6. **Export to spreadsheet.** Pastors and dioceses ask for annual counts and lists.
7. **Certificate templates per diocese.**
8. **Two-factor sign-in** for administrators.
9. **First-run checklist** for new parishes.

---

## Plan of attack

### Phase 1. Make it safe and correct (done this session)

Security, parish separation, invitations, roles, validation, entry numbers, dates, notices, scanning, import, backups, audit trail, logging, automated tests.

### Phase 2. Prove it with one real parish (next)

1. Install at one parish with a copy of real data, under the pastor's permission.
2. Have the secretary enter one month of real work alongside the paper book.
3. Scan one old book and measure how many entries the review queue gets right.
4. Print certificates and compare with diocesan expectations.
5. Fix everything they find before adding features.

### Phase 3. Make records travel

1. Email delivery for notices and invitations.
2. Diocese verification and a chancery view.
3. Off-site encrypted backup.

### Phase 4. Scale

1. Two-factor sign-in.
2. Merge duplicates.
3. Spreadsheet export and annual reports.
4. Move rate limits and sessions to shared storage if more than one server is ever needed.

---

## How this was tested

1. An automated test suite (`npm test`, 67 tests in 7 files) starts a real server against a throwaway database and checks sign-in rules, invitations, password resets, roles, parish separation, record rules, entry numbering, notices, PDFs, spreadsheet import (including Excel dates), scanned books from upload to register entry, backups, the change history, the database upgrade path, and date handling in an American time zone.
2. A browser walkthrough visited all 23 screens as a secretary, an administrator, and a second parish's administrator on a desktop screen, and as a secretary on a phone-sized screen, watching for errors, broken text, and sideways scrolling. It found none. Correcting a record and reading it back in the change history was also checked in the browser.
3. The production build was built and started.
4. A copy of a database from the original version was upgraded and every row checked.
