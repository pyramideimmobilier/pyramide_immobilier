"use client";

import type { Corners } from "./photo-scan";
import type { ScanAnswer, ScanRequest } from "./photo-scan.worker";

/** A4 at 200 dots per inch, like the other pages. */
const SHORT = 1654, LONG = 2339;

/** Opens one photo: `corners` are those of the sheet (null when not found), `clean` gives the flat white page. */
export function openScanner(photo: HTMLCanvasElement) {
  const worker = new Worker(new URL("./photo-scan.worker.ts", import.meta.url));
  const ask = (request: ScanRequest, transfer: Transferable[] = []) => new Promise<ScanAnswer>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<ScanAnswer>) => resolve(data);
    worker.onerror = () => reject(new Error("scan"));
    worker.postMessage(request, transfer);
  });
  const { data, width, height } = photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height);
  const corners = ask({ photo: { data, width, height } }, [data.buffer]).then((answer) => "corners" in answer ? answer.corners : null);
  return {
    corners,
    async clean(sheet: Corners) {
      await corners;
      const side = (a: number, b: number) => Math.hypot(sheet[a].x - sheet[b].x, sheet[a].y - sheet[b].y);
      const lying = side(0, 1) + side(3, 2) > side(0, 3) + side(1, 2);
      const answer = await ask({ corners: sheet, width: lying ? LONG : SHORT, height: lying ? SHORT : LONG });
      if (!("page" in answer)) throw new Error("scan");
      const canvas = document.createElement("canvas");
      canvas.width = answer.page.width;
      canvas.height = answer.page.height;
      const context = canvas.getContext("2d")!;
      const image = context.createImageData(canvas.width, canvas.height);
      image.data.set(answer.page.data);
      context.putImageData(image, 0, 0);
      return canvas;
    },
    close: () => worker.terminate(),
  };
}
