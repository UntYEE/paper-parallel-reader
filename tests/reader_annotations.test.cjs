const assert = require('node:assert/strict');
const { test } = require('node:test');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../viewer/app.js'), 'utf8');
function between(start, end) {
  return source.slice(source.indexOf(start), source.indexOf(end));
}

test('selection recognizes paragraph containers and ignores cross-paragraph ranges', () => {
  function paragraph() {
    const card = {};
    const body = { nodeType: 1, closest: (selector) => selector === '.paragraph' ? card : body };
    return { card, body };
  }
  const a = paragraph();
  const b = paragraph();
  const range = { startContainer: a.body, endContainer: { nodeType: 3, parentElement: a.body } };
  const context = vm.createContext({
    window: { getSelection: () => ({ rangeCount: 1, getRangeAt: () => range, toString: () => ' quote ' }) },
    translationList: { contains: () => true },
  });
  vm.runInContext(between('function normalizedExcerpt', 'async function paragraphFingerprint'), context);
  vm.runInContext(between('function selectedParagraphText', 'function updateSelectionActions'), context);
  assert.equal(context.selectedParagraphText().paragraph, a.card);
  assert.equal(context.selectedParagraphText().excerpt, 'quote');
  range.endContainer = b.body;
  assert.equal(context.selectedParagraphText(), null);
});

test('annotation uses a matching fingerprint, then a unique excerpt', async () => {
  const context = vm.createContext({ TextEncoder, crypto: webcrypto });
  vm.runInContext(between('function normalizedExcerpt', 'async function annotationRequest'), context);
  const original = { id: 'old', translation: 'Text with a phrase.', displayText: 'Text with a phrase.' };
  const moved = { id: 'new', translation: 'A phrase elsewhere.', displayText: 'A phrase elsewhere.' };
  const annotation = {
    paragraphId: 'old', excerpt: 'phrase',
    fingerprint: await context.paragraphFingerprint(original.translation),
  };
  assert.equal(await context.resolveAnnotation(annotation, [original, moved]), original);
  assert.equal(await context.resolveAnnotation(annotation, [moved]), moved);
  assert.equal(await context.resolveAnnotation(annotation, [{ ...moved, displayText: 'phrase twice: phrase' }]), null);
  assert.equal(await context.resolveAnnotation(annotation, [{ ...moved, displayText: 'Different text.' }]), null);
  assert.equal(await context.resolveAnnotation(annotation, [moved, { ...moved, id: 'other' }]), null);
});

test('switching papers restores the draft and ignores a stale history response', async () => {
  const element = () => ({ textContent: '', value: '', disabled: false });
  let finishOldHistory;
  const messages = [];
  const context = vm.createContext({
    currentPaperId: 'a', loadedChatPaperId: '', chatRevision: 0,
    selectedChatParagraphId: '', selectedChatQuote: '',
    chatDrafts: new Map(), pendingChats: new Set(),
    chatStatus: element(), chatSend: element(), chatClear: element(), chatQuestion: element(),
    chatMessages: { replaceChildren: () => { messages.length = 0; } },
    setChatContext(paragraphId = '', quote = '') {
      context.selectedChatParagraphId = paragraphId;
      context.selectedChatQuote = quote;
    },
    paperApiPath: (id) => id,
    chatSessionId: (id) => id,
    renderChatMessage: (message) => messages.push(message),
    fetch: async (url) => {
      if (url === 'a/chat/a' && !finishOldHistory) {
        return new Promise((resolve) => { finishOldHistory = resolve; });
      }
      return { ok: true, json: async () => url.endsWith('qa-status') ? { ready: true } : { messages: [url] } };
    },
  });
  vm.runInContext(between('async function prepareChat', 'function renderTranslation'), context);
  const old = context.prepareChat();
  await new Promise(setImmediate);
  context.chatQuestion.value = 'Unsent A';
  context.setChatContext('a-p1', 'Quote A');
  context.currentPaperId = 'b';
  await context.prepareChat();
  assert.equal(context.chatQuestion.value, '');
  finishOldHistory({ ok: true, json: async () => ({ messages: ['stale A'] }) });
  await old;
  assert.deepEqual(messages, ['b/chat/b']);
  context.currentPaperId = 'a';
  await context.prepareChat();
  assert.equal(context.chatQuestion.value, 'Unsent A');
  assert.equal(context.selectedChatQuote, 'Quote A');
  assert.deepEqual(messages, ['a/chat/a']);
});
