"use client";

import PizZip from "pizzip";

// docx-preview cannot draw the agency's text boxes (old Word "VML" shapes: the title, the
// MANDANT / MANDATAIRE frames, the signature boxes), and it lays the whole page out right-to-left
// because the models are marked as bidirectional. Before the preview, this file:
//   1. removes the right-to-left marks (all the text is French);
//   2. replaces each drawing by a marker and moves the text of its boxes to the end of the body,
//      between start/end markers, so docx-preview renders that text with the document's styles;
// then, once rendered, it draws each box at its place on the page and moves its text into it.

type Box = {
  id: string;
  left: number; top: number; width: number; height: number; // in pt, from the anchor paragraph
  fill?: string; stroke?: string; strokeWidth: number; radius: number; inset: [number, number, number, number];
  hasText: boolean;
};

const MARK = "⟦";
const styleOf = (tag: string) => Object.fromEntries((/style="([^"]*)"/.exec(tag)?.[1] ?? "")
  .split(";").map((part) => part.split(":").map((value) => value.trim())).filter(([key, value]) => key && value)) as Record<string, string>;
const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
const pt = (value?: string) => {
  if (!value) return 0;
  const number = parseFloat(value);
  if (value.endsWith("mm")) return number * 72 / 25.4;
  if (value.endsWith("cm")) return number * 72 / 2.54;
  if (value.endsWith("in")) return number * 72;
  if (value.endsWith("px")) return number * 0.75;
  return number; // pt, or a unitless number already converted by the caller
};
const color = (value?: string) => value ? (value.split(" ")[0].startsWith("#") ? value.split(" ")[0] : `#${value.split(" ")[0]}`) : undefined;

function shapeBox(tag: string, body: string, frame: (style: Record<string, string>) => { left: number; top: number; width: number; height: number }, id: string): Box {
  const style = styleOf(tag);
  const strokeTag = /<v:stroke\b[^>]*>/.exec(body)?.[0] ?? "";
  const inset = (attr(/<v:textbox\b[^>]*>/.exec(body)?.[0] ?? "", "inset") ?? "7.2pt,3.6pt,7.2pt,3.6pt").split(",").map((value) => pt(value.trim()));
  const isRound = tag.startsWith("<v:roundrect");
  const position = frame(style);
  return {
    id, ...position,
    fill: attr(tag, "filled") === "f" ? undefined : color(attr(tag, "fillcolor")) ?? "#ffffff",
    stroke: attr(tag, "stroked") === "f" ? undefined : color(attr(strokeTag, "color") ?? attr(tag, "strokecolor")) ?? "#000000",
    strokeWidth: pt(attr(strokeTag, "weight") ?? attr(tag, "strokeweight") ?? "0.75pt") || 0.75,
    radius: isRound ? Math.min(position.width, position.height) * parseFloat(attr(tag, "arcsize") ?? "0.1667") : 0,
    inset: [inset[1] ?? 3.6, inset[2] ?? 7.2, inset[3] ?? 3.6, inset[0] ?? 7.2],
    hasText: /<w:txbxContent>[\s\S]*?<w:t[ >]/.test(body),
  };
}

/** Rewrites a .docx so docx-preview can show it; returns the boxes to draw after rendering. */
export function prepareDocxForPreview(data: ArrayBuffer): { file: Blob; boxes: Box[]; continuous: boolean[]; anchors: Anchor[] } {
  const zip = new PizZip(data);
  for (const name of ["word/styles.xml", "word/document.xml"]) {
    const xml = zip.file(name)?.asText();
    if (xml) zip.file(name, xml.replace(/<w:(bidi|rtl)(\s+w:val="[^"]*")?\s*\/>/g, "").replace(/<w:rtlGutter[^>]*\/>/g, ""));
  }
  let xml = zip.file("word/document.xml")!.asText();
  // Floating pictures (the FNAI logo): where Word puts them, from their column and paragraph.
  const emuToPt = (value?: string) => Number(value ?? 0) / 12700;
  const anchors: Anchor[] = Array.from(xml.matchAll(/<wp:anchor\b[\s\S]*?<\/wp:anchor>/g), ([anchor]) => ({
    x: emuToPt(/<wp:positionH relativeFrom="(?:column|margin)"><wp:posOffset>(-?\d+)</.exec(anchor)?.[1]),
    y: emuToPt(/<wp:positionV relativeFrom="paragraph"><wp:posOffset>(-?\d+)</.exec(anchor)?.[1]),
    gap: emuToPt(attr(anchor, "distR") ?? "114300"),
  }));
  const boxes: Box[] = [];
  const moved: string[] = [];
  let count = 0;
  xml = xml.replace(/<w:pict>([\s\S]*?)<\/w:pict>/g, (whole, inner: string) => {
    const top = /^\s*<v:(\w+)\b[^>]*>/.exec(inner);
    if (!top) return whole;
    const anchor = `B${count++}`;
    const shapes: Array<{ tag: string; body: string }> = [];
    const shapePattern = /(<v:(rect|roundrect|shape|oval)\b[^>]*?(?:\/>|>([\s\S]*?)<\/v:\2>))/g;
    let frame: (style: Record<string, string>) => { left: number; top: number; width: number; height: number };
    if (top[1] === "group") {
      const group = styleOf(top[0]);
      const [ox, oy] = (attr(top[0], "coordorigin") ?? "0,0").split(",").map(Number);
      const [cw, ch] = (attr(top[0], "coordsize") ?? "1000,1000").split(",").map(Number);
      const [gl, gt, gw, gh] = [pt(group["margin-left"]), pt(group["margin-top"]), pt(group.width), pt(group.height)];
      frame = (style) => ({
        left: gl + (Number(style.left) - ox) * gw / cw, top: gt + (Number(style.top) - oy) * gh / ch,
        width: Number(style.width) * gw / cw, height: Number(style.height) * gh / ch,
      });
    } else {
      frame = (style) => ({ left: pt(style["margin-left"]) + pt(style.left), top: pt(style["margin-top"]) + pt(style.top), width: pt(style.width), height: pt(style.height) });
    }
    for (const match of inner.matchAll(shapePattern)) {
      const tag = /^<v:\w+\b[^>]*>/.exec(match[1])![0];
      shapes.push({ tag, body: match[3] ?? "" });
    }
    shapes.forEach(({ tag, body }, index) => {
      const box = shapeBox(tag, body, frame, `${anchor}.${index}`);
      boxes.push(box);
      const text = /<w:txbxContent>([\s\S]*?)<\/w:txbxContent>/.exec(body)?.[1];
      if (box.hasText && text) moved.push(`<w:p><w:r><w:t>${MARK}S${box.id}${MARK}</w:t></w:r></w:p>${text}<w:p><w:r><w:t>${MARK}E${box.id}${MARK}</w:t></w:r></w:p>`);
    });
    return `<w:t xml:space="preserve">${MARK}${anchor}${MARK}</w:t>`;
  });
  const end = xml.lastIndexOf("<w:sectPr");
  xml = xml.slice(0, end) + moved.join("") + xml.slice(end);
  zip.file("word/document.xml", xml);
  // A "continuous" section goes on the same page as the one before it, not on a new page.
  const continuous = Array.from(xml.matchAll(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g), (match) => /<w:type w:val="continuous"/.test(match[0]));
  return { file: zip.generate({ type: "blob" }) as Blob, boxes, continuous, anchors };
}

type Anchor = { x: number; y: number; gap: number }; // in pt

/** docx-preview floats a picture at the left of its column and ignores its offsets: the logo then
 * covers the title box beside it. Moves each floating picture to its offset, as Word does. */
export function placeAnchors(doc: Document, anchors: Anchor[]) {
  const floating = Array.from(doc.querySelectorAll<HTMLImageElement>("section.docx img"))
    .map((image) => image.parentElement as HTMLElement)
    .filter((holder) => holder && /float:\s*(left|right)/.test(holder.getAttribute("style") ?? ""));
  if (floating.length !== anchors.length) return;
  const pxPerPt = 4 / 3;
  floating.forEach((holder, index) => {
    const { x, y, gap } = anchors[index];
    holder.style.marginLeft = `${x * pxPerPt}px`;
    holder.style.marginTop = `${y * pxPerPt}px`;
    holder.style.marginRight = `${gap * pxPerPt}px`;
  });
}

/** docx-preview starts each section on a new page: put continuous sections back on the page before.
 * The moved section keeps its own side margins and columns (the signature block is in two columns). */
export function joinSections(doc: Document, continuous: boolean[]) {
  const sections = Array.from(doc.querySelectorAll<HTMLElement>("section.docx"));
  if (sections.length !== continuous.length) return;
  const view = doc.defaultView!;
  for (let index = sections.length - 1; index > 0; index--) {
    if (!continuous[index]) continue;
    const into = sections[index - 1];
    const from = sections[index];
    const outer = view.getComputedStyle(into);
    const inner = view.getComputedStyle(from);
    const wrapper = doc.createElement("div");
    wrapper.style.marginLeft = `${parseFloat(inner.paddingLeft) - parseFloat(outer.paddingLeft)}px`;
    wrapper.style.marginRight = `${parseFloat(inner.paddingRight) - parseFloat(outer.paddingRight)}px`;
    for (const child of Array.from(from.children)) {
      if (child.tagName !== "HEADER" && child.tagName !== "FOOTER") wrapper.appendChild(child);
    }
    // The last block of the page takes the free space (docx-preview gives it margin-bottom:auto), so
    // a page made taller later does not push the joined text away from its drawn boxes.
    wrapper.style.cssText += "margin-bottom:auto;position:relative;z-index:1;";
    const article = Array.from(into.children).filter((child) => child.tagName !== "HEADER" && child.tagName !== "FOOTER").pop() as HTMLElement | undefined;
    if (article) { article.style.marginBottom = "0"; article.after(wrapper); } else into.appendChild(wrapper);
    from.remove();
  }
}

/** Removes pages left with nothing on them (no text, picture or box). */
export function dropEmptySections(doc: Document) {
  const sections = Array.from(doc.querySelectorAll<HTMLElement>("section.docx"));
  for (const section of sections.slice(1)) {
    const article = section.querySelector("article");
    const empty = !article?.textContent?.trim() && !section.querySelector("img, svg, :scope > div");
    if (empty) section.remove();
  }
}

/** A floating picture must not run onto a box drawn beside it (the logo and the title): moves it left,
 * down to 0.7 cm from the page's edge (printers leave the edge blank), then makes it smaller if it still does not fit. */
export function separateFloats(doc: Document) {
  for (const page of Array.from(doc.querySelectorAll<HTMLElement>("section.docx"))) {
    const boxes = Array.from(page.querySelectorAll<HTMLElement>(":scope > div")).filter((box) => box.style.position === "absolute");
    for (const image of Array.from(page.querySelectorAll<HTMLImageElement>("img"))) {
      const holder = image.parentElement as HTMLElement;
      if (!/float:\s*left/.test(holder.getAttribute("style") ?? "")) continue;
      const picture = image.getBoundingClientRect();
      const hit = boxes.map((box) => box.getBoundingClientRect())
        .filter((box) => box.left > picture.left && box.left < picture.right && box.top < picture.bottom && box.bottom > picture.top);
      if (!hit.length) continue;
      const overlap = picture.right - Math.min(...hit.map((box) => box.left)) + 6;
      const room = picture.left - page.getBoundingClientRect().left - 26;
      const shift = Math.min(overlap, Math.max(0, room));
      holder.style.marginLeft = `${(parseFloat(holder.style.marginLeft) || 0) - shift}px`;
      if (overlap > shift) {
        const ratio = Math.max(0.6, (picture.width - (overlap - shift)) / picture.width);
        for (const element of [holder, image]) {
          element.style.width = `${picture.width * ratio}px`;
          element.style.height = `${picture.height * ratio}px`;
        }
      }
    }
  }
}

/** Word sets the lines of a text box tighter than the browser: a title of three lines ("MANDAT / DE /
 * VENTE") ran out of its frame and its last line was cut in the PDF. Tightens the lines until it fits. */
function fitText(box: HTMLElement) {
  const lines = Array.from(box.querySelectorAll<HTMLElement>("p, span"));
  const overflows = () => {
    const inner = box.getBoundingClientRect().bottom - (parseFloat(box.style.borderBottomWidth) || 0) - (parseFloat(box.style.paddingBottom) || 0);
    const range = box.ownerDocument.createRange();
    range.selectNodeContents(box);
    const text = Array.from(range.getClientRects()).filter((rect) => rect.height > 0);
    // A few pixels to spare: the PDF capture draws text slightly lower and clips it at the frame.
    return text.length > 0 && Math.max(...text.map((rect) => rect.bottom)) > inner - 4;
  };
  for (const height of ["1.15", "1.05", "1"]) {
    if (!overflows()) return;
    for (const line of lines) line.style.lineHeight = height;
  }
  if (overflows()) box.style.paddingTop = box.style.paddingBottom = "0px";
}

/** Draws the boxes on the rendered pages and moves their text inside. */
export function placeBoxes(doc: Document, boxes: Box[]) {
  const find = (text: string) => {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.nodeValue?.includes(text)) return node as Text;
    return null;
  };
  const paragraphOf = (node: Node) => (node.parentElement?.closest("p") ?? node.parentElement) as HTMLElement;
  const pxPerPt = 4 / 3;
  const byAnchor = new Map<string, Box[]>();
  for (const box of boxes) {
    const anchor = box.id.split(".")[0];
    byAnchor.set(anchor, [...byAnchor.get(anchor) ?? [], box]);
  }
  for (const [anchor, group] of byAnchor) {
    const marker = find(`${MARK}${anchor}${MARK}`);
    if (!marker) continue;
    const paragraph = paragraphOf(marker);
    const page = paragraph.closest("section") as HTMLElement | null;
    marker.nodeValue = marker.nodeValue!.replace(`${MARK}${anchor}${MARK}`, "");
    if (!page) continue;
    page.style.position = "relative";
    const pageRect = page.getBoundingClientRect();
    const paraRect = paragraph.getBoundingClientRect();
    // Boxes are placed from the left margin of their own section (a joined section keeps its margins).
    const article = paragraph.closest("article");
    const columnLeft = article ? article.getBoundingClientRect().left - pageRect.left : parseFloat(getComputedStyle(page).paddingLeft) || 0;
    for (const box of group) {
      const div = doc.createElement("div");
      div.style.cssText = [
        "position:absolute", "box-sizing:border-box", "overflow:visible", "z-index:0",
        `left:${columnLeft + box.left * pxPerPt}px`, `top:${paraRect.top - pageRect.top + box.top * pxPerPt}px`,
        `width:${box.width * pxPerPt}px`, `height:${box.height * pxPerPt}px`,
        `background:${box.fill ?? "transparent"}`,
        box.stroke ? `border:${Math.max(box.strokeWidth * pxPerPt, 1)}px solid ${box.stroke}` : "border:0",
        `border-radius:${box.radius * pxPerPt}px`,
        `padding:${box.inset.map((value) => `${value * pxPerPt}px`).join(" ")}`,
      ].join(";");
      if (box.hasText) {
        const start = find(`${MARK}S${box.id}${MARK}`);
        const stop = find(`${MARK}E${box.id}${MARK}`);
        if (start && stop) {
          const first = paragraphOf(start);
          const last = paragraphOf(stop);
          for (let node = first.nextSibling; node && node !== last;) {
            const next = node.nextSibling;
            div.appendChild(node);
            node = next;
          }
          first.remove();
          last.remove();
        }
      }
      page.appendChild(div);
      if (box.hasText) fitText(div);
    }
  }
  // Word wraps text around a text box; here a line that falls on a box with text goes under it.
  for (const page of Array.from(doc.querySelectorAll<HTMLElement>("section.docx"))) {
    const textBoxes = Array.from(page.querySelectorAll<HTMLElement>(":scope > div"))
      .filter((box) => box.style.position === "absolute" && box.textContent?.trim());
    if (!textBoxes.length) continue;
    for (const paragraph of Array.from(page.querySelectorAll<HTMLElement>("article p"))) {
      if (!paragraph.textContent?.trim() || paragraph.closest("td")) continue;
      const range = doc.createRange();
      range.selectNodeContents(paragraph);
      const text = range.getBoundingClientRect();
      const box = textBoxes.map((element) => element.getBoundingClientRect())
        .find((r) => text.top < r.bottom && text.bottom > r.top && text.left < r.right && text.right > r.left);
      if (box) paragraph.style.marginTop = `${(parseFloat(getComputedStyle(paragraph).marginTop) || 0) + box.bottom - text.top}px`;
    }
  }
  // A box drawn under the last line (the signature frames) must stay inside its page.
  for (const page of Array.from(doc.querySelectorAll<HTMLElement>("section.docx"))) {
    const top = page.getBoundingClientRect().top;
    const bottoms = Array.from(page.querySelectorAll<HTMLElement>(":scope > div")).map((box) => box.getBoundingClientRect().bottom - top);
    const needed = Math.max(0, ...bottoms) + (parseFloat(getComputedStyle(page).paddingBottom) || 0);
    if (needed > page.getBoundingClientRect().height) page.style.minHeight = `${Math.ceil(needed)}px`;
  }
}
