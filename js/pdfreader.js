// Pulls text lines out of a downloaded PDF statement, on this device.
// Uses Mozilla's PDF.js, copied into vendor/pdfjs so nothing loads from elsewhere.
// Only loaded when you import a PDF.

let pdfjs = null;

async function lib() {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjs;
}

// Returns [{ page, text }] with the words on each printed line joined in order.
export async function pdfLines(arrayBuffer, { maxPages = 6 } = {}) {
  const { getDocument } = await lib();
  const doc = await getDocument({ data: new Uint8Array(arrayBuffer), isEvalSupported: false }).promise;
  const lines = [];
  const pages = Math.min(doc.numPages, maxPages);
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const rows = new Map();
    for (const item of content.items) {
      if (!item.str || !item.str.trim()) continue;
      const y = Math.round(item.transform[5] / 3) * 3;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ x: item.transform[4], s: item.str });
    }
    [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .forEach(([, items]) => {
        const text = items.sort((a, b) => a.x - b.x).map((i) => i.s.trim()).join(' ').replace(/\s+/g, ' ').trim();
        if (text) lines.push({ page: p, text });
      });
  }
  const pageCount = doc.numPages;
  await doc.destroy();
  return { lines, pageCount };
}
