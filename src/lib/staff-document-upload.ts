import "server-only";

import { normalizeImageBuffer } from "@/lib/server-image-upload";

// Scans of staff documents (Emirates ID, passport, health card…). Images are
// decoded and re-encoded as WebP, which also drops EXIF data such as GPS
// location; PDFs must be real, readable and short.

export const STAFF_DOCUMENT_BUCKET = "staff-documents";
export const STAFF_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const STAFF_DOCUMENT_MAX_PAGES = 10;
/** Long edge for photos: enough to read an ID number, small enough to load on a phone. */
const MAXIMUM_EDGE = 2400;

export type InspectedStaffDocumentUpload = {
  bytes: Buffer;
  contentType: "image/webp" | "application/pdf";
  extension: "webp" | "pdf";
  byteSize: number;
  pageCount: number;
};

function looksLikePdf(bytes: Buffer) {
  return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
}

async function pdfPageCount(bytes: Buffer) {
  let count: number;
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const pdf = await pdfjs.getDocument({
      data: new Uint8Array(bytes),
      isEvalSupported: false,
      stopAtErrors: true
    }).promise;
    count = pdf.numPages;
    await pdf.destroy();
  } catch {
    throw new Error("The selected file is not a readable PDF.");
  }
  if (count < 1 || count > STAFF_DOCUMENT_MAX_PAGES) {
    throw new Error(`PDFs can have up to ${STAFF_DOCUMENT_MAX_PAGES} pages.`);
  }
  return count;
}

export async function inspectStaffDocumentUpload(
  file: Pick<File, "arrayBuffer" | "size">
): Promise<InspectedStaffDocumentUpload> {
  if (file.size === 0) throw new Error("Choose a photo or PDF of the document.");
  if (file.size > STAFF_DOCUMENT_MAX_BYTES) throw new Error("Files must be 10MB or smaller.");
  const original = Buffer.from(await file.arrayBuffer());

  if (looksLikePdf(original)) {
    const pageCount = await pdfPageCount(original);
    return {
      bytes: original,
      contentType: "application/pdf",
      extension: "pdf",
      byteSize: original.byteLength,
      pageCount
    };
  }

  const normalized = await normalizeImageBuffer(original, { maximumEdge: MAXIMUM_EDGE });
  return { ...normalized, byteSize: normalized.bytes.byteLength, pageCount: 1 };
}
