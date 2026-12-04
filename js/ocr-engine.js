/* ==========================================================================
   Read & Fill — 100% Private On-Device OCR & Paper-Photo Engine
   - Uses self-hosted Tesseract.js WebAssembly in /vendor/ocr/ (zero external CDNs).
   - Main page keeps Content-Security-Policy connect-src 'none' via workerBlobURL: false.
   - Converts phone photos (.jpg/.png/.webp) into clean local PDFs via pdf-lib.
   - Detects both OCR words (with PDF-point coordinates) AND drawn blank fill-in lines
     so scanned forms plug directly into ClearFormAnalyzer & ClearFormWriter.
   ========================================================================== */

window.ReadAndFillOcr = (function () {
  'use strict';

  let tesseractLoadPromise = null;
  let activeWorker = null;
  let activeProgressCb = null;

  function loadTesseractScript() {
    if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
      return Promise.resolve(window.Tesseract);
    }
    if (tesseractLoadPromise) return tesseractLoadPromise;
    tesseractLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'vendor/ocr/tesseract.min.js';
      script.async = true;
      script.onload = () => {
        if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
          resolve(window.Tesseract);
        } else {
          tesseractLoadPromise = null;
          reject(new Error('On-device OCR script loaded, but Tesseract API was not found.'));
        }
      };
      script.onerror = () => {
        tesseractLoadPromise = null;
        reject(new Error('Could not load the local OCR engine. If you are offline, connect once to cache the OCR engine, then it will work in Airplane Mode.'));
      };
      document.head.appendChild(script);
    });
    return tesseractLoadPromise;
  }

  async function ensureWorker(onProgress) {
    activeProgressCb = typeof onProgress === 'function' ? onProgress : null;
    if (activeWorker) return activeWorker;

    if (activeProgressCb) activeProgressCb({ stage: 'loading', message: 'Loading private on-device OCR engine (first time only)...', percent: 5 });
    const Tesseract = await loadTesseractScript();
    const base = new URL('vendor/ocr/', window.location.href).href.replace(/\/$/, '');

    activeWorker = await Tesseract.createWorker('eng', 1, {
      workerPath: base + '/worker.min.js',
      corePath: base,
      langPath: base,
      workerBlobURL: false,
      cacheMethod: 'none',
      gzip: true,
      logger: (m) => {
        if (!activeProgressCb || !m) return;
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          activeProgressCb({ stage: 'recognizing', progress: m.progress });
        } else if (m.status === 'loading language traineddata' || m.status === 'initializing api') {
          activeProgressCb({ stage: 'loading', message: 'Preparing on-device English reading model...', percent: 15 });
        }
      }
    });

    return activeWorker;
  }

  async function terminateWorker() {
    activeProgressCb = null;
    if (!activeWorker) return;
    const w = activeWorker;
    activeWorker = null;
    try { await w.terminate(); } catch (_) {}
  }

  /**
   * Detects crisp horizontal dark fill-in lines on a scanned page canvas
   * and converts them to PDF-point coordinates ({ x, y, width }).
   */
  function detectHorizontalLinesFromCanvas(canvas, pageWidth, pageHeight, scale) {
    const w = canvas.width;
    const h = canvas.height;
    if (!w || !h) return [];

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const minRunPx = Math.max(40, Math.round(42 * scale)); // ~42pt minimum blank line
    const maxRunPx = Math.round(w * 0.92);                 // ignore full-page border/divider rules
    const rawRuns = [];

    // Sample every 2nd pixel vertically for fast scanning
    for (let y = 8; y < h - 8; y += 2) {
      let runStart = -1;
      let darkCount = 0;
      let gap = 0;

      for (let x = 4; x < w - 4; x++) {
        const idx = (y * w + x) * 4;
        const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
        if (lum < 165) {
          if (runStart < 0) runStart = x;
          darkCount++;
          gap = 0;
        } else if (runStart >= 0) {
          gap++;
          if (gap > 3) {
            const runEnd = x - gap;
            const runLen = runEnd - runStart + 1;
            if (runLen >= minRunPx && runLen <= maxRunPx && darkCount / runLen >= 0.78) {
              rawRuns.push({ x0: runStart, x1: runEnd, y });
            }
            runStart = -1;
            darkCount = 0;
            gap = 0;
          }
        }
      }
      if (runStart >= 0) {
        const runEnd = w - 5;
        const runLen = runEnd - runStart + 1;
        if (runLen >= minRunPx && runLen <= maxRunPx && darkCount / runLen >= 0.78) {
          rawRuns.push({ x0: runStart, x1: runEnd, y });
        }
      }
    }

    // Group adjacent vertical rows into thin horizontal strokes (ignore thick dark boxes/bars!)
    const merged = [];
    for (const r of rawRuns) {
      const existing = merged.find(m =>
        Math.abs(m.lastY - r.y) <= 4 &&
        Math.abs(m.x0 - r.x0) <= 12 &&
        Math.abs(m.x1 - r.x1) <= 12
      );
      if (existing) {
        existing.x0 = Math.min(existing.x0, r.x0);
        existing.x1 = Math.max(existing.x1, r.x1);
        existing.lastY = r.y;
        existing.thickness += 2;
      } else {
        merged.push({ x0: r.x0, x1: r.x1, firstY: r.y, lastY: r.y, thickness: 2 });
      }
    }

    const lines = [];
    for (const m of merged) {
      // Real blank form rules are thin (1-10px at 2x render); skip thick shaded headers/images
      if (m.thickness > 10) continue;
      // Ensure area directly above the line is mostly light (not inside a dark photograph!)
      const checkY = Math.max(2, m.firstY - 8);
      let lightAbove = 0;
      const samples = 10;
      for (let s = 0; s < samples; s++) {
        const sx = Math.round(m.x0 + ((m.x1 - m.x0) * (s + 0.5)) / samples);
        const idx = (checkY * w + sx) * 4;
        const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
        if (lum > 180) lightAbove++;
      }
      if (lightAbove < 6) continue;

      const pdfX = m.x0 / scale;
      const pdfW = (m.x1 - m.x0) / scale;
      const pdfY = pageHeight - ((m.firstY + m.lastY) / 2) / scale;
      lines.push({ x: pdfX, y: pdfY, width: pdfW, isOcrLine: true });
    }
    return lines;
  }

  /**
   * Produces a high-contrast grayscale copy of a rendered canvas for cleaner OCR
   * without touching the original PDF bytes.
   */
  function createPreprocessedCanvas(srcCanvas) {
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(srcCanvas, 0, 0);

    const img = ctx.getImageData(0, 0, out.width, out.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // Gentle contrast stretch around paper background
      let v = (gray - 128) * 1.35 + 128;
      if (v > 225) v = 255;
      else if (v < 0) v = 0;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  /**
   * Converts Tesseract word boxes into ClearFormAnalyzer rawTextItems (PDF-point coords).
   */
  function tesseractWordsToPdfItems(data, pageHeight, scale) {
    const out = [];
    const words = (data && Array.isArray(data.words)) ? data.words : [];
    for (const word of words) {
      const raw = String(word.text || '').replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      const conf = typeof word.confidence === 'number' ? word.confidence : 50;
      // Drop low-confidence speckles (isolated punctuation/noise)
      if (conf < 22 && raw.length <= 2 && !/^[☐□○◯()\[\]_0-9$%]+$/.test(raw)) continue;
      if (!word.bbox) continue;

      const x0 = word.bbox.x0 / scale;
      const x1 = word.bbox.x1 / scale;
      const y0 = word.bbox.y0 / scale;
      const y1 = word.bbox.y1 / scale;
      const width = Math.max(1, x1 - x0);
      const height = Math.max(6, y1 - y0);
      // Compensate for descender letters (g, j, p, q, y) so words like "Signature:" stay on the same baseline as "Date:"
      const hasDescender = /[gjpqy]/.test(raw);
      const y = (pageHeight - y1) + (hasDescender ? height * 0.16 : 0);
      const fontSize = Math.max(8, Math.min(34, height * (hasDescender ? 0.78 : 0.9)));

      out.push({
        str: raw,
        x: x0,
        y,
        width,
        height,
        fontSize,
        fontName: 'OCR',
        isBold: fontSize >= 14.5
      });
    }
    return out;
  }

  /**
   * Runs private on-device OCR across the requested pageIndices of a PDF ArrayBuffer.
   * Returns { ocrPages: { [pageIndex]: rawTextItems[] }, ocrLines: { [pageIndex]: vectorLines[] }, cancelled: boolean }.
   */
  async function recognizePdfPages(arrayBuffer, pageIndices, onProgress, isCancelledFn) {
    const ocrPages = {};
    const ocrLines = {};
    const isCancelled = typeof isCancelledFn === 'function' ? isCancelledFn : () => false;

    const bytes = new Uint8Array(arrayBuffer.slice(0));
    const loadingTask = window.pdfjsLib.getDocument({
      data: bytes,
      useSystemFonts: true,
      isEvalSupported: false
    });
    const pdfDoc = await loadingTask.promise;

    const targetIndices = Array.isArray(pageIndices) && pageIndices.length
      ? pageIndices
      : Array.from({ length: pdfDoc.numPages }, (_, i) => i);

    try {
      let currentIdxPos = 0;
      const worker = await ensureWorker((info) => {
        if (typeof onProgress !== 'function') return;
        if (info.stage === 'loading') {
          onProgress({ message: info.message, percent: info.percent || 10 });
        } else if (info.stage === 'recognizing') {
          const basePct = 15 + (currentIdxPos / Math.max(1, targetIndices.length)) * 82;
          const stepPct = (1 / Math.max(1, targetIndices.length)) * 82 * (info.progress || 0);
          const pct = Math.min(98, Math.round(basePct + stepPct));
          const pageNum = targetIndices[currentIdxPos] + 1;
          onProgress({
            message: `Reading scanned page ${currentIdxPos + 1} of ${targetIndices.length} (Page ${pageNum}) privately on your device... ${pct}%`,
            percent: pct
          });
        }
      });

      for (let i = 0; i < targetIndices.length; i++) {
        if (isCancelled()) return { ocrPages, ocrLines, cancelled: true };
        currentIdxPos = i;
        const pageIndex = targetIndices[i];
        const pageNum = pageIndex + 1;
        if (pageNum < 1 || pageNum > pdfDoc.numPages) continue;

        if (typeof onProgress === 'function') {
          const pct = Math.min(95, Math.round(15 + (i / Math.max(1, targetIndices.length)) * 80));
          onProgress({
            message: `Preparing page ${i + 1} of ${targetIndices.length} (Page ${pageNum}) for private on-device OCR...`,
            percent: pct
          });
        }

        const pdfPage = await pdfDoc.getPage(pageNum);
        const baseViewport = pdfPage.getViewport({ scale: 1.0 });
        // Render at ~2.0x (approx 144-160 DPI), capped at 2400px max side for fast, sharp local OCR
        const maxSide = Math.max(baseViewport.width, baseViewport.height);
        const scale = Math.min(2.1, Math.max(1.2, 2200 / Math.max(1, maxSide)));
        const renderViewport = pdfPage.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(renderViewport.width);
        canvas.height = Math.round(renderViewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await pdfPage.render({ canvasContext: ctx, viewport: renderViewport }).promise;
        if (isCancelled()) return { ocrPages, ocrLines, cancelled: true };

        const preCanvas = createPreprocessedCanvas(canvas);
        const detectedLines = detectHorizontalLinesFromCanvas(preCanvas, baseViewport.width, baseViewport.height, scale);
        const result = await worker.recognize(preCanvas);
        if (isCancelled()) return { ocrPages, ocrLines, cancelled: true };

        ocrPages[pageIndex] = tesseractWordsToPdfItems(result && result.data, baseViewport.height, scale);
        ocrLines[pageIndex] = detectedLines;

        // Release canvas memory promptly on mobile devices
        canvas.width = 1;
        canvas.height = 1;
        preCanvas.width = 1;
        preCanvas.height = 1;
      }

      if (typeof onProgress === 'function') {
        onProgress({ message: 'Finishing layout and form field detection...', percent: 99 });
      }
      return { ocrPages, ocrLines, cancelled: false };
    } finally {
      activeProgressCb = null;
      try { await pdfDoc.destroy(); } catch (_) {}
      try { bytes.fill(0); } catch (_) {}
    }
  }

  /**
   * Converts 1 or more local image files (.jpg, .png, .webp) into a clean PDF ArrayBuffer
   * entirely inside the browser via pdf-lib (zero uploads).
   */
  async function imagesToPdfBuffer(imageFiles) {
    const files = Array.from(imageFiles || []);
    if (!files.length) throw new Error('No image files selected.');
    if (files.length > 20) throw new Error('Please open up to 20 photos at a time so your browser stays fast.');

    const pdfDoc = await window.PDFLib.PDFDocument.create();

    for (const file of files) {
      const bitmapOrImg = await loadImageForCanvas(file);
      try {
        const natW = bitmapOrImg.width || bitmapOrImg.naturalWidth;
        const natH = bitmapOrImg.height || bitmapOrImg.naturalHeight;
        if (!natW || !natH) throw new Error('Could not read image dimensions for "' + file.name + '".');
        if (natW * natH > 64000000) throw new Error('"' + file.name + '" exceeds the 64-megapixel safety limit. Please use a standard photo.');

        // Cap extreme camera resolutions to ~2200px max edge for crisp PDF & fast OCR
        const maxDim = Math.max(natW, natH);
        const resizeScale = maxDim > 2200 ? 2200 / maxDim : 1;
        const outW = Math.round(natW * resizeScale);
        const outH = Math.round(natH * resizeScale);

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
        ctx.drawImage(bitmapOrImg, 0, 0, outW, outH);

        const jpegBlob = await new Promise((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not convert image to PDF page.'))), 'image/jpeg', 0.9);
        });
        const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
        const embedded = await pdfDoc.embedJpg(jpegBytes);

        // Fit onto standard Letter width (612pt) while preserving exact aspect ratio
        const pageW = 612;
        const pageH = Math.max(200, Math.min(1100, Math.round((outH / outW) * pageW)));
        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });

        canvas.width = 1;
        canvas.height = 1;
      } finally {
        if (typeof bitmapOrImg.close === 'function') {
          try { bitmapOrImg.close(); } catch (_) {}
        }
      }
    }

    const pdfBytes = await pdfDoc.save();
    const firstBase = (files[0].name || 'scanned-photo').replace(/\.[^.]+$/, '');
    const outName = files.length === 1
      ? `${firstBase}.pdf`
      : `${firstBase}-and-${files.length - 1}-more.pdf`;

    return {
      buffer: pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength),
      fileName: outName
    };
  }

  function loadImageForCanvas(file) {
    if (typeof window.createImageBitmap === 'function') {
      return window.createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => loadHtmlImage(file));
    }
    return loadHtmlImage(file);
  }

  function loadHtmlImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Unable to open image "' + file.name + '". Please use JPG, PNG, or WebP.'));
      };
      img.src = url;
    });
  }

  return {
    recognizePdfPages,
    imagesToPdfBuffer,
    terminateWorker
  };
})();
