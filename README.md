# Sacramental Records

21st Century means for sharing and updating sacramental records.

A digital register for Catholic parishes. It replaces the five handwritten register books (Baptism, First Communion, Confirmation, Marriage, Death), keeps every record backed up, and sends the Canon Law notices between parishes that today travel by paper letter and too often get lost.

---

## The problem

Walk into any parish office and ask to see the baptismal register. Someone will bring out a large bound book, sometimes several. The oldest may be a hundred years old, written in Latin, in fading ink. Every baptism, confirmation, marriage, and funeral the parish has ever celebrated lives in those books.

That system has worked for centuries. It also has real weaknesses.

1. **There is one copy.** A fire, a burst pipe, a flood, or a book misplaced during an office move, and a person's proof of baptism is simply gone. Most parishes have never made a second copy of their registers.
2. **Records are kept by hand.** Every entry is written out by a secretary or the pastor. Handwriting fades and gets misread. Mistakes are corrected in the margins.
3. **Finding a record is slow.** A request for a baptismal certificate means knowing roughly what year, then paging through handwriting until you find the name. A wedding coordinator waiting on a certificate can wait weeks.
4. **Records are not easily shared.** A person's sacramental life rarely stays in one parish. Baptized in one town, confirmed in another, married in a third. Canon Law requires each of those parishes to send a notice back to the parish of baptism so the baptismal book can be annotated. Today that notice is a paper letter. Letters get lost, get set aside, or never get written. Years later the person asks for a baptismal certificate for marriage preparation and the certificate is missing half their story.
5. **Knowledge lives in people.** Which book is which, which pages are water damaged, which notices are still owed. When a long-time secretary retires, much of that leaves with them.

## What this app does

1. **One record per person.** Every sacrament a person receives links to one record, so their whole sacramental life is on one page.
2. **The five registers, digitally.** Each register looks and works like the book it replaces, with entry numbers, ministers, sponsors, witnesses, and notations.
3. **Cross-parish notices, automatically.** Record a confirmation, marriage, death, or declaration of nullity for someone baptized elsewhere and the app creates the notice to their parish of baptism. If that parish uses the app, it arrives in their inbox. If not, the app prints a ready-to-mail letter. Each notice is tracked from pending to sent to received to recorded.
4. **Never lose a book again.** Automatic daily backups on the computer running the app, plus a one-click backup download for the parish administrator with a reminder every 30 days.
5. **Scan the old books.** Upload scanned pages of an existing register. The app reads the text it can, then puts every entry in a review queue so a person confirms each one before it becomes a record. The scanned page stays attached for reference.
6. **Import a class at once.** Load a whole First Communion or Confirmation class from a spreadsheet.
7. **Certificates and register pages as PDFs.** Baptismal certificates include every notation, which is what marriage preparation requires.
8. **Find anyone in seconds.** Search by first, middle, last, maiden, or confirmation name.
9. **Record requests between parishes.** Ask another parish for a record and track the answer.
10. **A record of every change.** Who added, corrected, printed, or sent what, and when. Corrections show what the entry said before, so nothing in a register is ever changed without a trace. Pastors and administrators see it under Settings, Change history, or from any person's record.

## Who it is for

1. **Parish secretaries.** The daily user. Enters sacraments, answers certificate requests, sends and records notices.
2. **Pastors.** Review records and the change history.
3. **Parish administrators.** Invite staff, manage roles, make password reset links, download backups.
4. **Religious education coordinators.** Import whole classes after First Communion and Confirmation.

## How records are protected

Sacramental records are deeply personal. The app treats them that way.

1. **Nothing is visible without signing in.** Every record, certificate, and report requires a signed-in staff member.
2. **Each parish sees only its own records.** Parishes on a shared install never see each other's registers. The only thing that crosses between parishes is a Canon Law notice or a record request, addressed to one parish.
3. **Joining a parish takes an invitation.** Nobody can add themselves to a parish. The parish administrator sends an invitation link to a specific email address.
4. **Roles.** Secretaries keep the registers. Pastors can also review the change history. Administrators also manage staff and backups.
5. **Strong sign-in rules.** Passwords of at least ten characters, limits on repeated sign-in attempts, and sessions that expire after 12 hours. A forgotten password is handled by the parish administrator, who makes a one-time reset link that works for 24 hours.
6. **Logs never hold personal data.** The diagnostic log records what happened (which screen, which error) but never names, dates, or anything typed into a form.
7. **Upgrades never lose data.** Before the database is upgraded to a new version, the app makes a full copy of it.

---

## Getting started (Mac)

You need Node.js 20 or newer. Check with `node --version`. If you do not have it, install it from nodejs.org.

This project installs packages through Socket Firewall (`sfw`), which checks every package for malware as it installs. Install it once.

```bash
npm install -g sfw
```

Then install, load the demo data, and start the app.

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

Open http://localhost:5173 in your browser.

### Demo sign-ins

All demo accounts use the password `sacraments123`. All demo people and parishes are fictional.

| Email | Role | Parish |
|---|---|---|
| admin@parish-a.example.org | Administrator | St. Example Catholic Church |
| secretary@parish-a.example.org | Secretary | St. Example Catholic Church |
| admin@parish-b.example.org | Administrator | Holy Sample Parish (a second parish, to see notices travel between parishes) |

To start over with fresh demo data (your current data is backed up first).

```bash
cd ~/sacramentalrecords && npm run db:seed -- --reset
```

### Run the tests

```bash
cd ~/sacramentalrecords && npm test
```

The tests start their own server on a throwaway database. They never touch your data. They cover sign-in and invitations, password resets, parish separation (one parish can never see another's records), register numbering, Canon Law notices, spreadsheet import, scanned books, backups, and database upgrades.

---

## Running it for real

```bash
cd ~/sacramentalrecords && npm run build
```

```bash
cd ~/sacramentalrecords && JWT_SECRET="paste-a-long-random-string-here" NODE_ENV=production npm start
```

Make a random secret with this command and paste it in place of the placeholder.

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The app then runs at http://localhost:3000. In production it refuses to start without a strong `JWT_SECRET`.

### Where things are kept

| What | Where | Notes |
|---|---|---|
| Database | `data/srms.db` | Everything. Set `SRMS_DATA_DIR` to move it |
| Scanned pages | `data/uploads/documents/` | Not inside the database. Back this folder up too |
| Automatic backups | `backups/auto-*.db` | One a day, newest 14 kept. Set `SRMS_BACKUP_DIR` to put them on another drive |
| Upgrade backups | `backups/pre-upgrade-*.db` | Made automatically before a database upgrade |
| Logs | `logs/srms-YYYY-MM-DD.log` | Kept 30 days. No personal data |

None of these folders are ever committed to git.

**Copy the `backups/` folder somewhere else regularly** (an external drive or the diocese). A backup on the same computer does not survive that computer. The backup an administrator downloads from Settings holds the records but not the scanned page images, so copy `data/uploads/` as well.

### If an administrator is locked out

Any administrator can make a reset link for a staff member under Settings, Staff. If the only administrator forgets their password, run this on the computer that runs the app. It prints a one-time link.

```bash
cd ~/sacramentalrecords && npm run reset-password -- someone@example.org
```

---

## When something goes wrong

1. Every error message in the app shows a **reference code**. The same code is in the log file.
2. **Help, then Copy debug report** copies everything needed to diagnose a problem (app version, recent errors, the screens visited) without any personal data. For administrators it also includes recent server log entries. Paste it into Claude Code. The same button appears on the error screen if a page fails to load.
3. Server logs are in `logs/`. Each line is one JSON event with a request id.

---

## Project layout

```
src/client/        React app (pages, components, api client, date and log helpers)
src/server/        Express API
  routes/          One file per area (persons, sacraments, notifications, ...)
  db/              Schema, upgrades, demo data
  lib/             Logging, validation, backups, register numbering, notices
  services/        PDF generation, scanned page reading (OCR), spreadsheet parsing
tests/             Automated tests (npm test)
docs/              Review and plan of attack
```

## More reading

1. [docs/REVIEW_AND_PLAN.md](docs/REVIEW_AND_PLAN.md) covers the full review, what was fixed, and what comes next.
2. [PRODUCT_SPEC.md](PRODUCT_SPEC.md) is the product specification.
3. [PROJECT_STATUS.md](PROJECT_STATUS.md) is a snapshot of where things stand.
4. [SESSION_NOTES.md](SESSION_NOTES.md) is the history of each working session.

## Contact
Created by Chris Treadaway — christreadaway@gmail.com
