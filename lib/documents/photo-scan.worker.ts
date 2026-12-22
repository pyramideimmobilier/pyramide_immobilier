import { findCorners, flatten, whiten, type Corners, type Pixels } from "./photo-scan";

// Works beside the page, so that the screen never freezes on a phone. Keeps one photo at a time.
export type ScanRequest = { photo: Pixels } | { corners: Corners; width: number; height: number };
export type ScanAnswer = { corners: Corners | null } | { page: Pixels };

const scope = self as unknown as { onmessage: (event: MessageEvent<ScanRequest>) => void; postMessage: (answer: ScanAnswer, transfer?: Transferable[]) => void };
let photo: Pixels;

scope.onmessage = ({ data }) => {
  if ("photo" in data) {
    photo = data.photo;
    scope.postMessage({ corners: findCorners(photo) });
  } else {
    const page = whiten(flatten(photo, data.corners, data.width, data.height));
    scope.postMessage({ page }, [page.data.buffer]);
  }
};
