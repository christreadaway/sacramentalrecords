# Claude Code Instructions - SacramentalRecords

## About This Project
Digital sacramental records management system (SRMS) for Catholic parishes. Replaces manual register books. Manages Baptismal, First Communion, Confirmation, Marriage, and Death registers. Cross-parish notification system per Canon Law. Person-centric data model tracking each individual's sacramental life.

## About Me (Chris Treadaway)
Product builder, not a coder. I bring requirements and vision — you handle implementation.

**Working with me:**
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
❌ NEVER include: real parish names → [Parish Name], real person names → [Person Name], baptismal dates tied to real people, sponsor/godparent names → [Sponsor Name], marriage details, death records, Canon Law case numbers, file paths with /Users/christreadaway → use ~/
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
```
npm install
npm run db:seed
npm run dev
```
Opens at http://localhost:5173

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
Last Updated: February 16, 2026


## Branch Rules
Always work on the main branch. Do not create new branches unless explicitly asked. Commit and push all changes directly to main.

