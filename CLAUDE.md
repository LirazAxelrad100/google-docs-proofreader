# Google Docs Proofreader

A Google Docs **Workspace Add-on** that checks spelling, punctuation, grammar,
repetition, and redundancy in English and Hebrew (mixed text OK), powered by
Claude (`claude-sonnet-5`). Runs as a sidebar inside any Google Doc.

## What it does
- Checks spelling, punctuation, grammar
- Flags **repetition**: exact duplicate lines/sentences (auto-fixable — deletes
  the extra copy) and repeated short phrases nearby (suggests a rephrase)
- Flags **redundancy**: two nearby sentences restating the same idea in
  different words (informational only, no auto-fix — a judgment call)
- Highlights issues in the doc, color-coded by type; sidebar list is grouped
  by type and collapsible
- Fixes only applied on click ("Apply this fix" / "Apply all fixes") — never
  automatic

## Status
Working and stable as of 2026-08-13. Installed as a standalone add-on (not
container-bound) — install once via Deploy → Test deployments in the Apps
Script project, then it's available in every Doc on the account.

## Files
- `Code.gs` — server logic: two separate Claude API calls (`PROOFREAD_*` for
  spelling/punctuation/grammar, `REPETITION_*` for repetition/redundancy),
  highlighting, apply-fix logic
- `Sidebar.html` — the sidebar UI
- `appsscript.json` — manifest (declares it as a Workspace Add-on)

## Key decisions
- **Two separate Claude calls, not one.** Asking for 5 issue categories in a
  single prompt/schema reduced recall on all of them, including
  spelling/punctuation that used to work reliably. Split into a focused
  `PROOFREAD` pass and a focused `REPETITION` pass, merged in `checkDocument()`.
  If adding more categories later, keep this pattern — don't pile onto one prompt.
- **`thinking: { type: 'disabled' }` is required** in the API payload. Without
  it, the model can burn the whole `max_tokens` budget on thinking and return
  no actual answer (`stop_reason: max_tokens`, empty `text` block).
- **`occurrence` field** on each issue (which numbered appearance of `original`
  text in the doc) lets fixes target the correct copy when the same text isn't
  unique — needed for repetition/redundancy, and incidentally fixes the older
  "duplicate word" apply-fix limitation too.
- API key lives in Script Properties (`ANTHROPIC_API_KEY`), never in code —
  safe for the public GitHub repo.

## Things NOT to redo
- **Click-to-sync (click a colored word → sidebar jumps to it): tried and
  reverted.** Built via polling `DocumentApp.getCursor()` every 1.5s — too
  laggy (2-4s+ per round-trip) and unreliable (cursor reads didn't always
  update on click). This is an Apps Script platform limitation, not a code
  bug — don't re-attempt with faster polling; would need a different approach
  entirely if revisited.
- Grammar detection for Hebrew has a known model-quality gap (picks a
  plausible-but-wrong correction for ambiguous typos sometimes) — not a code
  issue, deferred.

## Possible next steps (not started)
- `clasp` for live local↔cloud sync (currently a manual copy-paste snapshot)
- Check just the current **selection** instead of the whole doc
