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
```markdown
## Session Handoff - [Date]

### What We Built
- [Feature 1]: [files modified]

### Current Status
✅ Working: [tested features]
❌ Broken: [known issues]
🚧 In Progress: [incomplete]

### Files Changed
- [file]

### Current Branch
Branch: [branch-name]
Ready to merge: [Yes/No]

### Next Steps
1. [Priority 1]
2. [Priority 2]
```

## Git Branch Strategy
- Claude Code creates new branch per session
- Merge to main when stable
- Delete merged branches immediately

## Current Status
Spec complete - ready for development (25% progress as of Feb 2026).

---
Last Updated: February 16, 2026
