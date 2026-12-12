"use client";

// Prints a .docx in the browser: the document is laid out with docx-preview inside a
// hidden frame, then the browser's print dialog opens on that frame only.
export async function printDocx(file: Blob) {
  const { renderAsync } = await import("docx-preview");
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!;
    doc.open();
    doc.write("<!doctype html><html><head><meta charset=\"utf-8\"><style>@page{margin:0}body{margin:0;background:#fff}.docx-wrapper{background:#fff!important;padding:0!important}.docx-wrapper>section.docx{box-shadow:none!important;margin:0!important}</style></head><body></body></html>");
    doc.close();
    await renderAsync(file, doc.body, doc.head, {
      className: "docx",
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true,
      experimental: true,
    });
    // Let images and fonts load before printing.
    await Promise.all(Array.from(doc.images).map((image) => image.complete ? null : new Promise((resolve) => { image.onload = image.onerror = resolve; })));
    await new Promise((resolve) => setTimeout(resolve, 300));
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
  } finally {
    setTimeout(() => frame.remove(), 60_000);
  }
}
