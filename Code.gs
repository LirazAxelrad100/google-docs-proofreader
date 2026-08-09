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

// Reads the doc, asks Claude for issues, highlights them (no text changes), returns them.
function checkDocument() {
  const body = DocumentApp.getActiveDocument().getBody();
  const text = body.getText();
  if (!text.trim()) return { error: 'The document is empty.' };

  const apiKey = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!apiKey) return { error: 'No API key set. Add ANTHROPIC_API_KEY in Project Settings → Script Properties.' };

  const system =
    'You are a careful proofreader for English and Hebrew text (which may be mixed). ' +
    'Find EVERY spelling, punctuation, and grammar error — do not stop after the first few. ' +
    'For each error give the exact original substring, a suggested fix, and a short reason. ' +
    'Also return the fully corrected text. ' +
    'If there are genuinely no errors, return the text unchanged with an empty issues list.';

  const schema = {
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
  const data = JSON.parse(block.text);

  highlightIssues(data.issues || []);   // visual only — never changes the text
  return data;
}

// --- Highlighting (visual marking only) ---
const HIGHLIGHT_COLORS = { spelling: '#fff2a8', punctuation: '#bfe3ff', grammar: '#ffcfe0' };

function highlightIssues(issues) {
  clearHighlights();
  const body = DocumentApp.getActiveDocument().getBody();
  issues.forEach(function (it) {
    if (it.original) highlightPhrase(body, it.original, HIGHLIGHT_COLORS[it.type] || '#fff2a8');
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



function applyFix(original, suggestion) {
  const body = DocumentApp.getActiveDocument().getBody();
  const found = body.findText(escapeForFind(original));
  if (!found) return { ok: false, message: 'Could not find that text (it may have changed).' };
  replaceRange(found.getElement().asText(), found.getStartOffset(), found.getEndOffsetInclusive(), suggestion);
  return { ok: true };
}

function applyAllFixes(issues) {
  const body = DocumentApp.getActiveDocument().getBody();
  let applied = 0;
  (issues || []).forEach(function (it) {
    if (!it.original) return;
    const found = body.findText(escapeForFind(it.original));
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