// Workspace Add-on homepage card — shown in the right-hand add-on rail
// in EVERY Google Doc once this add-on is installed to the account.
function onHomepage(e) {
  const button = CardService.newTextButton()
    .setText('Open Spell Checker')
    .setOnClickAction(CardService.newAction().setFunctionName('showSidebar'));
  const section = CardService.newCardSection().addWidget(button);
  return CardService.newCardBuilder()
    .setHeader(CardService.newCardHeader().setTitle('Spell & Punctuation Checker'))
    .addSection(section)
    .build();
}

function showSidebar() {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar')
    .setTitle('Spell & Punctuation Checker');
  DocumentApp.getUi().showSidebar(html);
}

// --- Two separate, narrowly-focused prompts instead of one that does everything ---
// (Asking for 5 different kinds of issues in a single pass made the model less
// thorough on all of them, including the spelling/punctuation it used to catch reliably.)

const PROOFREAD_SYSTEM =
  'You are a careful proofreader for English and Hebrew text (which may be mixed). ' +
  'Find EVERY spelling, punctuation, and grammar error — do not stop after the first few. ' +
  'For each error give the exact original substring, a suggested fix, and a short reason. ' +
  'Also return the fully corrected text. ' +
  'If there are genuinely no errors, return the text unchanged with an empty issues list.';

const PROOFREAD_SCHEMA = {
  type: 'object',
  properties: {
    corrected_text: { type: 'string' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['spelling', 'punctuation', 'grammar'] },
          original: { type: 'string' },
          suggestion: { type: 'string' },
          reason: { type: 'string' }
        },
        required: ['type', 'original', 'suggestion', 'reason'],
        additionalProperties: false
      }
    }
  },
  required: ['corrected_text', 'issues'],
  additionalProperties: false
};

const REPETITION_SYSTEM =
  'You are reviewing a Hebrew/English document ONLY for repeated or redundant content. ' +
  'Ignore spelling, punctuation, and grammar entirely — a separate pass already handles those. ' +
  'Find REPETITION, in two forms, both flagged with type="repetition": ' +
  '(a) a full sentence/line/paragraph duplicated (appears twice in a row or close together, ' +
  'usually a copy-paste mistake) — "original" is the exact duplicated text, "suggestion" is an ' +
  'empty string (meaning: delete it); ' +
  '(b) the same short word or phrase reused across two nearby sentences (reads repetitive even ' +
  'though each sentence is otherwise different) — "original" is that exact phrase, and ' +
  '"suggestion" is a natural alternative phrasing/synonym to replace the SECOND occurrence with ' +
  '(never empty for this case, since removing the phrase would break the sentence). ' +
  'Only flag phrase reuse that is genuinely close together and noticeable — not common short words. ' +
  'Also find REDUNDANCY, flagged with type="redundant": two nearby sentences that restate the same ' +
  'idea in different words (not identical text — a paraphrase repeating a point already made). ' +
  '"original" is the second (redundant) sentence, "reason" should name the earlier sentence it ' +
  'repeats, and "suggestion" must equal "original" unchanged (this type is informational only — ' +
  'flagged for the writer to judge, never auto-applied). Do not flag intentional repetition used ' +
  'for rhetorical emphasis — only flag it when it reads like an unintentional restatement. ' +
  'Every issue needs "occurrence": which numbered time this exact "original" text appears in the ' +
  'document (1 = first time it appears, 2 = second time, etc). For repetition, set occurrence to the ' +
  'LATER copy (e.g. 2) — that is the one "suggestion" replaces or removes; the first occurrence is ' +
  'left untouched. For redundant, set occurrence to 1. ' +
  'If there is genuinely no repetition or redundancy, return an empty issues list.';

const REPETITION_SCHEMA = {
  type: 'object',
  properties: {
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['repetition', 'redundant'] },
          original: { type: 'string' },
          suggestion: { type: 'string' },
          reason: { type: 'string' },
          occurrence: { type: 'integer' }
        },
        required: ['type', 'original', 'suggestion', 'reason', 'occurrence'],
        additionalProperties: false
      }
    }
  },
  required: ['issues'],
  additionalProperties: false
};

// Reads the doc, asks Claude (in two focused passes) for issues, highlights them, returns them.
function checkDocument() {
  const body = DocumentApp.getActiveDocument().getBody();
  const text = body.getText();
  if (!text.trim()) return { error: 'The document is empty.' };

  const apiKey = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!apiKey) return { error: 'No API key set. Add ANTHROPIC_API_KEY in Project Settings → Script Properties.' };

  const proofread = callClaude(apiKey, text, PROOFREAD_SYSTEM, PROOFREAD_SCHEMA);
  if (proofread.error) return proofread;

  const repetition = callClaude(apiKey, text, REPETITION_SYSTEM, REPETITION_SCHEMA);
  if (repetition.error) return repetition;

  const issues = (proofread.issues || []).concat(repetition.issues || []);
  highlightIssues(issues);   // visual only — never changes the text
  return { issues: issues };
}

// One Claude API call with a given system prompt + schema; returns the parsed JSON
// object on success, or { error: '...' } on any failure.
function callClaude(apiKey, text, system, schema) {
  const payload = {
    model: 'claude-sonnet-5',
    max_tokens: 8192,
    thinking: { type: 'disabled' },
    system: system,
    messages: [{ role: 'user', content: text }],
    output_config: { format: { type: 'json_schema', schema: schema } }
  };

  const response = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  if (response.getResponseCode() !== 200) {
    return { error: 'API error ' + response.getResponseCode() + ': ' + response.getContentText() };
  }

  const json = JSON.parse(response.getContentText());
  const block = (json.content || []).find(function (b) { return b.type === 'text'; });
  if (!block) {
    return { error: 'No text in response. stop_reason=' + json.stop_reason + ' content=' + JSON.stringify(json.content) };
  }
  return JSON.parse(block.text);
}

// --- Highlighting (visual marking only) ---
const HIGHLIGHT_COLORS = { spelling: '#fff2a8', punctuation: '#bfe3ff', grammar: '#ffcfe0', repetition: '#d9c2ff', redundant: '#ffdcb3' };

function highlightIssues(issues) {
  clearHighlights();
  const body = DocumentApp.getActiveDocument().getBody();
  issues.forEach(function (it) {
    if (!it.original) return;
    const color = HIGHLIGHT_COLORS[it.type] || '#fff2a8';
    if (it.type === 'repetition') {
      const found = findNthMatch(body, it.original, it.occurrence || 2);
      if (found) found.getElement().asText().setBackgroundColor(found.getStartOffset(), found.getEndOffsetInclusive(), color);
    } else {
      highlightPhrase(body, it.original, color);
    }
  });
}

function highlightPhrase(body, phrase, color) {
  let found = body.findText(escapeForFind(phrase));
  while (found) {
    const el = found.getElement().asText();
    el.setBackgroundColor(found.getStartOffset(), found.getEndOffsetInclusive(), color);
    found = body.findText(escapeForFind(phrase), found);
  }
}

// Finds the n-th (1-indexed) occurrence of phrase in the document —
// used for repetition issues, where the 1st and 2nd occurrence are identical
// text and only ONE of them (the duplicate) should be touched.
function findNthMatch(body, phrase, n) {
  let found = body.findText(escapeForFind(phrase));
  let count = 1;
  while (found && count < n) {
    found = body.findText(escapeForFind(phrase), found);
    count++;
  }
  return found;
}

function clearHighlights() {
  const text = DocumentApp.getActiveDocument().getBody().editAsText();
  const len = text.getText().length;
  if (len > 0) text.setBackgroundColor(0, len - 1, null);
  return { ok: true };
}

// findText treats its argument as a regex, so escape special characters.
function escapeForFind(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function applyFix(issue) {
  const body = DocumentApp.getActiveDocument().getBody();
  const found = issue.type === 'repetition'
    ? findNthMatch(body, issue.original, issue.occurrence || 2)
    : body.findText(escapeForFind(issue.original));
  if (!found) return { ok: false, message: 'Could not find that text (it may have changed).' };
  replaceRange(found.getElement().asText(), found.getStartOffset(), found.getEndOffsetInclusive(), issue.suggestion);
  return { ok: true };
}

function applyAllFixes(issues) {
  const body = DocumentApp.getActiveDocument().getBody();
  let applied = 0;
  (issues || []).forEach(function (it) {
    if (!it.original) return;
    const found = it.type === 'repetition'
      ? findNthMatch(body, it.original, it.occurrence || 2)
      : body.findText(escapeForFind(it.original));
    if (found) {
      replaceRange(found.getElement().asText(), found.getStartOffset(), found.getEndOffsetInclusive(), it.suggestion);
      applied++;
    }
  });
  clearHighlights();
  return { ok: true, applied: applied, total: (issues || []).length };
}

// Replace text while keeping the ORIGINAL word's formatting (font, bold, size…),
// and remove the highlight background so the fixed word looks normal.
function replaceRange(el, start, end, replacement) {
  const attrs = el.getAttributes(start);
  attrs[DocumentApp.Attribute.BACKGROUND_COLOR] = null;
  el.deleteText(start, end);
  el.insertText(start, replacement);
  if (replacement.length > 0) {
    el.setAttributes(start, start + replacement.length - 1, attrs);
  }
}
