import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { inspectStaffDocumentUpload } from "./staff-document-upload";

function upload(bytes: Buffer) {
  return { size: bytes.byteLength, arrayBuffer: async () => Uint8Array.from(bytes).buffer as ArrayBuffer };
}

/** A minimal valid PDF with `pages` blank pages. */
function pdf(pages: number) {
  const kids = Array.from({ length: pages }, (_, index) => `${index + 3} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    ...Array.from({ length: pages }, () => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>")
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

describe("staff document upload inspection", () => {
  it("re-encodes photos as WebP and drops EXIF data such as location", async () => {
    const source = await sharp({ create: { width: 300, height: 200, channels: 3, background: "white" } })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: "secret-gps" } } })
      .toBuffer();
    expect(source.includes(Buffer.from("secret-gps"))).toBe(true);

    const inspected = await inspectStaffDocumentUpload(upload(source));
    expect(inspected.contentType).toBe("image/webp");
    expect(inspected.extension).toBe("webp");
    expect(inspected.pageCount).toBe(1);
    expect(inspected.byteSize).toBe(inspected.bytes.byteLength);
    expect(inspected.bytes.includes(Buffer.from("secret-gps"))).toBe(false);
    expect((await sharp(inspected.bytes).metadata()).exif).toBeUndefined();
  });

  it("keeps a readable PDF as it is and counts its pages", async () => {
    const bytes = pdf(2);
    const inspected = await inspectStaffDocumentUpload(upload(bytes));
    expect(inspected).toMatchObject({ contentType: "application/pdf", extension: "pdf", pageCount: 2 });
    expect(inspected.bytes.equals(bytes)).toBe(true);
  });

  it("rejects long PDFs, broken PDFs, fake images, empty and oversized files", async () => {
    await expect(inspectStaffDocumentUpload(upload(pdf(11)))).rejects.toThrow("up to 10 pages");
    await expect(inspectStaffDocumentUpload(upload(Buffer.from("%PDF-1.4 broken")))).rejects.toThrow(
      "not a readable PDF"
    );
    await expect(inspectStaffDocumentUpload(upload(Buffer.from("hello")))).rejects.toThrow(
      "not a valid JPG, PNG, or WebP image"
    );
    await expect(inspectStaffDocumentUpload(upload(Buffer.alloc(0)))).rejects.toThrow("Choose a photo or PDF");
    await expect(
      inspectStaffDocumentUpload({ size: 11 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) })
    ).rejects.toThrow("10MB or smaller");
  });
});
