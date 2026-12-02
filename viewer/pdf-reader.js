const assets = new URL("./vendor/pdfjs/", import.meta.url);

export function selectionRectangles(range, bounds) {
  const unit = (value) => Math.max(0, Math.min(1, value));
  return Array.from(range.getClientRects(), (rect) => {
    const x = unit((rect.left - bounds.left) / bounds.width);
    const y = unit((rect.top - bounds.top) / bounds.height);
    return [x, y, unit((rect.right - bounds.left) / bounds.width) - x,
      unit((rect.bottom - bounds.top) / bounds.height) - y];
  }).filter(([, , width, height]) => width > 0.0002 && height > 0.0002);
}

export function createPdfReader(root, { annotate, edit, changed }) {
  const scroll = root.querySelector(".pdf-scroll");
  const sheet = root.querySelector(".pdf-sheet");
  const tool = root.querySelector(".pdf-selection");
  const pageInput = root.querySelector(".pdf-page-number");
  const count = root.querySelector(".pdf-page-count");
  const zoom = root.querySelector(".pdf-zoom");
  const status = root.querySelector(".pdf-status");
  const previous = root.querySelector(".pdf-prev");
  const next = root.querySelector(".pdf-next");
  let task, doc, renderTask, textLayer, selected, pdfEngine;
  let paperId = "", pageNumber = 1, zoomFactor = 1, notes = [];
  let documentRevision = 0, renderRevision = 0;
  let wantedPage = 1, renderedPage = 0;

  function clearSelection() {
    tool.hidden = true;
    selected = null;
  }

  function paintHighlights() {
    const layer = sheet.querySelector(".pdf-highlights");
    if (!layer || !doc) return;
    layer.replaceChildren();
    for (const note of notes) {
      if (note.page !== pageNumber || note.pdf?.document !== doc.fingerprints[0]) continue;
      for (const [x, y, width, height] of note.pdf.rects) {
        const mark = document.createElement("span");
        mark.className = "pdf-highlight";
        mark.dataset.color = note.pdf.color;
        mark.dataset.noteId = note.id;
        Object.assign(mark.style, {left: `${x * 100}%`, top: `${y * 100}%`,
          width: `${width * 100}%`, height: `${height * 100}%`});
        layer.append(mark);
      }
    }
  }

  async function goTo(page, scrollTop = true) {
    wantedPage = Math.max(1, Number(page) || 1);
    if (!doc) return;
    const activeDoc = doc;
    const revision = ++renderRevision;
    pageNumber = Math.min(wantedPage, doc.numPages);
    const requestedPage = pageNumber;
    renderedPage = 0;
    pageInput.value = pageNumber;
    previous.disabled = pageNumber <= 1;
    next.disabled = pageNumber >= doc.numPages;
    clearSelection();
    renderTask?.cancel();
    textLayer?.cancel();
    status.textContent = "正在渲染 PDF…";
    try {
      const pdfPage = await activeDoc.getPage(requestedPage);
      if (revision !== renderRevision) return;
      const original = pdfPage.getViewport({ scale: 1 });
      const fit = Math.max(100, scroll.clientWidth - 24) / original.width;
      const viewport = pdfPage.getViewport({ scale: fit * zoomFactor });
      const dpi = Math.min(devicePixelRatio || 1, 2, 4096 / Math.max(viewport.width, viewport.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width * dpi);
      canvas.height = Math.ceil(viewport.height * dpi);
      const text = document.createElement("div");
      text.className = "textLayer";
      const highlights = document.createElement("div");
      highlights.className = "pdf-highlights";
      highlights.setAttribute("aria-hidden", "true");
      sheet.style.width = `${viewport.width}px`;
      sheet.style.height = `${viewport.height}px`;
      sheet.style.setProperty("--total-scale-factor", viewport.scale);
      sheet.replaceChildren(canvas, highlights, text);
      if (scrollTop) scroll.scrollTop = 0;
      paintHighlights();
      renderTask = pdfPage.render({ canvas, viewport, transform: [dpi, 0, 0, dpi, 0, 0] });
      textLayer = new pdfEngine.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: text, viewport });
      await Promise.all([renderTask.promise, textLayer.render()]);
      if (revision === renderRevision) {
        renderedPage = requestedPage;
        status.textContent = text.querySelector("span") ? "" : "此页没有可选文字";
      }
    } catch (error) {
      if (revision === renderRevision) status.textContent = "PDF 页面无法渲染";
    }
  }

  async function open(url, id) {
    const revision = ++documentRevision;
    ++renderRevision;
    renderTask?.cancel();
    textLayer?.cancel();
    task?.destroy().catch(() => {});
    doc = null;
    task = null;
    paperId = id || "";
    wantedPage = Number(new URLSearchParams(url.split("#")[1]).get("page")) || 1;
    notes = [];
    renderedPage = 0;
    root.querySelector(".pdf-note-status").textContent = "";
    sheet.replaceChildren();
    clearSelection();
    if (root.hidden) return;
    count.textContent = "—";
    pageInput.disabled = previous.disabled = next.disabled = true;
    status.textContent = "正在载入 PDF…";
    try {
      pdfEngine ??= await import("./vendor/pdfjs/build/pdf.min.mjs");
      if (revision !== documentRevision) return;
      pdfEngine.GlobalWorkerOptions.workerSrc = new URL("build/pdf.worker.min.mjs", assets).href;
      task = pdfEngine.getDocument({
        url: url.split("#")[0], isEvalSupported: false, enableXfa: false,
        cMapUrl: new URL("cmaps/", assets).href, cMapPacked: true,
        standardFontDataUrl: new URL("standard_fonts/", assets).href,
        wasmUrl: new URL("wasm/", assets).href,
      });
      const result = await task.promise;
      if (revision !== documentRevision) return;
      doc = result;
      count.textContent = `/ ${doc.numPages}`;
      pageInput.max = doc.numPages;
      pageInput.disabled = false;
      goTo(wantedPage);
      changed(paperId);
    } catch {
      if (revision === documentRevision) status.textContent = "无法打开 PDF，可用原始预览查看";
    }
  }

  function annotationOpen() {
    return Boolean(paperId && !root.hidden);
  }

  document.addEventListener("selectionchange", () => {
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const text = sheet.querySelector(".textLayer");
    const excerpt = selection?.toString().replace(/\s+/g, " ").trim();
    if (!doc || !renderedPage || !annotationOpen() || !excerpt || !range || !text?.contains(range.startContainer) ||
        !text.contains(range.endContainer)) {
      clearSelection();
      return;
    }
    const rects = selectionRectangles(range, sheet.getBoundingClientRect());
    if (!rects.length) {
      clearSelection();
      return;
    }
    const box = range.getBoundingClientRect();
    selected = {paperId, page: renderedPage, excerpt: Array.from(excerpt).slice(0, 1000).join(""),
      pdf: {document: doc.fingerprints[0], rects: rects.slice(0, 100), color: "yellow", translation: ""}};
    tool.hidden = false;
    tool.style.left = `${Math.max(6, Math.min(box.left, innerWidth - tool.offsetWidth - 6))}px`;
    tool.style.top = `${box.top > tool.offsetHeight + 8 ? box.top - tool.offsetHeight - 6 :
      Math.min(box.bottom + 6, innerHeight - tool.offsetHeight - 6)}px`;
  });
  tool.addEventListener("pointerdown", (event) => event.preventDefault());
  tool.addEventListener("click", (event) => {
    if (!selected || !event.target.closest("button")) return;
    const target = selected;
    clearSelection();
    window.getSelection()?.removeAllRanges();
    annotate(target, event.target.closest("button").hasAttribute("data-translate"));
  });
  sheet.addEventListener("click", (event) => {
    if (!renderedPage || window.getSelection()?.toString()) return;
    const hits = [...sheet.querySelectorAll(".pdf-highlight")].reverse();
    const mark = hits.find((element) => {
      const box = element.getBoundingClientRect();
      return box.left <= event.clientX && box.right >= event.clientX &&
        box.top <= event.clientY && box.bottom >= event.clientY;
    });
    const note = mark && notes.find((entry) => String(entry.id) === mark.dataset.noteId);
    if (note) edit({ paperId, ...note });
  });
  scroll.addEventListener("scroll", clearSelection, { passive: true });
  previous.addEventListener("click", () => goTo(pageNumber - 1));
  next.addEventListener("click", () => goTo(pageNumber + 1));
  pageInput.addEventListener("change", () => goTo(Math.trunc(Number(pageInput.value))));
  zoom.addEventListener("change", () => {
    zoomFactor = Number(zoom.value);
    goTo(pageNumber, false);
  });
  let width = 0;
  new ResizeObserver(() => {
    const current = scroll.clientWidth;
    if (current && current !== width) {
      width = current;
      if (doc) goTo(pageNumber, false);
    }
  }).observe(scroll);

  return {
    open, goTo,
    setNotes(id, items) {
      if (id !== paperId) return;
      root.querySelector(".pdf-note-status").textContent = "";
      notes = items.filter((item) => item.pdf);
      paintHighlights();
    },
    matches(id, note) {
      return id === paperId && note.pdf.document === doc?.fingerprints[0];
    },
  };
}
