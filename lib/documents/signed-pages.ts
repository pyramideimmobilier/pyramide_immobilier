"use client";

import { pagesToPdf } from "./print-docx";
import { MAX_SIGNED_BYTES } from "./signed";

// Reads the signed page (a photo or a PDF) and puts it at the end of the document, in the browser.

/** An error whose message is shown as it is to the person. */
export class SignedPageError extends Error {}

/** Largest file read: a phone photo or a scan is well under it. */
export const MAX_SCAN_BYTES = 40_000_000;

// A4 at 200 dots per inch: small writing and the stamp stay readable once printed.
const PAGE_WIDTH = 1654;
const PAGE_HEIGHT = 2339;
const UNREADABLE = "Ce fichier ne s’ouvre pas. Reprenez la photo ou choisissez un autre fichier.";

function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

async function openImage(source: Blob | string) {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    if (typeof source !== "string") URL.revokeObjectURL(url);
  }
}

/** One page chosen. A photo still has to be cleaned; a page of a PDF is already a scan. */
export type ReadPage = { page: HTMLCanvasElement; photo: boolean };

/** Longest side kept of a photo: the sheet fills only a part of it, and must stay sharp once cut out. */
const PHOTO_SIZE = 3600;

async function readPhoto(file: File) {
  let image: HTMLImageElement | ImageBitmap;
  try {
    // The browser turns the photo the way the phone was held. Safari also opens HEIC by itself.
    image = await openImage(file);
  } catch {
    try {
      // Reads the photos of recent iPhones too. Loaded only when the browser cannot open HEIC by itself.
      const { heicTo } = await import("heic-to/next");
      image = await heicTo({ blob: file, type: "bitmap" });
    } catch {
      throw new SignedPageError(UNREADABLE);
    }
  }
  const [width, height] = "naturalWidth" in image ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
  const scale = Math.min(1, PHOTO_SIZE / Math.max(width, height));
  const { canvas, context } = newCanvas(width * scale, height * scale);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function openPdf(file: Blob) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    return { pdf: await task.promise, close: () => void task.destroy() };
  } catch (error) {
    void task.destroy();
    if (error instanceof Error && error.name === "PasswordException") throw new SignedPageError("Ce PDF est protégé par un mot de passe. Choisissez une photo ou un PDF sans mot de passe.");
    throw new SignedPageError(UNREADABLE);
  }
}

async function renderPdf(file: Blob, checkCount?: (count: number) => void) {
  const { pdf, close } = await openPdf(file);
  try {
    checkCount?.(pdf.numPages);
    const pages: HTMLCanvasElement[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PAGE_HEIGHT / Math.max(size.width, size.height) });
      const { canvas, context } = newCanvas(viewport.width, viewport.height);
      await page.render({ canvasContext: context, viewport }).promise;
      pages.push(canvas);
    }
    return pages;
  } finally {
    close();
  }
}

/** The pages of the photos or PDF chosen, in order. `room`: how many pages can still be added to this document. */
export async function readSignedPages(files: File[], room: number, documentPages: number): Promise<ReadPage[]> {
  const pages: ReadPage[] = [];
  const checkCount = (count: number) => {
    if (pages.length + count <= room) return;
    throw new SignedPageError(room < documentPages
      ? `Trop de pages : vous pouvez encore en ajouter ${room} seulement.`
      : `Il y a trop de pages : le document n’en a que ${documentPages}. Choisissez seulement les pages signées.`);
  };
  for (const file of files) {
    if (!file.size) throw new SignedPageError(UNREADABLE);
    if (file.size > MAX_SCAN_BYTES) throw new SignedPageError("Ce fichier est trop lourd. Prenez une photo ou choisissez seulement la page signée.");
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      try {
        pages.push(...(await renderPdf(file, checkCount)).map((page) => ({ page, photo: false })));
      } catch (error) {
        throw error instanceof SignedPageError ? error : new SignedPageError(UNREADABLE);
      }
    } else {
      checkCount(1);
      pages.push({ page: await readPhoto(file), photo: true });
    }
  }
  return pages;
}

/** The photo turned a quarter to the right. */
export function turned(photo: HTMLCanvasElement) {
  const { canvas, context } = newCanvas(photo.height, photo.width);
  context.translate(canvas.width, 0);
  context.rotate(Math.PI / 2);
  context.drawImage(photo, 0, 0);
  return canvas;
}

/** One signed page on a white A4 sheet, upright and never stretched. `turns`: quarter turns asked by the person. */
export function toA4(source: HTMLCanvasElement, turns: number, quality = 0.85) {
  // The agency's documents are all upright: a page lying on its side is stood up first.
  const quarter = (turns + (source.width > source.height ? 1 : 0)) % 4;
  const lying = quarter % 2 === 1;
  const width = lying ? source.height : source.width;
  const height = lying ? source.width : source.height;
  const scale = Math.min(PAGE_WIDTH / width, PAGE_HEIGHT / height);
  const { canvas, context } = newCanvas(PAGE_WIDTH, PAGE_HEIGHT);
  context.translate(PAGE_WIDTH / 2, PAGE_HEIGHT / 2);
  context.rotate(quarter * Math.PI / 2);
  context.scale(scale, scale);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas.toDataURL("image/jpeg", quality);
}

async function lighter(page: string, quality: number) {
  const image = await openImage(page);
  const { canvas, context } = newCanvas(image.naturalWidth, image.naturalHeight);
  context.drawImage(image, 0, 0);
  return canvas.toDataURL("image/jpeg", quality);
}

/** The final PDF: the document's first pages, then the signed ones. Images get lighter only if the file is too big. */
export async function finalPdf(original: string[], scans: Array<{ page: HTMLCanvasElement; turns: number }>): Promise<Blob> {
  const kept = original.slice(0, original.length - scans.length);
  for (const [scanQuality, keptQuality] of [[0.85, 1], [0.7, 0.8], [0.55, 0.65], [0.4, 0.5]]) {
    const pages = keptQuality === 1 ? kept : await Promise.all(kept.map((page) => lighter(page, keptQuality)));
    const pdf = await pagesToPdf([...pages, ...scans.map((scan) => toA4(scan.page, scan.turns, scanQuality))]);
    if (pdf.size <= MAX_SIGNED_BYTES) return pdf;
  }
  throw new SignedPageError("Le document est trop lourd. Reprenez la photo ou choisissez un fichier plus léger.");
}

/** The A4 pages of a saved final PDF, as images, to print them like the original. */
export async function pdfPages(file: Blob) {
  return (await renderPdf(file)).map((page) => toA4(page, 0, 0.92));
}
