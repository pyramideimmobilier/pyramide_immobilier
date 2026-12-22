import { canSeeDocumentRegister } from "@/constants/values";

// Shared by the browser and the server: the signed and stamped version of a generated document.

/** Largest final PDF accepted (Vercel refuses request and response bodies over about 4.5 MB). */
export const MAX_SIGNED_BYTES = 4_000_000;

/** Documents a user may see and complete: every one for the gérant, only their own for the others. */
export const documentScope = (user: { _id?: unknown; role?: string }) =>
  canSeeDocumentRegister(user.role) ? {} : { createdBy: String(user._id) };

/** A whole PDF file: its header at the start and its end marker in the last bytes. */
export function isPdf(bytes: Uint8Array) {
  const text = (part: Uint8Array) => Array.from(part, (byte) => String.fromCharCode(byte)).join("");
  return bytes.length > 100 && text(bytes.subarray(0, 5)) === "%PDF-" && text(bytes.subarray(-1024)).includes("%%EOF");
}
