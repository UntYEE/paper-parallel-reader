import { createPdfReader } from "./pdf-reader.js";

const DEFAULT_PDF = "https://arxiv.org/pdf/1706.03762";
const DEFAULT_TRANSLATION = "./translations/attention-is-all-you-need.sample.json";
const BACKEND_URL =
  new URLSearchParams(window.location.search).get("backend") || window.location.origin;

const fallbackData = {
  title: "Attention Is All You Need",
  paperUrl: DEFAULT_PDF,
  coverage: "Sample structure only",
  sections: [
    {
      id: "abstract",
      title: "Abstract",
      pageStart: 1,
      paragraphs: [
        {
          id: "abstract-p1",
          page: 1,
          anchor: "Abstract, paragraph 1",
          translation:
            "主流的序列转导模型通常基于复杂的循环神经网络或卷积神经网络，并包含编码器和解码器。表现最好的模型还会通过注意力机制连接编码器和解码器。本文提出一种新的简单网络架构 Transformer，它完全基于注意力机制，彻底去掉循环和卷积。"
        }
      ]
    }
  ]
};

const paperFrame = document.querySelector("#paper-frame");
const pdfUrlInput = document.querySelector("#pdf-url");
const pdfFileInput = document.querySelector("#pdf-file");
const paperSearchResults = document.querySelector("#paper-search-results");
const paperLibrary = document.querySelector("#paper-library");
const libraryToggle = document.querySelector("#library-toggle");
const librarySearch = document.querySelector("#library-search");
const libraryList = document.querySelector("#library-list");
const libraryCount = document.querySelector("#library-count");
const translationUrlInput = document.querySelector("#translation-url");
const translationFileInput = document.querySelector("#translation-file");
const translationList = document.querySelector("#translation-list");
const sectionTemplate = document.querySelector("#section-template");
const paragraphTemplate = document.querySelector("#paragraph-template");
const paperMeta = document.querySelector("#paper-meta");
const searchBox = document.querySelector("#search-box");
const anchorToggle = document.querySelector("#anchor-toggle");
const translationFocusToggle = document.querySelector("#translation-focus-toggle");
const compactToggle = document.querySelector("#compact-toggle");
const themeToggle = document.querySelector("#theme-toggle");
const generatorForm = document.querySelector("#generator-form");
const generateTitleInput = document.querySelector("#generate-title");
const generateOutputInput = document.querySelector("#generate-output");
const generatePagesInput = document.querySelector("#generate-pages");
const generateParallelismInput = document.querySelector("#generate-parallelism");
const generateSourceModeInput = document.querySelector("#generate-source-mode");
const generateSavedPdfSelect = document.querySelector("#generate-saved-pdf");
const generatePdfInput = document.querySelector("#generate-pdf");
const generateDryRunInput = document.querySelector("#generate-dry-run");
const generateForceInput = document.querySelector("#generate-force");
const generateButton = document.querySelector("#generate-button");
const generateStatus = document.querySelector("#generate-status");
const storageUsage = document.querySelector("#storage-usage");
const clearSearchCacheButton = document.querySelector("#clear-search-cache");
const deleteCachedPaperButton = document.querySelector("#delete-cached-paper");
const chatToggle = document.querySelector("#chat-toggle");
const chatDrawer = document.querySelector("#chat-drawer");
const chatClose = document.querySelector("#chat-close");
const chatClear = document.querySelector("#chat-clear");
const chatStatus = document.querySelector("#chat-status");
const chatMessages = document.querySelector("#chat-messages");
const chatContext = document.querySelector("#chat-context");
const chatForm = document.querySelector("#chat-form");
const chatQuestion = document.querySelector("#chat-question");
const chatSend = document.querySelector("#chat-send");
const referencePopover = document.querySelector("#reference-popover");
const selectionActions = document.querySelector("#selection-actions");
const annotationsPanel = document.querySelector("#annotations-panel");
const annotationList = document.querySelector("#annotation-list");
const annotationStatus = document.querySelector("#annotation-status");
const annotationEditor = document.querySelector("#annotation-editor");
const annotationForm = document.querySelector("#annotation-form");
const annotationNote = document.querySelector("#annotation-note");
const annotationError = document.querySelector("#annotation-error");
const annotationTranslation = document.querySelector("#annotation-translation");
const annotationTranslationStatus = document.querySelector("#annotation-translation-status");
const translateAnnotationButton = document.querySelector("#translate-annotation");
const pdfReaderElement = document.querySelector("#pdf-reader");
const pdfExternalTools = document.querySelector("#pdf-external-tools");
let activePdfPaperId = "";
let pdfNotesRevision = 0;
const pdfReader = createPdfReader(pdfReaderElement, {
  annotate(target, translate) {
    showAnnotationEditor(target);
    if (translate) translateAnnotation();
  },
  edit: showAnnotationEditor,
  changed: refreshPdfNotes,
});
let selectedTranslation = null;
let annotationPaperId = "";
let annotationRevision = 0;
let annotationRenderRevision = 0;
let annotations = [];
let annotationTarget = null;

let currentData = fallbackData;
let currentPaperSourceUrl = DEFAULT_PDF;
let currentPaperFrameUrl = DEFAULT_PDF;
let currentSavedPdfName = "";
let currentPaperFile = null;
let currentPaperId = "";
let selectedChatParagraphId = "";
let loadedChatPaperId = "";
let chatRevision = 0;
let selectedChatQuote = "";
const chatDrafts = new Map();
const pendingChats = new Set();
let cachedPapers = [];
let cachedSelectionRevision = 0;
let libraryState = "loading";
let libraryRevision = 0;

function savedPdfNameFromUrl(url) {
  try {
    const parsed = new URL(url, window.location.href);
    if (!parsed.pathname.includes("/api/papers/")) return "";
    return decodeURIComponent(parsed.pathname.split("/").pop() || "");
  } catch {
    return "";
  }
}

function isBackendPaperUrl(url) {
  try {
    const parsed = new URL(url, window.location.href);
    const backend = new URL(BACKEND_URL);
    return parsed.origin === backend.origin && parsed.pathname.startsWith("/api/papers/");
  } catch {
    return false;
  }
}

function getParam(name, fallback) {
  const value = new URLSearchParams(window.location.search).get(name);
  return value || fallback;
}

function setPaperUrl(url, inputValue = url, paperId = "") {
  const previousUrl = currentPaperFrameUrl;
  const previousPaper = activePdfPaperId;
  currentPaperSourceUrl = inputValue;
  currentPaperFrameUrl = url;
  pdfUrlInput.value = inputValue;
  const local = isBackendPaperUrl(url) || url.startsWith("blob:");
  activePdfPaperId = local ? paperId || cachedPapers.find((paper) => paper.name === savedPdfNameFromUrl(url))?.paperId || "" : "";
  if (!activePdfPaperId && local && !url.startsWith("blob:")) {
    const name = savedPdfNameFromUrl(url).replace(/\.pdf$/i, "");
    activePdfPaperId = name.startsWith("arxiv-") ? `arxiv:${name.slice(6)}` : `file:${name}`;
  }
  if (annotationEditor.open && annotationTarget?.pdf && annotationTarget.paperId !== activePdfPaperId) annotationEditor.close();
  paperFrame.hidden = local;
  pdfReaderElement.hidden = !local;
  pdfExternalTools.hidden = local || !/^https?:/i.test(url);
  if (local) {
    pdfReaderElement.querySelector(".pdf-original").href = url;
    paperFrame.removeAttribute("src");
  } else {
    paperFrame.src = url;
  }
  if (previousUrl !== url || previousPaper !== activePdfPaperId || !local) {
    pdfReader.open(url, activePdfPaperId);
  }
}

function setGenerateStatus(message, tone = "neutral") {
  generateStatus.textContent = message;
  generateStatus.dataset.tone = tone;
}

function setViewPreference(name, enabled) {
  document.body.classList.toggle(name, enabled);
  localStorage.setItem(`paper-reader:${name}`, enabled ? "1" : "0");
}

function outputNameFromPdf(name) {
  return name.replace(/\.pdf$/i, ".json");
}

function applyPaperInfo(data) {
  if (!data?.name) return;
  const localPdfUrl = data.fileUrl ? `${BACKEND_URL}${data.fileUrl}` : data.pdfUrl;
  setPaperUrl(localPdfUrl, data.sourceUrl || localPdfUrl, data.paperId);
  selectSavedPdf(data.name);
  if (data.title) {
    generateTitleInput.value = data.title;
  }
  generateOutputInput.value = data.outputName || outputNameFromPdf(data.name);
  if (data.paperId && data.paperId !== currentPaperId) {
    searchBox.value = "";
    translationUrlInput.value = "";
    renderTranslation({ title: data.title || data.name, paperId: data.paperId, sections: [] });
  }
}

function selectSavedPdf(name) {
  currentSavedPdfName = name || "";
  generateSavedPdfSelect.value = currentSavedPdfName;
  updateLibrarySelection();
}

function pageRange(section) {
  if (section.pageStart && section.pageEnd && section.pageStart !== section.pageEnd) {
    return `pp. ${section.pageStart}-${section.pageEnd}`;
  }
  if (section.pageStart || section.pageEnd) return `p. ${section.pageStart || section.pageEnd}`;
  return "";
}

function paragraphPageLabel(paragraph) {
  if (paragraph.page && paragraph.pageEnd && paragraph.pageEnd !== paragraph.page) {
    return `p. ${paragraph.page}-${paragraph.pageEnd}`;
  }
  return paragraph.page ? `p. ${paragraph.page}` : "";
}

function normalizeSections(data) {
  if (Array.isArray(data?.sections)) {
    return data.sections.map((section, sectionIndex) => ({
      id: section.id || `section-${sectionIndex + 1}`,
      title: section.title || `Section ${sectionIndex + 1}`,
      pageStart: section.pageStart || "",
      pageEnd: section.pageEnd || "",
      paragraphs: Array.isArray(section.paragraphs)
        ? section.paragraphs.map((paragraph, paragraphIndex) => ({
            id: paragraph.id || `${section.id || `section-${sectionIndex + 1}`}-p${paragraphIndex + 1}`,
            page: paragraph.page || "",
            pageEnd: paragraph.pageEnd || "",
            anchor: paragraph.anchor || "",
            sourceText: paragraph.sourceText || "",
            status: paragraph.status || (paragraph.translation ? "translated" : "needs_ocr"),
            translation: paragraph.translation || "",
            note: paragraph.note || ""
          })).filter((paragraph) => paragraph.status !== "skipped")
        : []
    })).filter((section) => section.paragraphs.length > 0);
  }

  if (Array.isArray(data?.segments)) {
    return [
      {
        id: "legacy",
        title: "Legacy Segments",
        pageStart: "",
        pageEnd: "",
        paragraphs: data.segments.map((segment, index) => ({
          id: segment.id || `segment-${index + 1}`,
          page: segment.page || "",
          anchor: segment.source ? `Segment ${index + 1}` : "",
          status: segment.translation ? "translated" : "needs_ocr",
          translation: segment.translation || "",
          note: ""
        }))
      }
    ];
  }

  return [];
}

function filterSections(sections, query) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return sections;

  return sections
    .map((section) => {
      const sectionText = `${section.title} ${pageRange(section)}`.toLowerCase();
      const paragraphs = section.paragraphs.filter((paragraph) => {
        const paragraphText = `${paragraph.anchor} ${paragraph.translation} ${paragraph.note}`.toLowerCase();
        return sectionText.includes(normalizedQuery) || paragraphText.includes(normalizedQuery);
      });
      return { ...section, paragraphs };
    })
    .filter((section) => section.paragraphs.length > 0);
}

function protectMathForMarkdown(source) {
  const formulas = [];
  const register = (formula) => {
    const token = `MATHRENDER${formulas.length}TOKEN`;
    formulas.push(formula);
    return token;
  };
  let markdown = source.replace(/\$\$[\s\S]*?\$\$/g, register);
  markdown = markdown.replace(/\\\[[\s\S]*?\\\]/g, register);
  markdown = markdown.replace(/\\\([\s\S]*?\\\)/g, register);
  markdown = markdown.replace(/(^|[^\\$])\$(?!\$)([^\n]*?[^\\])\$(?!\$)/g, (match, prefix) => {
    const formula = match.slice(prefix.length);
    return `${prefix}${register(formula)}`;
  });
  return { markdown, formulas };
}

function restoreMathAfterMarkdown(element, formulas) {
  const tokenPattern = /MATHRENDER([0-9]+)TOKEN/g;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);

  textNodes.forEach((node) => {
    const value = node.nodeValue || "";
    tokenPattern.lastIndex = 0;
    if (!tokenPattern.test(value)) return;

    tokenPattern.lastIndex = 0;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const match of value.matchAll(tokenPattern)) {
      fragment.append(document.createTextNode(value.slice(cursor, match.index)));
      const math = document.createElement("span");
      math.className = "math-source";
      math.textContent = formulas[Number(match[1])] || "";
      fragment.append(math);
      cursor = match.index + match[0].length;
    }
    fragment.append(document.createTextNode(value.slice(cursor)));
    node.replaceWith(fragment);
  });
}

function protectLiteralTokensForMarkdown(source) {
  const tokens = [];
  const markdown = source.replace(/<\/?[A-Za-z][A-Za-z0-9_-]*(?:\s[^>\n]*)?>/g, (value) => {
    const token = `LITERALRENDER${tokens.length}TOKEN`;
    tokens.push(value);
    return token;
  });
  return { markdown, tokens };
}

function restoreLiteralTokensAfterMarkdown(element, tokens) {
  const tokenPattern = /LITERALRENDER([0-9]+)TOKEN/g;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);
  textNodes.forEach((node) => {
    const value = node.nodeValue || "";
    tokenPattern.lastIndex = 0;
    if (!tokenPattern.test(value)) return;
    tokenPattern.lastIndex = 0;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const match of value.matchAll(tokenPattern)) {
      fragment.append(document.createTextNode(value.slice(cursor, match.index)));
      const literal = document.createElement("code");
      literal.textContent = tokens[Number(match[1])] || "";
      fragment.append(literal);
      cursor = match.index + match[0].length;
    }
    fragment.append(document.createTextNode(value.slice(cursor)));
    node.replaceWith(fragment);
  });
}

function renderLatexInElement(element) {
  if (typeof window.renderMathInElement !== "function") return;
  window.renderMathInElement(element, {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "\\[", right: "\\]", display: true },
      { left: "\\(", right: "\\)", display: false },
      { left: "$", right: "$", display: false }
    ],
    throwOnError: false,
    strict: "ignore"
  });
}

function renderMarkdownWithMath(element, source) {
  const protectedMath = protectMathForMarkdown(source || "");
  const protectedLiterals = protectLiteralTokensForMarkdown(protectedMath.markdown);
  if (window.marked?.parse && window.DOMPurify?.sanitize) {
    const html = window.marked.parse(protectedLiterals.markdown, { gfm: true, breaks: false });
    element.innerHTML = window.DOMPurify.sanitize(html);
    restoreMathAfterMarkdown(element, protectedMath.formulas);
    restoreLiteralTokensAfterMarkdown(element, protectedLiterals.tokens);
  } else {
    element.textContent = source || "";
  }

  renderLatexInElement(element);
}

function inferPaperId(data = currentData) {
  if (data?.paperId) return data.paperId;
  const cached = cachedPapers.find((paper) => paper.name === currentSavedPdfName);
  if (cached?.paperId) return cached.paperId;
  const arxivName = currentSavedPdfName.match(/^arxiv-(.+)\.pdf$/i);
  if (arxivName) return `arxiv:${arxivName[1]}`;
  const source = `${data?.paperUrl || ""} ${currentPaperSourceUrl || ""}`;
  const arxivUrl = source.match(/arxiv\.org\/(?:pdf|abs)\/([^?#\s/]+?)(?:\.pdf)?(?:[?#\s]|$)/i);
  if (arxivUrl) return `arxiv:${arxivUrl[1]}`;
  if (data?.paperUrl) return `url:${data.paperUrl}`;
  return currentSavedPdfName ? `file:${currentSavedPdfName.replace(/\.pdf$/i, "")}` : "";
}

function chatSessionId(paperId) {
  const key = `paper-chat-session:${paperId}`;
  let sessionId = localStorage.getItem(key);
  if (!sessionId) {
    sessionId = window.crypto?.randomUUID?.() || `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    localStorage.setItem(key, sessionId);
  }
  return sessionId;
}

function paperApiPath(paperId) {
  return `${BACKEND_URL}/api/papers/${encodeURIComponent(paperId)}`;
}

function setPdfPage(page) {
  if (!page) return;
  if (!pdfReaderElement.hidden) {
    pdfReader.goTo(page);
    return;
  }
  const [base, rawFragment = ""] = currentPaperFrameUrl.split("#", 2);
  const fragment = new URLSearchParams(rawFragment);
  fragment.set("page", String(page));
  paperFrame.src = `${base}#${fragment.toString()}`;
}

function navigateToParagraph(paragraphId, page = "") {
  let target = document.getElementById(paragraphId);
  if (!target && searchBox.value) {
    searchBox.value = "";
    renderTranslation(currentData);
    target = document.getElementById(paragraphId);
  }
  if (target) {
    if (target.matches("details")) target.open = true;
    document.querySelectorAll(".reference-target").forEach((element) => element.classList.remove("reference-target"));
    target.classList.add("reference-target");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => target.classList.remove("reference-target"), 2600);
  }
  setPdfPage(page);
}

function normalizedExcerpt(text) {
  return text.replace(/\s+/g, " ").trim();
}

async function paragraphFingerprint(text) {
  const bytes = new TextEncoder().encode(normalizedExcerpt(text));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function resolveAnnotation(annotation, paragraphs) {
  const original = paragraphs.find((paragraph) => paragraph.id === annotation.paragraphId);
  if (original && await paragraphFingerprint(original.translation) === annotation.fingerprint) return original;
  const excerpt = normalizedExcerpt(annotation.excerpt);
  let match = null;
  for (const paragraph of paragraphs) {
    if (paragraph.displayText === undefined) {
      const node = document.createElement("div");
      renderMarkdownWithMath(node, paragraph.translation);
      paragraph.displayText = paragraphVisibleText(node);
    }
    const first = paragraph.displayText.indexOf(excerpt);
    if (first < 0) continue;
    if (match || first !== paragraph.displayText.lastIndexOf(excerpt)) return null;
    match = paragraph;
  }
  return match;
}

async function annotationRequest(paperId, suffix = "", method = "GET", body) {
  const response = await fetch(`${paperApiPath(paperId)}${suffix}`, {
    method,
    cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : `HTTP ${response.status}`);
  return data;
}

async function refreshPdfNotes(paperId) {
  const revision = ++pdfNotesRevision;
  if (!paperId) return;
  try {
    const data = await annotationRequest(paperId, "/annotations");
    if (revision === pdfNotesRevision) {
      pdfReader.setNotes(paperId, data.annotations);
      if (paperId === annotationPaperId) renderAnnotations();
    }
  } catch {
    if (revision === pdfNotesRevision && paperId === activePdfPaperId) {
      pdfReaderElement.querySelector(".pdf-note-status").textContent = "高亮载入失败";
    }
  }
}

async function loadAnnotations(paperId) {
  const revision = ++annotationRevision;
  annotationStatus.textContent = "正在载入批注…";
  try {
    const data = await annotationRequest(paperId, "/annotations");
    if (revision !== annotationRevision) return;
    annotations = data.annotations;
    annotationStatus.textContent = annotations.length ? "" : "还没有批注";
    renderAnnotations();
  } catch (error) {
    if (revision === annotationRevision) annotationStatus.textContent = `载入失败：${error.message}`;
  }
}

function updateAnnotationPanel(paperId) {
  annotationsPanel.hidden = !paperId;
  if (annotationPaperId === paperId) return;
  annotationPaperId = paperId;
  ++annotationRevision;
  ++annotationRenderRevision;
  annotations = [];
  annotationList.replaceChildren();
  if (annotationEditor.open) annotationEditor.close();
  if (paperId) loadAnnotations(paperId);
}

async function renderAnnotations() {
  const revision = ++annotationRenderRevision;
  document.querySelector("#annotation-count").textContent = annotations.length || "";
  if (!annotationsPanel.open) return;
  const paragraphs = normalizeSections(currentData).flatMap((section) => section.paragraphs);
  const items = await Promise.all(annotations.map(async (annotation) => {
    const button = (label, action) => {
      const element = document.createElement("button");
      element.type = "button";
      element.textContent = label;
      element.addEventListener("click", action);
      return element;
    };
    const pdf = annotation.pdf;
    const target = pdf ? null : await resolveAnnotation(annotation, paragraphs);
    const canJumpPdf = pdf && pdfReader.matches(annotationPaperId, annotation);
    const item = document.createElement("div");
    item.className = "annotation-item";
    const note = document.createElement("p");
    note.textContent = annotation.note;
    const excerpt = document.createElement("blockquote");
    excerpt.textContent = annotation.excerpt;
    const location = document.createElement("small");
    location.textContent = [pdf ? "PDF" : "", target || canJumpPdf ? "" : (pdf ? "原 PDF 未载入或版本不同" : "定位失效"), annotation.section, annotation.page ? `p. ${annotation.page}` : ""].filter(Boolean).join(" · ");
    const actions = document.createElement("div");
    actions.className = "annotation-actions";
    if (target) actions.append(button("跳转", () => navigateToParagraph(target.id, target.page)));
    if (canJumpPdf) actions.append(button("跳到高亮", () => pdfReader.goTo(annotation.page)));
    actions.append(button("编辑", () => showAnnotationEditor({ paperId: currentPaperId, ...annotation })),
      button("删除", async () => {
        const paperId = currentPaperId;
        if (!window.confirm("删除这条批注？")) return;
        try {
          await annotationRequest(paperId, `/annotations/${annotation.id}`, "DELETE");
          if (paperId === currentPaperId) loadAnnotations(paperId);
          if (paperId === activePdfPaperId) refreshPdfNotes(paperId);
        } catch (error) {
          if (paperId === currentPaperId) annotationStatus.textContent = `删除失败：${error.message}`;
        }
      }));
    item.append(location, excerpt);
    if (pdf?.translation) {
      const translated = document.createElement("p");
      translated.textContent = pdf.translation;
      item.append(translated);
    }
    item.append(note, actions);
    return item;
  }));
  if (revision === annotationRenderRevision) annotationList.replaceChildren(...items);
}

function paragraphVisibleText(node) {
  const copy = node.cloneNode(true);
  copy.querySelectorAll(".katex-mathml").forEach((element) => element.remove());
  copy.querySelectorAll("p, li, br, pre, blockquote").forEach((element) => element.after(" "));
  return normalizedExcerpt(copy.textContent);
}

function showAnnotationEditor(target) {
  if (annotationEditor.open) return;
  selectionActions.hidden = true;
  annotationTarget = target;
  document.querySelector("#annotation-excerpt").textContent = target.excerpt;
  annotationNote.value = target.note || "";
  annotationNote.required = !target.pdf;
  document.querySelector("#annotation-title").textContent = target.pdf ? `PDF 批注 · 第 ${target.page} 页` : "段落批注";
  document.querySelector("#pdf-annotation-fields").hidden = !target.pdf;
  annotationTranslation.value = target.pdf?.translation || "";
  annotationTranslationStatus.textContent = "";
  translateAnnotationButton.disabled = false;
  for (const swatch of annotationForm.elements.namedItem("highlight-color")) {
    swatch.checked = swatch.value === (target.pdf?.color || "yellow");
  }
  annotationError.textContent = "";
  annotationEditor.showModal();
  annotationNote.focus();
}

async function translateAnnotation() {
  const target = annotationTarget;
  if (!target?.pdf || !annotationEditor.open || translateAnnotationButton.disabled) return;
  translateAnnotationButton.disabled = true;
  annotationTranslationStatus.textContent = "正在翻译…";
  try {
    const response = await fetch(`${BACKEND_URL}/api/translate-excerpt`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: target.excerpt })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : `HTTP ${response.status}`);
    if (annotationTarget === target && annotationEditor.open) {
      annotationTranslation.value = data.translation;
      annotationTranslationStatus.textContent = "";
    }
  } catch (error) {
    if (annotationTarget === target && annotationEditor.open) annotationTranslationStatus.textContent = error.message;
  } finally {
    if (annotationTarget === target) translateAnnotationButton.disabled = false;
  }
}

function openAnnotationEditor(element, selection) {
  const paperId = currentPaperId;
  const section = element.closest(".translation-section");
  const paragraph = normalizeSections(currentData)
    .find((item) => item.id === section?.id)?.paragraphs.find((item) => item.id === element.id);
  const excerpt = normalizedExcerpt(selection).slice(0, 1000);
  if (!paperId || !paragraph || !excerpt) {
    showAnnotationEditor({ excerpt });
    annotationError.textContent = !paperId ? "请先载入对应的论文 PDF，再保存批注。" : "此段没有可批注的译文。";
    return;
  }
  showAnnotationEditor({
    paperId, paragraphId: paragraph.id, excerpt, paragraphText: paragraph.translation,
    page: Number(paragraph.page) || null,
    section: section.querySelector(".section-title").textContent.trim().slice(0, 500)
  });
}

function selectedParagraphText() {
  const selection = window.getSelection();
  const paragraphText = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest(".paragraph-translation");
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const start = paragraphText(range?.startContainer);
  const excerpt = normalizedExcerpt(selection?.toString() || "").slice(0, 1000);
  if (!excerpt || !start || !translationList.contains(start) || start !== paragraphText(range?.endContainer)) return null;
  return { paragraph: start.closest(".paragraph"), excerpt, range };
}

function updateSelectionActions() {
  const target = selectedParagraphText();
  if (!currentPaperId || !target || annotationEditor.open) {
    selectionActions.hidden = true;
    selectedTranslation = null;
    return;
  }
  const rect = target.range.getBoundingClientRect();
  if (rect.bottom < 0 || rect.top > window.innerHeight) {
    selectionActions.hidden = true;
    return;
  }
  selectedTranslation = target;
  selectionActions.hidden = false;
  selectionActions.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - selectionActions.offsetWidth - 8))}px`;
  const above = rect.top - selectionActions.offsetHeight - 8;
  selectionActions.style.top = `${above >= 8 ? above : Math.min(rect.bottom + 8, window.innerHeight - selectionActions.offsetHeight - 8)}px`;
}

function structuredKindLabel(kind) {
  return { figure: "图", table: "表", algorithm: "算法" }[kind] || "结构化内容";
}

function createStructuredAsset(asset) {
  const details = document.createElement("details");
  details.className = `structured-asset structured-${asset.kind || "content"}`;
  details.id = asset.id;

  const summary = document.createElement("summary");
  const label = document.createElement("strong");
  label.textContent = `${structuredKindLabel(asset.kind)} ${asset.number || ""}`.trim();
  const caption = document.createElement("span");
  caption.textContent = asset.captionTranslation || asset.captionSource || "查看结构化内容";
  summary.append(label, caption);
  details.append(summary);

  const body = document.createElement("div");
  body.className = "structured-body";
  if (asset.kind === "figure") {
    (asset.images || []).forEach((url, index) => {
      const image = document.createElement("img");
      image.src = url;
      image.alt = asset.captionTranslation || asset.captionSource || `Figure ${asset.number || index + 1}`;
      image.loading = "lazy";
      body.append(image);
    });
  } else if (asset.kind === "table") {
    const scroller = document.createElement("div");
    scroller.className = "structured-table-wrap";
    const table = document.createElement("table");
    (asset.rows || []).forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      row.forEach((cell) => {
        const cellElement = document.createElement(rowIndex === 0 && (asset.rows || []).length > 1 ? "th" : "td");
        cellElement.title = cell.source || "";
        renderMarkdownWithMath(cellElement, cell.translation || cell.source || "");
        tr.append(cellElement);
      });
      table.append(tr);
    });
    scroller.append(table);
    body.append(scroller);
  } else if (asset.kind === "algorithm") {
    const steps = document.createElement("ol");
    steps.className = "algorithm-steps";
    (asset.steps || []).forEach((step) => {
      const item = document.createElement("li");
      item.className = `algorithm-${step.keyword || "state"}`;
      item.style.setProperty("--algorithm-indent", String(step.indent || 0));
      item.title = step.source || "";
      renderMarkdownWithMath(item, step.translation || step.source || "");
      steps.append(item);
    });
    body.append(steps);
  }

  if (asset.captionSource && asset.captionTranslation && asset.captionSource !== asset.captionTranslation) {
    const original = document.createElement("p");
    original.className = "structured-original-caption";
    original.textContent = asset.captionSource;
    body.append(original);
  }
  details.append(body);
  return details;
}

function showReferencePopover(anchor, text) {
  referencePopover.textContent = text;
  referencePopover.hidden = false;
  const rect = anchor.getBoundingClientRect();
  referencePopover.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - 372))}px`;
  referencePopover.style.top = `${Math.min(window.innerHeight - 100, rect.bottom + 8)}px`;
}

function handleReferenceLink(event) {
  const anchor = event.target.closest("a");
  if (!anchor) return;
  const href = anchor.getAttribute("href") || "";
  if (!href.startsWith("#xref:") && !href.startsWith("#cite:")) return;
  event.preventDefault();
  const [kind, encodedKey] = href.slice(1).split(":", 2);
  const key = decodeURIComponent(encodedKey || "");
  if (kind === "xref") {
    const label = currentData?.crossReferences?.labels?.[key];
    if (label?.targetAssetId || label?.targetParagraphId || label?.targetSectionId) {
      navigateToParagraph(label.targetAssetId || label.targetParagraphId || label.targetSectionId, label.page);
      return;
    }
    showReferencePopover(anchor, label ? `${label.kind || "引用"} ${label.number || key}：原文目标无法精确定位。` : `未解析的交叉引用：${key}`);
    return;
  }
  const citation = currentData?.citations?.[key];
  const details = citation
    ? `${citation.number ? `[${citation.number}] ` : ""}${citation.authors || ""}${citation.year ? ` (${citation.year})` : ""}${citation.title ? `。${citation.title}` : ""}`
    : `未解析的参考文献：${key}`;
  showReferencePopover(anchor, details);
}

function renderChatMessage(message) {
  const wrapper = document.createElement("div");
  wrapper.className = `chat-message ${message.role === "user" ? "user" : "assistant"}`;
  if (message.role === "assistant") {
    renderMarkdownWithMath(wrapper, message.content || message.answerMarkdown || "");
  } else {
    wrapper.textContent = message.content || "";
  }
  const citations = message.citations || [];
  if (citations.length) {
    const list = document.createElement("div");
    list.className = "chat-citations";
    citations.forEach((citation) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chat-citation";
      button.textContent = `${citation.evidenceId} · ${citation.title || citation.paragraphId}`;
      button.title = citation.excerpt || "跳到证据段落";
      button.addEventListener("click", () => navigateToParagraph(citation.paragraphId, citation.page));
      list.append(button);
    });
    wrapper.append(list);
  }
  chatMessages.append(wrapper);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function setChatContext(paragraphId = "", quote = "") {
  selectedChatParagraphId = paragraphId;
  selectedChatQuote = quote;
  chatContext.hidden = !paragraphId && !quote;
  chatContext.querySelector("#chat-context-text").textContent = quote || (paragraphId ? `引用段落：${paragraphId}` : "");
}

function openChat(paragraphId, quote = "") {
  chatDrawer.hidden = false;
  chatToggle.setAttribute("aria-expanded", "true");
  if (paragraphId) setChatContext(paragraphId, quote);
  chatQuestion.focus();
}

function closeChat() {
  chatDrawer.hidden = true;
  chatToggle.setAttribute("aria-expanded", "false");
}

async function prepareChat(force = false) {
  const paperId = currentPaperId;
  if (!force && loadedChatPaperId === paperId) return;
  if (loadedChatPaperId !== paperId) {
    if (loadedChatPaperId) {
      chatDrafts.set(loadedChatPaperId, {
        question: chatQuestion.value, paragraphId: selectedChatParagraphId, quote: selectedChatQuote
      });
    }
    const draft = chatDrafts.get(paperId);
    chatQuestion.value = draft?.question || "";
    setChatContext(draft?.paragraphId, draft?.quote);
  }
  loadedChatPaperId = paperId;
  const revision = ++chatRevision;
  chatMessages.replaceChildren();
  chatSend.disabled = true;
  chatClear.disabled = true;
  if (!paperId) {
    chatStatus.textContent = "当前译文缺少论文 ID";
    return;
  }
  if (pendingChats.has(paperId)) {
    chatStatus.textContent = "问题正在处理中…";
    return;
  }
  chatStatus.textContent = "检查本地索引…";
  try {
    const statusResponse = await fetch(`${paperApiPath(paperId)}/qa-status`, { cache: "no-store" });
    const statusData = await statusResponse.json().catch(() => ({}));
    if (revision !== chatRevision) return;
    if (!statusResponse.ok) throw new Error(statusData.detail || `HTTP ${statusResponse.status}`);
    chatStatus.textContent = statusData.ready ? `索引就绪 · ${statusData.chunks} 段` : "首次提问时建立索引";
    const historyResponse = await fetch(`${paperApiPath(paperId)}/chat/${encodeURIComponent(chatSessionId(paperId))}`, { cache: "no-store" });
    const historyData = await historyResponse.json().catch(() => ({}));
    if (revision !== chatRevision) return;
    if (!historyResponse.ok) throw new Error(historyData.detail || `HTTP ${historyResponse.status}`);
    (historyData.messages || []).forEach(renderChatMessage);
  } catch (error) {
    if (revision === chatRevision) chatStatus.textContent = error.message;
  } finally {
    if (revision === chatRevision) {
      chatSend.disabled = false;
      chatClear.disabled = false;
    }
  }
}

function renderTranslation(data, query = "") {
  currentData = data;
  const title = data.title || "Untitled paper";
  const coverage = data.coverage ? ` · ${data.coverage}` : "";
  const sections = filterSections(normalizeSections(data), query);
  const assetsByParagraph = new Map();
  (data.structuredContent || []).forEach((asset) => {
    if (!asset.firstReferencedBy) return;
    const assets = assetsByParagraph.get(asset.firstReferencedBy) || [];
    assets.push(asset);
    assetsByParagraph.set(asset.firstReferencedBy, assets);
  });

  paperMeta.textContent = `${title}${coverage}`;
  translationList.innerHTML = "";
  currentPaperId = inferPaperId(data);
  selectionActions.hidden = true;
  updateAnnotationPanel(currentPaperId);
  prepareChat();

  if (!sections.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No matching paragraphs";
    translationList.append(empty);
    return;
  }

  sections.forEach((section, sectionIndex) => {
    const sectionNode = sectionTemplate.content.cloneNode(true);
    const sectionElement = sectionNode.querySelector(".translation-section");
    sectionElement.id = section.id;
    sectionNode.querySelector(".section-number").textContent = `${sectionIndex + 1}`;
    const sectionTitle = sectionNode.querySelector(".section-title");
    sectionTitle.textContent = section.title;
    renderLatexInElement(sectionTitle);
    sectionNode.querySelector(".section-pages").textContent = pageRange(section);

    const paragraphsElement = sectionNode.querySelector(".paragraphs");
    section.paragraphs.forEach((paragraph, paragraphIndex) => {
      const paragraphNode = paragraphTemplate.content.cloneNode(true);
      paragraphNode.querySelector(".paragraph-index").textContent = `${sectionIndex + 1}.${paragraphIndex + 1}`;
      paragraphNode.querySelector(".paragraph-page").textContent = paragraphPageLabel(paragraph);
      paragraphNode.querySelector(".paragraph-anchor").textContent = paragraph.anchor;
      const paragraphElement = paragraphNode.querySelector(".paragraph");
      paragraphElement.id = paragraph.id;
      paragraphElement.dataset.status = paragraph.status;
      renderMarkdownWithMath(paragraphNode.querySelector(".paragraph-translation"), paragraph.translation);
      paragraphNode.querySelector(".paragraph-note").textContent = paragraph.note;
      paragraphNode.querySelector(".ask-paragraph").addEventListener("click", () => openChat(paragraph.id));
      paragraphNode.querySelector(".annotate-paragraph").addEventListener("click", () => {
        const selection = selectedParagraphText();
        const text = selection?.paragraph === paragraphElement ? selection.excerpt :
          paragraphElement.querySelector(".paragraph-translation").innerText;
        openAnnotationEditor(paragraphElement, text);
      });
      paragraphNode.querySelector(".annotate-paragraph").addEventListener("pointerdown", (event) => {
        if (selectedParagraphText()?.paragraph === paragraphElement) event.preventDefault();
      });
      paragraphsElement.append(paragraphNode);
      (assetsByParagraph.get(paragraph.id) || []).forEach((asset) => {
        paragraphsElement.append(createStructuredAsset(asset));
      });
    });

    translationList.append(sectionNode);
  });
  renderAnnotations();
}

async function loadTranslation(url) {
  translationUrlInput.value = url;
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    renderTranslation(data, searchBox.value);
  } catch (error) {
    console.warn("Failed to load translation JSON. Using fallback sample.", error);
    renderTranslation(fallbackData, searchBox.value);
  }
}

async function checkBackend() {
  try {
    const response = await fetch(`${BACKEND_URL}/api/health`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const keyState = data.deepseek_api_key_configured ? "key ready" : "key missing";
    setGenerateStatus(`Backend ready, ${keyState}`, data.deepseek_api_key_configured ? "ok" : "warn");
  } catch {
    setGenerateStatus("Backend offline: start the local app on :8000", "warn");
  }
}

function filterLibraryPapers(papers, query) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return papers.filter((paper) => {
    const text = [paper.title, paper.name, paper.paperId, paper.sourceUrl].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

function updateLibrarySelection() {
  libraryList.querySelectorAll("[data-paper-name]").forEach((button) => {
    if (button.dataset.paperName === currentSavedPdfName) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  });
  deleteCachedPaperButton.disabled = !cachedPapers.some((paper) => paper.name === currentSavedPdfName);
}

function renderLibrary() {
  const visible = filterLibraryPapers(cachedPapers, librarySearch.value);
  libraryCount.textContent = libraryState === "ready" ? `${visible.length} / ${cachedPapers.length}` : "";
  libraryList.replaceChildren();
  if (!visible.length) {
    const status = document.createElement("p");
    status.className = "library-empty";
    status.setAttribute("role", "status");
    status.textContent = libraryState === "loading" ? "正在载入…" :
      libraryState === "error" ? "论文库读取失败，请刷新重试。" :
      cachedPapers.length ? "没有匹配的论文" : "暂无已缓存论文";
    libraryList.append(status);
  }
  for (const [label, translated] of [["已有译文", true], ["仅 PDF", false]]) {
    const papers = visible.filter((paper) => Boolean(paper.translationUrl) === translated);
    if (!papers.length) continue;
    const group = document.createElement("section");
    group.className = "library-group";
    const heading = document.createElement("h3");
    heading.textContent = `${label} · ${papers.length}`;
    group.append(heading);
    for (const paper of papers) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "library-paper";
      row.dataset.paperName = paper.name;
      row.title = paper.title || paper.name;
      const title = document.createElement("span");
      title.textContent = paper.title || paper.name;
      const meta = document.createElement("small");
      meta.textContent = [paper.paperId?.startsWith("arxiv:") ? paper.paperId.slice(6) : "", paper.structureStale ? "结构可更新" : ""].filter(Boolean).join(" · ");
      row.append(title);
      if (meta.textContent) row.append(meta);
      row.addEventListener("click", () => {
        if (window.matchMedia("(max-width: 980px)").matches) {
          setLibraryOpen(false);
          libraryToggle.focus();
        }
        openCachedPaper(paper.name);
      });
      group.append(row);
    }
    libraryList.append(group);
  }
  updateLibrarySelection();
}

function setLibraryOpen(open, remember = false) {
  paperLibrary.hidden = !open;
  libraryToggle.setAttribute("aria-expanded", String(open));
  libraryToggle.setAttribute("aria-pressed", String(open));
  if (remember) localStorage.setItem("paper-reader:library-open", open ? "1" : "0");
}

async function refreshDownloadedPapers(selectedName = null) {
  const revision = ++libraryRevision;
  try {
    const response = await fetch(`${BACKEND_URL}/api/papers`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (revision !== libraryRevision) return;
    const papers = Array.isArray(data.papers) ? data.papers : [];
    cachedPapers = papers;
    libraryState = "ready";
    generateSavedPdfSelect.innerHTML = "";

    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = "使用上传的 PDF";
    generateSavedPdfSelect.append(emptyOption);

    papers.forEach((paper) => {
      const option = document.createElement("option");
      option.value = paper.name;
      const state = paper.translationUrl ? "已有译文" : "仅 PDF";
      option.textContent = `${paper.title || paper.name} · ${state}${paper.structureStale ? " · 结构可更新" : ""}`;
      option.dataset.sourceUrl = paper.sourceUrl || "";
      option.dataset.fileUrl = paper.fileUrl || "";
      option.dataset.pdfUrl = paper.pdfUrl || "";
      option.dataset.translationUrl = paper.translationUrl || "";
      generateSavedPdfSelect.append(option);
    });

    const preferredName = selectedName === null ? currentSavedPdfName : selectedName;
    selectSavedPdf(preferredName && papers.some((paper) => paper.name === preferredName) ? preferredName : "");
    renderLibrary();
  } catch {
    if (revision !== libraryRevision) return;
    libraryState = "error";
    renderLibrary();
  }
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${value} B`;
}

async function refreshStorageUsage() {
  if (!storageUsage?.closest("details")?.open) return;
  try {
    const response = await fetch(`${BACKEND_URL}/api/storage`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const cache = data.searchCache || {};
    storageUsage.textContent =
      `本地缓存 ${formatBytes(data.totalBytes)} · 论文 ${data.paperCount} 篇 · ` +
      `检索缓存 ${cache.entries || 0} 条（命中 ${cache.hits || 0}）`;
  } catch {
    storageUsage.textContent = "缓存统计不可用";
  }
}

async function deleteCachedPaper() {
  const paper = cachedPapers.find((item) => item.name === currentSavedPdfName);
  if (!paper) {
    setGenerateStatus("先在“已缓存论文”里选择一篇论文", "warn");
    return;
  }
  const label = paper.title || paper.name;
  if (!window.confirm(`删除《${label}》的本地缓存（PDF、译文、资源、问答索引与检查点）？`)) return;
  deleteCachedPaperButton.disabled = true;
  try {
    const response = await fetch(`${BACKEND_URL}/api/papers/${encodeURIComponent(paper.paperId)}`, {
      method: "DELETE"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.detail || `HTTP ${response.status}`);
    setGenerateStatus(`已删除缓存，释放 ${formatBytes(data.freedBytes)}`, "ok");
    currentSavedPdfName = "";
    await refreshDownloadedPapers("");
    await refreshStorageUsage();
  } catch (error) {
    setGenerateStatus(`删除失败：${error.message}`, "warn");
  } finally {
    deleteCachedPaperButton.disabled = false;
  }
}

async function openCachedPaper(name) {
  const paper = cachedPapers.find((item) => item.name === name);
  if (!paper) return;
    const revision = ++cachedSelectionRevision;
    hidePaperSearchResults();
  currentPaperFile = null;
  generatePdfInput.value = "";
  pdfFileInput.value = "";
  searchBox.value = "";
    applyPaperInfo(paper);
    renderTranslation({ title: paper.title || paper.name, paperId: paper.paperId,
      paperUrl: paper.sourceUrl, sections: [] });
    if (paper.structureStale) {
      generateForceInput.checked = true;
      const panel = generatorForm.closest("details");
      if (panel) panel.open = true;
    }
    translationUrlInput.value = "";
  if (!paper.translationUrl) {
    translationList.querySelector(".empty").textContent = "这篇论文尚未生成译文";
    setGenerateStatus("已载入本地 PDF，尚未生成译文", "ok");
    return;
  }
  setGenerateStatus("正在载入缓存译文...", "busy");
  try {
    const url = new URL(paper.translationUrl, BACKEND_URL).href;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (revision !== cachedSelectionRevision) return;
    translationUrlInput.value = url;
    renderTranslation(data);
    setGenerateStatus(
      paper.structureStale
        ? "已载入缓存译文：由旧版本生成，章节结构可能已过时，重新生成即可更新"
        : "已载入缓存论文及译文",
      paper.structureStale ? "warn" : "ok",
    );
  } catch (error) {
    if (revision !== cachedSelectionRevision) return;
    setGenerateStatus(`PDF 已载入，缓存译文读取失败：${error.message}`, "warn");
  }
}

async function downloadAndDisplayPaper(url) {
  const existingName = savedPdfNameFromUrl(url);
  if (isBackendPaperUrl(url) && existingName) {
    await refreshDownloadedPapers(existingName);
    const response = await fetch(`${BACKEND_URL}/api/inspect-paper/${encodeURIComponent(existingName)}`, {
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.ok) {
      applyPaperInfo(data);
    } else {
      const localPdfUrl = url.startsWith("http") ? url : `${BACKEND_URL}${url}`;
      setPaperUrl(localPdfUrl, localPdfUrl);
      selectSavedPdf(existingName);
      generateOutputInput.value = outputNameFromPdf(existingName);
    }
    setGenerateStatus(`Loaded local ${existingName}`, "ok");
    return;
  }

  const formData = new FormData();
  formData.set("url", url);
  setGenerateStatus("Checking local PDF cache...", "busy");
  const cacheResponse = await fetch(`${BACKEND_URL}/api/check-paper-cache`, {
    method: "POST",
    body: formData
  });
  const cacheData = await cacheResponse.json().catch(() => ({}));
  if (!cacheResponse.ok || !cacheData.ok) {
    throw new Error(cacheData.detail || `HTTP ${cacheResponse.status}`);
  }
  if (cacheData.cached) {
    await refreshDownloadedPapers(cacheData.name);
    applyPaperInfo(cacheData);
    setGenerateStatus(`Loaded cached ${cacheData.name}`, "ok");
    return;
  }

  setGenerateStatus(`Downloading ${cacheData.name}...`, "busy");
  const downloadResponse = await fetch(`${BACKEND_URL}/api/download-paper`, {
    method: "POST",
    body: formData
  });
  const data = await downloadResponse.json().catch(() => ({}));
  if (!downloadResponse.ok || !data.ok) {
    throw new Error(data.detail || `HTTP ${downloadResponse.status}`);
  }

  await refreshDownloadedPapers(data.name);
  applyPaperInfo(data);
  setGenerateStatus(data.cached ? `Loaded cached ${data.name}` : `Downloaded ${data.name}`, "ok");
}

function hidePaperSearchResults() {
  paperSearchResults.hidden = true;
  paperSearchResults.replaceChildren();
}

async function selectPaperCandidate(candidate) {
  hidePaperSearchResults();
  if (candidate.cachedName) {
    await downloadAndDisplayPaper(`${BACKEND_URL}/api/papers/${encodeURIComponent(candidate.cachedName)}`);
    return;
  }
  if (!candidate.pdfUrl) {
    setGenerateStatus("No open PDF found. Enter a PDF link or upload the file.", "warn");
    return;
  }
  pdfUrlInput.value = candidate.pdfUrl;
  generateTitleInput.value = candidate.title || generateTitleInput.value;
  await downloadAndDisplayPaper(candidate.pdfUrl);
}

function renderPaperSearchResults(data) {
  paperSearchResults.replaceChildren();
  const results = Array.isArray(data.results) ? data.results : [];
  if (!results.length) {
    const empty = document.createElement("p");
    empty.className = "paper-search-empty";
    const unavailable = Object.keys(data.providerErrors || {}).length;
    empty.textContent = unavailable
      ? `未找到匹配论文（${unavailable} 个检索源查询失败）。可重试、输入 arXiv ID 或 PDF 链接。`
      : "未找到匹配论文。可试试完整标题、arXiv ID 或 PDF 链接。";
    paperSearchResults.append(empty);
    paperSearchResults.hidden = false;
    return;
  }

  results.forEach((candidate) => {
    const item = document.createElement("article");
    item.className = "paper-search-result";

    const content = document.createElement("div");
    content.className = "paper-search-result-content";
    const title = document.createElement("strong");
    title.textContent = candidate.title || "Untitled paper";
    const meta = document.createElement("span");
    const authors = Array.isArray(candidate.authors) ? candidate.authors.slice(0, 3).join(", ") : "";
    meta.textContent = [authors, candidate.year, candidate.venue, candidate.source].filter(Boolean).join(" · ");
    content.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "paper-search-result-actions";
    if (candidate.landingUrl) {
      const sourceLink = document.createElement("a");
      sourceLink.href = candidate.landingUrl;
      sourceLink.target = "_blank";
      sourceLink.rel = "noreferrer";
      sourceLink.textContent = "来源";
      actions.append(sourceLink);
    }
    const useButton = document.createElement("button");
    useButton.type = "button";
    useButton.textContent = candidate.cachedName ? "打开" : "载入";
    useButton.disabled = !candidate.cachedName && !candidate.pdfUrl;
    useButton.title = useButton.disabled ? "没有可直接读取的开放 PDF" : "载入论文 PDF";
    useButton.addEventListener("click", () => {
      selectPaperCandidate(candidate).catch((error) => {
        setGenerateStatus(`Load failed: ${error.message}`, "warn");
      });
    });
    actions.append(useButton);
    item.append(content, actions);
    paperSearchResults.append(item);
  });
  paperSearchResults.hidden = false;
}

async function searchAndDisplayPaper(query) {
  setGenerateStatus("Searching papers with DeepSeek...", "busy");
  const response = await fetch(`${BACKEND_URL}/api/search-papers`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit: 6 })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.detail || `HTTP ${response.status}`);
  renderPaperSearchResults(data);
  if (data.autoSelect && data.results?.length) {
    setGenerateStatus("Exact paper found. Loading PDF...", "busy");
    await selectPaperCandidate(data.results[0]);
    return;
  }
  if (data.manualRequired) {
    setGenerateStatus("No paper found. Enter a PDF link or upload the file.", "warn");
    return;
  }
  const failedSources = Object.keys(data.providerErrors || {}).length;
  setGenerateStatus(
    failedSources ? `Found ${data.results.length} candidates; ${failedSources} source unavailable` : `Found ${data.results.length} candidates`,
    failedSources ? "warn" : "ok"
  );
}

async function uploadAndDisplayPaper(file, sourceUrl = "") {
  const formData = new FormData();
  formData.set("pdf", file);
  formData.set("source_url", sourceUrl || `file:${file.name}`);
  formData.set("output_name", file.name);
  setGenerateStatus("Saving local PDF...", "busy");
  const response = await fetch(`${BACKEND_URL}/api/upload-paper`, {
    method: "POST",
    body: formData
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    throw new Error(data.detail || `HTTP ${response.status}`);
  }

  currentPaperFile = null;
  await refreshDownloadedPapers(data.name);
  applyPaperInfo(data);
  setGenerateStatus(`Saved local ${data.name}`, "ok");
}

function readJsonFile(file) {
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const data = JSON.parse(String(reader.result));
      renderTranslation(data, searchBox.value);
    } catch (error) {
      console.error("Invalid translation JSON", error);
      renderTranslation(fallbackData, searchBox.value);
    }
  });
  reader.readAsText(file);
}

document.querySelector("#paper-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = pdfUrlInput.value.trim() || DEFAULT_PDF;
  hidePaperSearchResults();
  if (/^https?:\/\//i.test(input)) {
    downloadAndDisplayPaper(input).catch((error) => {
      setGenerateStatus(`Download failed: ${error.message}`, "warn");
      setPaperUrl(input);
    });
    return;
  }
  searchAndDisplayPaper(input).catch((error) => {
    renderPaperSearchResults({ results: [] });
    setGenerateStatus(`Search failed: ${error.message}. Enter a PDF link manually.`, "warn");
  });
});

pdfUrlInput.addEventListener("input", hidePaperSearchResults);

document.querySelector("#translation-form").addEventListener("submit", (event) => {
  event.preventDefault();
  loadTranslation(translationUrlInput.value.trim() || DEFAULT_TRANSLATION);
});

generatorForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const [selectedGeneratePdfFile] = generatePdfInput.files;
  const pdfFile = selectedGeneratePdfFile || currentPaperFile;
  const savedPdf = generateSavedPdfSelect.value;
  if (!savedPdf && !pdfFile) {
    setGenerateStatus("Choose a downloaded PDF or upload a PDF", "warn");
    return;
  }

  const title = generateTitleInput.value.trim();
  const outputName = generateOutputInput.value.trim();
  const selectedSavedOption = generateSavedPdfSelect.selectedOptions[0];
  let paperUrl = selectedSavedOption?.dataset.sourceUrl || currentPaperSourceUrl || DEFAULT_PDF;
  if (!savedPdf && pdfFile && (!paperUrl || paperUrl === DEFAULT_PDF)) {
    paperUrl = `local:${pdfFile.name}`;
  }
  if (!title || !outputName) {
    setGenerateStatus("Title and output are required", "warn");
    return;
  }

  const formData = new FormData();
  formData.set("title", title);
  formData.set("paper_url", paperUrl);
  formData.set("output_name", outputName);
  if (savedPdf) {
    formData.set("saved_pdf", savedPdf);
  } else {
    formData.set("pdf", pdfFile);
  }
  formData.set("dry_run", generateDryRunInput.checked ? "true" : "false");
  formData.set("force", generateForceInput.checked ? "true" : "false");
  if (generatePagesInput.value.trim()) {
    formData.set("pages", generatePagesInput.value.trim());
  }
  if (generateParallelismInput.value.trim()) {
    formData.set("parallelism", generateParallelismInput.value.trim());
  }
  formData.set("source_mode", generateSourceModeInput.value || "auto");

  generateButton.disabled = true;
  setGenerateStatus("Generating translation JSON...", "busy");
  try {
    const response = await fetch(`${BACKEND_URL}/api/generate`, {
      method: "POST",
      body: formData
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      throw new Error(data.detail || `HTTP ${response.status}`);
    }

    const outputFile = data.output ? data.output.split("/").pop() : outputName;
    const translationUrl = data.translation_url || `./translations/${outputFile.endsWith(".json") ? outputFile : `${outputFile}.json`}`;
    const counts = data.status_counts || {};
    const unresolved = (counts.needs_ocr || 0) + (counts.needs_formula_recovery || 0);
    const resultSummary = unresolved
      ? `Generated ${counts.translated || 0} translated, ${counts.needs_ocr || 0} need OCR, ${counts.needs_formula_recovery || 0} need formula recovery`
      : `Generated ${data.paragraphs} paragraphs`;
    setGenerateStatus(data.cached ? "Loaded cached translation JSON" : resultSummary, unresolved ? "warn" : "ok");
    const generatedPdfUrl = data.file_url ? `${BACKEND_URL}${data.file_url}` : data.pdf_url;
    if (generatedPdfUrl) {
      await refreshDownloadedPapers(data.pdf_name || (pdfFile ? pdfFile.name : savedPdf));
      setPaperUrl(generatedPdfUrl, paperUrl);
    }
    await refreshStorageUsage();
    loadTranslation(translationUrl);
  } catch (error) {
    setGenerateStatus(`Generate failed: ${error.message}`, "warn");
  } finally {
    generateButton.disabled = false;
  }
});

pdfFileInput.addEventListener("change", async () => {
  const [file] = pdfFileInput.files;
  if (!file) return;
  currentPaperFile = file;
  currentSavedPdfName = "";
  generateSavedPdfSelect.value = "";
  generateOutputInput.value = outputNameFromPdf(file.name);
  setPaperUrl(URL.createObjectURL(file), `local:${file.name}`);
  try {
    const sourceUrl = /^https?:\/\//i.test(pdfUrlInput.value.trim()) ? pdfUrlInput.value.trim() : "";
    await uploadAndDisplayPaper(file, sourceUrl);
  } catch (error) {
    setGenerateStatus(`Local save failed: ${error.message}`, "warn");
  }
});

generatePdfInput.addEventListener("change", async () => {
  const [file] = generatePdfInput.files;
  if (!file) return;
  currentPaperFile = file;
  currentSavedPdfName = "";
  generateSavedPdfSelect.value = "";
  generateOutputInput.value = outputNameFromPdf(file.name);
  setPaperUrl(URL.createObjectURL(file), `local:${file.name}`);
  try {
    const sourceUrl = /^https?:\/\//i.test(pdfUrlInput.value.trim()) ? pdfUrlInput.value.trim() : "";
    await uploadAndDisplayPaper(file, sourceUrl);
  } catch (error) {
    setGenerateStatus(`Local save failed: ${error.message}`, "warn");
  }
});

translationFileInput.addEventListener("change", () => {
  const [file] = translationFileInput.files;
  if (!file) return;
  readJsonFile(file);
});

generateSavedPdfSelect.addEventListener("change", () => {
  if (generateSavedPdfSelect.value) openCachedPaper(generateSavedPdfSelect.value);
  else selectSavedPdf("");
});
const libraryPreference = localStorage.getItem("paper-reader:library-open");
setLibraryOpen(libraryPreference === null ? !window.matchMedia("(max-width: 1100px)").matches : libraryPreference === "1");
renderLibrary();
libraryToggle.addEventListener("click", () => {
  setLibraryOpen(paperLibrary.hidden, true);
  if (!paperLibrary.hidden) librarySearch.focus();
});
document.querySelector("#library-collapse").addEventListener("click", () => {
  setLibraryOpen(false, true);
  libraryToggle.focus();
});
librarySearch.addEventListener("input", renderLibrary);
document.querySelector("#library-refresh").addEventListener("click", () => refreshDownloadedPapers());
deleteCachedPaperButton.addEventListener("click", () => {
  deleteCachedPaper();
});
clearSearchCacheButton.addEventListener("click", async () => {
  clearSearchCacheButton.disabled = true;
  try {
    const response = await fetch(`${BACKEND_URL}/api/search-cache/clear`, { method: "POST" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.detail || `HTTP ${response.status}`);
    setGenerateStatus(`已清空 ${data.removed || 0} 条检索缓存`, "ok");
    await refreshStorageUsage();
  } catch (error) {
    setGenerateStatus(`清空检索缓存失败：${error.message}`, "warn");
  } finally {
    clearSearchCacheButton.disabled = false;
  }
});

searchBox.addEventListener("input", () => {
  renderTranslation(currentData, searchBox.value);
});

anchorToggle.addEventListener("change", () => {
  document.body.classList.toggle("hide-anchors", !anchorToggle.checked);
});

translationFocusToggle.addEventListener("click", () => {
  const focused = document.body.classList.toggle("translation-focus");
  translationFocusToggle.textContent = focused ? "返回" : "专注";
  translationFocusToggle.title = focused ? "返回双栏阅读" : "只显示译文";
  translationFocusToggle.setAttribute("aria-pressed", String(focused));
});

compactToggle.addEventListener("click", () => {
  const compact = !document.body.classList.contains("compact");
  setViewPreference("compact", compact);
  compactToggle.setAttribute("aria-pressed", String(compact));
});

themeToggle.addEventListener("click", () => {
  const dark = !document.body.classList.contains("dark");
  setViewPreference("dark", dark);
  themeToggle.textContent = dark ? "浅色" : "深色";
  themeToggle.setAttribute("aria-pressed", String(dark));
});

translationList.addEventListener("click", handleReferenceLink);
document.addEventListener("selectionchange", updateSelectionActions);
translationList.addEventListener("scroll", updateSelectionActions, { passive: true });
window.addEventListener("resize", updateSelectionActions);
selectionActions.addEventListener("pointerdown", (event) => event.preventDefault());
selectionActions.addEventListener("click", (event) => {
  const target = selectedTranslation;
  if (!target?.paragraph.isConnected) return;
  selectionActions.hidden = true;
  window.getSelection()?.removeAllRanges();
  if (event.target.id === "quote-selection") openChat(target.paragraph.id, target.excerpt);
  if (event.target.id === "annotate-selection") openAnnotationEditor(target.paragraph, target.excerpt);
});
annotationsPanel.addEventListener("toggle", renderAnnotations);
translateAnnotationButton.addEventListener("click", translateAnnotation);
document.querySelector("#pdf-enable-annotations").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const status = document.querySelector("#pdf-external-status");
  button.disabled = true;
  status.textContent = "正在载入…";
  try {
    await downloadAndDisplayPaper(currentPaperFrameUrl);
    status.textContent = "";
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
document.querySelector("#annotation-cancel").addEventListener("click", () => annotationEditor.close());
annotationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { paperId, id, paragraphText, pdf, ...anchor } = annotationTarget;
  if (!paperId || !anchor.excerpt) return;
  const note = annotationNote.value.trim();
  if (!note && !pdf) {
    annotationError.textContent = "请输入批注内容";
    return;
  }
  const save = annotationForm.querySelector('[type="submit"]');
  if (save.disabled) return;
  const target = annotationTarget;
  save.disabled = true;
  try {
    let body;
    if (pdf) {
      body = { note, color: annotationForm.elements.namedItem("highlight-color").value,
        translation: annotationTranslation.value.trim() };
      if (!id) Object.assign(body, { page: anchor.page, excerpt: anchor.excerpt,
        anchor: { document: pdf.document, rects: pdf.rects } });
    } else {
      body = id ? { note } : { ...anchor, note, fingerprint: await paragraphFingerprint(paragraphText) };
    }
    if (annotationTarget !== target || !annotationEditor.open ||
        paperId !== (pdf ? activePdfPaperId : currentPaperId)) return;
    const resource = pdf ? "/pdf-notes" : "/annotations";
    await annotationRequest(paperId, id ? `${resource}/${id}` : resource, id ? "PATCH" : "POST", body);
    if (annotationTarget === target) annotationEditor.close();
    if (paperId === currentPaperId) {
      annotationsPanel.open = true;
      loadAnnotations(paperId);
    }
    if (paperId === activePdfPaperId) refreshPdfNotes(paperId);
  } catch (error) {
    if (annotationTarget === target) annotationError.textContent = `保存失败：${error.message}`;
  } finally {
    save.disabled = false;
  }
});
chatMessages.addEventListener("click", handleReferenceLink);
document.querySelector("#chat-remove-context").addEventListener("click", () => {
  setChatContext();
  chatQuestion.focus();
});
chatToggle.addEventListener("click", () => {
  if (chatDrawer.hidden) openChat();
  else closeChat();
});
chatClose.addEventListener("click", closeChat);
chatClear.addEventListener("click", async () => {
  const paperId = currentPaperId;
  if (!paperId || chatClear.disabled) return;
  const revision = chatRevision;
  chatClear.disabled = true;
  chatSend.disabled = true;
  try {
    const response = await fetch(`${paperApiPath(paperId)}/chat/${encodeURIComponent(chatSessionId(paperId))}`, { method: "DELETE" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (revision !== chatRevision) return;
    chatMessages.innerHTML = "";
    chatStatus.textContent = "对话已清空";
  } catch (error) {
    if (revision === chatRevision) chatStatus.textContent = `清空失败：${error.message}`;
  } finally {
    if (revision === chatRevision) {
      chatSend.disabled = false;
      chatClear.disabled = false;
    }
  }
});
chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = chatQuestion.value.trim();
  const paperId = currentPaperId;
  if (!question || !paperId || chatSend.disabled || pendingChats.has(paperId)) return;
  const revision = chatRevision;
  const draft = { question: chatQuestion.value, paragraphId: selectedChatParagraphId, quote: selectedChatQuote };
  pendingChats.add(paperId);
  chatSend.disabled = true;
  chatClear.disabled = true;
  chatStatus.textContent = "检索并核对证据…";
  try {
    const response = await fetch(`${paperApiPath(paperId)}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: chatSessionId(paperId),
        question,
        selectedParagraphId: draft.paragraphId || null,
        selectedQuote: draft.quote || null,
        historyLimit: 8
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.detail || `HTTP ${response.status}`);
    if (paperId === currentPaperId) {
      if (chatQuestion.value === draft.question) chatQuestion.value = "";
      if (selectedChatParagraphId === draft.paragraphId && selectedChatQuote === draft.quote) setChatContext();
      if (revision === chatRevision) {
        renderChatMessage({ role: "user", content: question });
        renderChatMessage({ role: "assistant", content: data.answerMarkdown, citations: data.citations || [] });
      }
      chatStatus.textContent = data.insufficientEvidence ? "论文证据不足" : `已核对 ${data.citations?.length || 0} 条证据`;
    } else {
      const saved = chatDrafts.get(paperId);
      if (saved?.question === draft.question) saved.question = "";
      if (saved && saved.paragraphId === draft.paragraphId && saved.quote === draft.quote) {
        saved.paragraphId = "";
        saved.quote = "";
      }
    }
  } catch (error) {
    if (paperId === currentPaperId) chatStatus.textContent = `问答失败：${error.message}`;
  } finally {
    pendingChats.delete(paperId);
    if (paperId === currentPaperId) {
      if (revision !== chatRevision) {
        const result = chatStatus.textContent;
        await prepareChat(true);
        if (paperId === currentPaperId) chatStatus.textContent = result;
      } else {
        chatSend.disabled = false;
        chatClear.disabled = false;
      }
    }
  }
});

document.addEventListener("click", (event) => {
  if (!referencePopover.hidden && !referencePopover.contains(event.target) && !event.target.closest("a")) {
    referencePopover.hidden = true;
  }
});

const initialCompact = localStorage.getItem("paper-reader:compact") === "1";
const initialDark = localStorage.getItem("paper-reader:dark") === "1";
document.body.classList.toggle("compact", initialCompact);
document.body.classList.toggle("dark", initialDark);
compactToggle.setAttribute("aria-pressed", String(initialCompact));
themeToggle.setAttribute("aria-pressed", String(initialDark));
themeToggle.textContent = initialDark ? "浅色" : "深色";

storageUsage.closest("details").addEventListener("toggle", refreshStorageUsage);
refreshDownloadedPapers();
setPaperUrl(getParam("pdf", DEFAULT_PDF));
loadTranslation(getParam("translation", DEFAULT_TRANSLATION));
checkBackend();
