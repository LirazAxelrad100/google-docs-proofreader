<img width="1118" height="695" alt="Screenshot 2026-08-04 at 15 01 47" src="https://github.com/user-attachments/assets/003eee8f-82d8-4610-8b48-931c524517f7" />

# Google Docs Proofreader

A Google Docs add-on that checks **spelling, punctuation, and grammar** in
**English and Hebrew**, powered by Claude (Anthropic). Built because existing
tools don't handle Hebrew well, and I wanted proofreading that lives directly
inside Google Docs.

## What it does
- Checks spelling, punctuation, and grammar in English, Hebrew, or mixed text
- Runs inside Google Docs as a sidebar (Extensions → Apps Script add-on)
- **Highlights** errors in the document, colour-coded by type
  (spelling / punctuation / grammar)
- **Suggests** fixes — you choose: apply one at a time, or "Apply all fixes"
- Never changes your text automatically; nothing is applied without a click

## How it works
- Reads the document text directly via Apps Script (no copy-paste)
- Sends it to Claude (`claude-sonnet-5`) with a structured-JSON prompt
- Applies fixes in place while preserving the original formatting
- Runs as a **standalone Workspace Add-on** — install once, use in every Google Doc
  (no per-document setup)

## Setup
1. Go to [script.google.com](https://script.google.com) → **New project**.
2. Add the files from this repo: `Code.gs`, `Sidebar.html`, `appsscript.json`
   (in the editor, use the gear icon → "Show appsscript.json" to edit the manifest file).
3. In Project Settings → Script Properties, add `ANTHROPIC_API_KEY` with your
   own [Anthropic API key](https://console.anthropic.com) (stored in Google,
   never in this repo).
4. Deploy → **Test deployments** → install the add-on for your account.
5. Open any Google Doc → the add-on icon appears in the right-hand rail → click
   it, then "Open Spell Checker".

## Tech
- Google Apps Script (Docs add-on)
- Anthropic Claude API with structured JSON output
- Vanilla HTML/JS sidebar
