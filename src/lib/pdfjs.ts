// Loads pdf.js for in-browser PDF menu rendering, with its worker served from
// our own origin. The worker used to come from unpkg.com, which the site's CSP
// (script-src 'self') blocks, so every PDF upload failed in production.
// Callers import this lazily so pdf.js stays out of the initial bundle.
export async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();
  return pdfjs;
}
