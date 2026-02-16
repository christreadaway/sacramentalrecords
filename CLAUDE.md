# Claude Code Instructions - SacramentalRecords

## About This Project
Digital sacramental records management system for Catholic parishes. Replaces manual, handwritten record-keeping across five physical register books (Baptismal, First Communion, Confirmation, Marriage, Death) with a single integrated digital platform. Built from real parish secretary interview and physical register page analysis.

## About Me (Chris Treadaway)
Product builder, not a coder. I bring requirements and vision — you handle implementation.

**Working with me:**
- Bias toward action - just do it, don't argue
- Make terminal commands dummy-proof (always start with `cd ~/sacramentalrecords`)
- Minimize questions - make judgment calls and tell me what you chose
- I get interrupted frequently - always end sessions with a handoff note

## Tech Stack
[To be determined - likely web app with database]

## File Paths
- **Always use:** `~/sacramentalrecords/path/to/file`
- **Never use:** `/Users/christreadaway/...`
- **Always start commands with:** `cd ~/sacramentalrecords`

## PII Rules (CRITICAL - Sacred sacramental records)
❌ NEVER include:
- Real parish names → use [Parish Name]
- Real person names → use [Person Name]
- Birth dates, marriage dates → use placeholder dates
- Parent names → use [Parent Name]
- Sponsor names → use [Sponsor Name]
- Minister names → use [Minister Name]
- Addresses, phone numbers
- File paths with /Users/christreadaway → use ~/

✅ ALWAYS use placeholders

**Extreme sensitivity:** These are sacred Church records. Handle with utmost care and privacy.

## Key Features (From Spec)
- **Five Register Books:**
  - Baptismal Register
  - First Communion Register
  - Confirmation Register
  - Marriage Register
  - Death Register

- **Record Entry:**
  - Digital forms replacing handwritten entries
  - Auto-increment record numbers
  - Date/time stamps
  - Minister/witness tracking
  - Parent/sponsor information

- **Search & Retrieval:**
  - Search across all registers
  - Filter by date, name, sacrament type
  - Generate certificates
  - Print formatted records

- **Reporting:**
  - Annual sacrament statistics
  - Diocese reporting requirements
  - Custom date range reports

## Business Context
Built from real parish secretary interview at [Parish Name] in Austin, TX. Based on analysis of 8 physical register book pages showing actual record-keeping practices.

## Session End Routine
Before ending EVERY session, Claude will automatically create/update SESSION_NOTES.md:

```markdown
## [Date] [Time] - [Brief Description]

### What We Built
- [Feature 1]: [files modified]
- [Feature 2]: [what was implemented]

### Technical Details
Files changed:
- path/to/file.ext (what changed)
- path/to/file2.ext (what changed)

Code patterns used:
- [Pattern or approach used]
- [Libraries or techniques applied]

### Current Status
✅ Working: [what's tested and works]
❌ Broken: [known issues]
🚧 In Progress: [incomplete features]

### Branch Info
Branch: [branch-name]
Commits: [X files changed, Y insertions, Z deletions]
Ready to merge: [Yes/No - why or why not]

### Decisions Made
- [Decision 1 and rationale]
- [Decision 2 and rationale]

### Next Steps
1. [Priority 1 with specific action]
2. [Priority 2 with specific action]
3. [Priority 3 with specific action]

### Questions/Blockers
- [Open question or blocker]
- [Uncertainty that needs resolution]
```

**To execute:** Say "Append session notes to SESSION_NOTES.md" and Claude will:
1. Create/update SESSION_NOTES.md in repo root
2. Add new session at the TOP (most recent first)
3. Commit the file to current branch
4. Confirm completion

SESSION_NOTES.md is committed to the repo and tracks all session progress over time.

## Git Branch Strategy
- Claude Code creates new branch per session
- Merge to main when stable
- Delete merged branches immediately

## Current Status
Spec complete - ready for development (25% progress as of Feb 2026).

---
Last Updated: February 16, 2026


## Session Management

### Reading Past Work
- `SESSION_NOTES.md` contains complete session history with detailed conversations
- Read this file at session start if you need context on recent work
- Sessions are ordered newest-first with full technical details

### Ending Sessions
At the end of each session, say:
> "Append session notes to SESSION_NOTES.md"

Claude will automatically:
1. Generate a detailed session entry with conversation highlights
2. Add it to the top of SESSION_NOTES.md (newest first)
3. Include all technical work, files changed, commands used
4. Commit the updated file

### What Gets Logged
- Conversation highlights (substantial exchanges)
- Technical work and implementation details
- Files modified/created
- Commands executed
- URLs and documentation referenced
- Problem-solving context and decisions made