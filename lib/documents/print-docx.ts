"use client";

import { dropEmptySections, joinSections, placeAnchors, placeBoxes, prepareDocxForPreview, separateFloats } from "./docx-layout";

// The agency's models are written in Arial and Times New Roman. A device without them (Android phones) gets
// fonts with exactly the same widths, so the lines and the pages are cut at the same place everywhere:
// the signed last page added from a phone must follow the pages printed at the office.
const MODEL_FONTS = [["Arial", "ArialMT", "arimo"], ["Times New Roman", "TimesNewRomanPSMT", "tinos"]].flatMap(([family, postscript, file]) =>
  [[400, "normal", ""], [700, "normal", "Bold"], [400, "italic", "Italic"], [700, "italic", "Bold Italic"]].map(([weight, style, suffix]) =>
    `@font-face{font-family:"${family}";font-weight:${weight};font-style:${style};src:local("${`${family} ${suffix}`.trim()}"),local("${suffix ? postscript.replace("MT", `-${String(suffix).replace(" ", "")}MT`) : postscript}"),url("/fonts/documents/${file}-latin-${weight}-${style}.woff2") format("woff2")}`)).join("");

// Lays a .docx out with docx-preview inside an off-screen frame, page by page, as Word would.
// The same layout is used to print the document and to export it as a PDF, so both match.
async function renderDocx(file: Blob) {
  const { renderAsync } = await import("docx-preview");
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Off screen but with a real size: a 0×0 or hidden frame cannot be captured into a PDF.
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write("<!doctype html><html><head><meta charset=\"utf-8\"></head><body></body></html>");
  doc.close();
  const prepared = prepareDocxForPreview(await file.arrayBuffer());
  await renderAsync(prepared.file, doc.body, doc.head, {
    className: "docx",
    inWrapper: true,
    ignoreWidth: false,
    ignoreHeight: false,
    breakPages: true,
    renderHeaders: true,
    renderFooters: true,
    experimental: true,
  });
  // docx-preview empties <head> while rendering: add the page styles afterwards.
  const style = doc.createElement("style");
  // The capture draws text a few pixels low: the room under a cell's text keeps its last line off the border.
  // Phones enlarge the text of a page wider than their screen (Safari on iPhone): the lines then no longer
  // fit the A4 page, which overflows onto a third one. The size of the model is kept everywhere.
  // docx-preview lets the browser hyphenate, which Word does not do here, and the capture loses the hyphen:
  // words came out cut in two ("responsab / ilité").
  style.textContent = MODEL_FONTS + "html,body,body *{-webkit-text-size-adjust:100%!important;text-size-adjust:100%!important;-webkit-hyphens:manual!important;hyphens:manual!important}td{padding-bottom:7px!important}@page{margin:0}body{margin:0;background:#fff}.docx-wrapper{background:#fff!important;padding:0!important}.docx-wrapper>section.docx{box-shadow:none!important;margin:0!important}";
  doc.head.appendChild(style);
  // Let images and fonts load before printing or capturing.
  await Promise.all(Array.from(doc.images).map((image) => image.complete ? null : new Promise((resolve) => { image.onload = image.onerror = resolve; })));
  await doc.fonts?.ready;
  await new Promise((resolve) => setTimeout(resolve, 100));
  joinSections(doc, prepared.continuous);
  placeAnchors(doc, prepared.anchors);
  placeBoxes(doc, prepared.boxes);
  separateFloats(doc);
  dropEmptySections(doc);
  await new Promise((resolve) => setTimeout(resolve, 200));
  return frame;
}

// Prints a .docx: the same A4 pages as the PDF, one per sheet. Printing the laid-out HTML let the
// browser cut its pages anywhere (through a frame or a heading), and its "Save as PDF" kept those cuts.
export async function printDocx(file: Blob) {
  await printPages(await docxPages(file));
}

/** Prints A4 pages given as images, one per sheet. */
export async function printPages(pages: string[]) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write("<!doctype html><html><head><meta charset=\"utf-8\"><style>@page{size:A4 portrait;margin:0}html,body{margin:0;padding:0;background:#fff}img{display:block;width:210mm;height:297mm;break-after:page;page-break-after:always}img:last-child{break-after:auto;page-break-after:auto}</style></head><body></body></html>");
  doc.close();
  for (const page of pages) {
    const image = doc.createElement("img");
    image.src = page;
    doc.body.appendChild(image);
  }
  await Promise.all(Array.from(doc.images).map((image) => image.complete ? null : new Promise((resolve) => { image.onload = image.onerror = resolve; })));
  try {
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
  } finally {
    setTimeout(() => frame.remove(), 60_000);
  }
}

// Converts a .docx into an A4 PDF in the browser (works on Vercel: no Word or LibreOffice on the server).
// docx-preview does not paginate, so a long page is cut into A4 pages between two lines of text,
// never through a box. Each page is captured at twice its size so the text stays sharp when printed.
export async function docxToPdf(file: Blob): Promise<Blob> {
  return pagesToPdf(await docxPages(file));
}

/** Puts A4 pages given as JPEG images into one PDF. */
export async function pagesToPdf(pages: string[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  pages.forEach((page, index) => {
    if (index) pdf.addPage("a4", "portrait");
    pdf.addImage(page, "JPEG", 0, 0, 210, 297, undefined, "FAST");
  });
  return pdf.output("blob");
}

// The document's A4 pages, as images (JPEG data URLs), for the PDF and for printing.
export async function docxPages(file: Blob): Promise<string[]> {
  const { default: html2canvas } = await import("html2canvas");
  const frame = await renderDocx(file);
  try {
    const doc = frame.contentDocument!;
    const sections = Array.from(doc.querySelectorAll<HTMLElement>("section.docx"));
    const pages: string[] = [];
    for (const section of sections) {
      const scale = 2;
      const canvas = await html2canvas(section, { scale, backgroundColor: "#ffffff", useCORS: true, logging: false });
      const rect = section.getBoundingClientRect();
      const style = getComputedStyle(section);
      const pageHeight = rect.width * 297 / 210; // A4 height in CSS px for this page width
      const marginTop = parseFloat(style.paddingTop) || 0;
      const marginBottom = parseFloat(style.paddingBottom) || 0;
      // Where a page may end: under a line of text or a table row, outside the
      // drawn boxes, and not just under a box (a heading box stays with the text that follows it).
      const boxes = Array.from(section.querySelectorAll<HTMLElement>(":scope > div[style*='position:absolute'], :scope > div[style*='position: absolute']"))
        .map((box) => { const r = box.getBoundingClientRect(); return [r.top - rect.top, r.bottom - rect.top]; });
      // A table: its top, and the bottom of its second row (its heading row stays with a first line).
      const tables = Array.from(section.querySelectorAll("table")).map((table) => {
        const rows = Array.from(table.rows).map((row) => row.getBoundingClientRect().bottom - rect.top);
        return [table.getBoundingClientRect().top - rect.top, rows[1] ?? rows[0] ?? 0];
      });
      const lines: number[] = [];
      const texts: Array<[number, number]> = [];
      for (const element of Array.from(section.querySelectorAll<HTMLElement>("p, tr"))) {
        if (element.tagName === "TR") { lines.push(element.getBoundingClientRect().bottom - rect.top); continue; }
        // An empty paragraph inside a table cell is not a place to cut; its lines of text are.
        if (!element.closest("td")) lines.push(element.getBoundingClientRect().bottom - rect.top);
        // Between two lines of one paragraph too (some paragraphs run over many lines).
        const range = doc.createRange();
        range.selectNodeContents(element);
        for (const line of Array.from(range.getClientRects())) {
          lines.push(line.bottom - rect.top);
          if (line.width > 1 && element.textContent?.trim()) texts.push([line.top - rect.top, line.bottom - rect.top]);
        }
      }
      // A cut never goes through a piece of text (a small word can end above its line's bottom).
      const breaks = lines
        .filter((y) => !texts.some(([top, bottom]) => y > top + 1 && y < bottom - 1))
        .filter((y) => !boxes.some(([top, bottom]) => y > top && y < bottom + 40))
        // A table's title (the line of text just above it) stays with its first two rows.
        .filter((y) => !tables.some(([top, keep]) => {
          const title = texts.filter(([, bottom]) => bottom <= top + 1 && top - bottom < 200).sort((a, b) => b[1] - a[1])[0];
          return y > (title ? title[0] : top) && y < keep - 1;
        }))
        .sort((a, b) => a - b);
      // Stop under the last text or box: empty paragraphs at the end must not make blank pages.
      const filled = Array.from(section.querySelectorAll<HTMLElement>("p, tr, img, :scope > div"))
        .filter((element) => element.tagName !== "P" || element.textContent?.trim())
        .map((element) => element.getBoundingClientRect().bottom - rect.top);
      const total = Math.min(rect.height, Math.max(0, ...filled) + marginBottom);
      let start = 0;
      let page = 0;
      while (start < total - 1) {
        const room = page === 0 ? pageHeight - marginBottom : pageHeight - marginTop - marginBottom;
        // Cut under the last whole line that fits. Only when none fits (a tall block), take up to 10%
        // more and draw the page slightly smaller.
        // The end of the document is also drawn slightly smaller rather than leave a few lines alone on a page.
        let end = total;
        if (total - start > room * 1.06) {
          const cut = breaks.filter((y) => y > start + room * 0.5 && y <= start + room).pop()
            ?? breaks.filter((y) => y > start + room && y <= start + room * 1.1).shift();
          end = cut ?? start + room;
          // The capture can draw a line of text a few pixels lower than the layout says: move the cut
          // up to the nearest blank row of pixels so no letter is cut in half.
          end = blankRowAbove(canvas, end, scale, Math.min(40, (end - start) / 4));
        }
        const height = end - start;
        const fit = Math.min(1, room / height);
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = Math.round(pageHeight * scale);
        const context = slice.getContext("2d")!;
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, slice.width, slice.height);
        const offset = page === 0 ? 0 : marginTop;
        const width = canvas.width * fit;
        context.drawImage(canvas, 0, Math.round(start * scale), canvas.width, Math.round(height * scale),
          Math.round((canvas.width - width) / 2), Math.round(offset * scale), Math.round(width), Math.round(height * scale * fit));
        pages.push(slice.toDataURL("image/jpeg", 0.92));
        start = end;
        page++;
      }
    }
    return pages;
  } finally {
    frame.remove();
  }
}

// The lowest fully white row of pixels at or above y (in CSS px), looking up to maxUp px higher.
function blankRowAbove(canvas: HTMLCanvasElement, y: number, scale: number, maxUp: number) {
  const context = canvas.getContext("2d");
  const bottom = Math.min(canvas.height, Math.round(y * scale));
  const top = Math.max(0, Math.round((y - maxUp) * scale));
  if (!context || bottom <= top) return y;
  const pixels = context.getImageData(0, top, canvas.width, bottom - top).data;
  for (let row = bottom - top - 1; row >= 0; row--) {
    let blank = true;
    for (let index = row * canvas.width * 4; index < (row + 1) * canvas.width * 4; index += 4) {
      if (pixels[index] < 235 || pixels[index + 1] < 235 || pixels[index + 2] < 235) { blank = false; break; }
    }
    if (blank) return (top + row + 1) / scale;
  }
  return y;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
