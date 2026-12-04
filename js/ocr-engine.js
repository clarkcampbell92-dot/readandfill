/* ==========================================================================
   Read & Fill — 100% Private On-Device OCR & Paper-Photo Engine (v17)
   - Uses self-hosted Tesseract.js WebAssembly in /vendor/ocr/ (zero external CDNs).
   - Main page keeps Content-Security-Policy connect-src 'none' via workerBlobURL: false.
   - cacheMethod: 'none' keeps IndexedDB empty; sw.js caches /vendor/ocr/* in readandfill-ocr-v1.
   - Converts phone photos (.jpg/.png/.webp) into proportional local PDFs via pdf-lib.
   - Uses PDF.js renderViewport.convertToPdfPoint() so rotated/cropped scans map cleanly.
   ========================================================================== */

window.ReadAndFillOcr = (function () {
  'use strict';

  let tesseractLoadPromise = null;
  let activeWorker = null;
  let activeWorkerPromise = null;
  let currentJobId = 0;
  let activeProgressJobId = 0;
  let activeProgressCb = null;
  const cancelWaiters = new Set();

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

  async function ensureWorker(jobId, onProgress) {
    activeProgressJobId = jobId;
    activeProgressCb = typeof onProgress === 'function' ? onProgress : null;
    if (activeWorker) return activeWorker;
    if (activeWorkerPromise) return activeWorkerPromise;

    if (activeProgressCb) activeProgressCb({ stage: 'loading', message: 'Loading private on-device OCR engine (first time only)...', percent: 5 });
    const Tesseract = await loadTesseractScript();
    if (jobId !== currentJobId) return null;

    const base = new URL('vendor/ocr/', window.location.href).href.replace(/\/$/, '');
    const bootPromise = Tesseract.createWorker('eng', 1, {
      workerPath: base + '/worker.min.js',
      corePath: base,
      langPath: base,
      workerBlobURL: false,
      cacheMethod: 'none',
      gzip: true,
      logger: (m) => {
        if (!activeProgressCb || activeProgressJobId !== currentJobId || !m) return;
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          activeProgressCb({ stage: 'recognizing', progress: m.progress });
        } else if (m.status === 'loading language traineddata' || m.status === 'initializing api') {
          activeProgressCb({ stage: 'loading', message: 'Preparing on-device English reading model...', percent: 15 });
        }
      }
    });

    activeWorkerPromise = bootPromise;
    try {
      const worker = await bootPromise;
      if (activeWorkerPromise === bootPromise) activeWorkerPromise = null;
      if (jobId !== currentJobId) {
        try { await worker.terminate(); } catch (_) {}
        return null;
      }
      activeWorker = worker;
      return worker;
    } catch (err) {
      if (activeWorkerPromise === bootPromise) activeWorkerPromise = null;
      throw err;
    }
  }

  async function terminateWorker() {
    currentJobId += 1;
    activeProgressCb = null;
    activeProgressJobId = 0;

    // Immediately unblock any pending recognize() Promise.race callers
    cancelWaiters.forEach(fn => { try { fn(); } catch (_) {} });
    cancelWaiters.clear();

    const w = activeWorker;
    activeWorker = null;
    const pendingBoot = activeWorkerPromise;
    activeWorkerPromise = null;

    if (w) {
      try { await w.terminate(); } catch (_) {}
    }
    if (pendingBoot) {
      pendingBoot.then(booted => {
        if (booted && booted !== activeWorker) {
          try { booted.terminate(); } catch (_) {}
        }
      }).catch(() => {});
    }
  }

  function raceWithCancel(promise, isCancelled) {
    if (isCancelled()) return Promise.resolve({ __cancelled: true });
    return new Promise((resolve, reject) => {
      let settled = false;
      const onCancel = () => {
        if (settled) return;
        settled = true;
        cancelWaiters.delete(onCancel);
        resolve({ __cancelled: true });
      };
      cancelWaiters.add(onCancel);
      promise.then(
        val => {
          if (settled) return;
          settled = true;
          cancelWaiters.delete(onCancel);
          resolve(val);
        },
        err => {
          if (settled) return;
          settled = true;
          cancelWaiters.delete(onCancel);
          if (isCancelled()) resolve({ __cancelled: true });
          else reject(err);
        }
      );
    });
  }

  /**
   * Detects crisp horizontal dark fill-in lines on a scanned page canvas
   * and converts them to PDF-point coordinates via renderViewport.convertToPdfPoint().
   */
  function detectHorizontalLinesFromCanvas(canvas, renderViewport, scale) {
    const w = canvas.width;
    const h = canvas.height;
    if (!w || !h) return [];

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const minRunPx = Math.max(40, Math.round(42 * scale));
    const maxRunPx = Math.round(w * 0.92);
    const rawRuns = [];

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
      if (m.thickness > 10) continue;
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

      const midY = (m.firstY + m.lastY) / 2;
      const [px0, py0] = renderViewport.convertToPdfPoint(m.x0, midY);
      const [px1, py1] = renderViewport.convertToPdfPoint(m.x1, midY);
      // Only treat as horizontal PDF-space rule when line stays horizontal after un-rotation
      if (Math.abs(py1 - py0) <= 4) {
        const pdfX = Math.min(px0, px1);
        const pdfW = Math.abs(px1 - px0);
        const pdfY = (py0 + py1) / 2;
        if (pdfW >= 35) {
          lines.push({ x: pdfX, y: pdfY, width: pdfW, isOcrLine: true });
        }
      }
    }
    return lines;
  }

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
   * Converts Tesseract word boxes into ClearFormAnalyzer rawTextItems using
   * renderViewport.convertToPdfPoint() so rotated/cropped scans map cleanly.
   */
  function tesseractWordsToPdfItems(data, renderViewport) {
    const out = [];
    const words = (data && Array.isArray(data.words)) ? data.words : [];
    for (const word of words) {
      const raw = String(word.text || '').replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      const conf = typeof word.confidence === 'number' ? word.confidence : 50;
      if (conf < 22 && raw.length <= 2 && !/^[☐□○◯()\[\]_0-9$%]+$/.test(raw)) continue;
      if (!word.bbox) continue;

      const [p0x, p0y] = renderViewport.convertToPdfPoint(word.bbox.x0, word.bbox.y0);
      const [p1x, p1y] = renderViewport.convertToPdfPoint(word.bbox.x1, word.bbox.y1);
      const minX = Math.min(p0x, p1x);
      const maxX = Math.max(p0x, p1x);
      const minY = Math.min(p0y, p1y);
      const maxY = Math.max(p0y, p1y);

      const width = Math.max(1, maxX - minX);
      const height = Math.max(6, maxY - minY);
      const hasDescender = /[gjpqy]/.test(raw);
      const y = minY + (hasDescender ? height * 0.16 : 0);
      const fontSize = Math.max(8, Math.min(34, height * (hasDescender ? 0.78 : 0.9)));

      out.push({
        str: raw,
        x: minX,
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
   */
  async function recognizePdfPages(arrayBuffer, pageIndices, onProgress, isCancelledFn) {
    currentJobId += 1;
    const myJobId = currentJobId;
    const ocrPages = {};
    const ocrLines = {};
    const isCancelled = () => (myJobId !== currentJobId) || (typeof isCancelledFn === 'function' && isCancelledFn());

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
      const worker = await ensureWorker(myJobId, (info) => {
        if (isCancelled() || typeof onProgress !== 'function') return;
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

      if (!worker || isCancelled()) return { ocrPages, ocrLines, cancelled: true };

      for (let i = 0; i < targetIndices.length; i++) {
        if (isCancelled()) return { ocrPages, ocrLines, cancelled: true };
        currentIdxPos = i;
        const pageIndex = targetIndices[i];
        const pageNum = pageIndex + 1;
        if (pageNum < 1 || pageNum > pdfDoc.numPages) continue;

        if (typeof onProgress === 'function') {
          const pct = Math.min(95, Math.round(15 + (i / Math.max(1, targetIndices.length)) * 80));
          onProgress({
            stage: 'page-start',
            pageIndex: i + 1,
            totalPages: targetIndices.length,
            pageNum,
            message: `Reading scanned page ${i + 1} of ${targetIndices.length} (Page ${pageNum}) privately on your device...`,
            percent: pct
          });
        }

        const pdfPage = await pdfDoc.getPage(pageNum);
        const baseViewport = pdfPage.getViewport({ scale: 1.0 });
        // Strictly cap maximum canvas dimension to <= 2200px to protect mobile RAM even on giant pages
        const maxSide = Math.max(baseViewport.width, baseViewport.height);
        const scale = Math.min(2.1, 2200 / Math.max(1, maxSide));
        const renderViewport = pdfPage.getViewport({ scale });

        const canvas = document.createElement('canvas');
        let preCanvas = null;
        try {
          canvas.width = Math.round(renderViewport.width);
          canvas.height = Math.round(renderViewport.height);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await pdfPage.render({ canvasContext: ctx, viewport: renderViewport }).promise;
          if (isCancelled()) return { ocrPages, ocrLines, cancelled: true };

          preCanvas = createPreprocessedCanvas(canvas);
          const detectedLines = detectHorizontalLinesFromCanvas(preCanvas, renderViewport, scale);
          const result = await raceWithCancel(worker.recognize(preCanvas), isCancelled);
          if (!result || result.__cancelled || isCancelled()) {
            return { ocrPages, ocrLines, cancelled: true };
          }

          ocrPages[pageIndex] = tesseractWordsToPdfItems(result.data, renderViewport);
          ocrLines[pageIndex] = detectedLines;
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          if (preCanvas) {
            preCanvas.width = 0;
            preCanvas.height = 0;
          }
        }
      }

      if (typeof onProgress === 'function') {
        onProgress({ message: 'Finishing layout and form field detection...', percent: 99 });
      }
      return { ocrPages, ocrLines, cancelled: false };
    } finally {
      if (activeProgressJobId === myJobId) {
        activeProgressCb = null;
        activeProgressJobId = 0;
      }
      try { await pdfDoc.destroy(); } catch (_) {}
      try { bytes.fill(0); } catch (_) {}
    }
  }

  /**
   * Converts 1 or more local image files (.jpg, .png, .webp) into a proportional PDF ArrayBuffer
   * entirely inside the browser via pdf-lib (zero uploads).
   */
  async function imagesToPdfBuffer(imageFiles) {
    const files = Array.from(imageFiles || []);
    if (!files.length) throw new Error('No image files selected.');
    if (files.length > 20) throw new Error('Please open up to 20 photos at a time so your browser stays fast.');

    const pdfDoc = await window.PDFLib.PDFDocument.create();

    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) {
        throw new Error('"' + file.name + '" is larger than 25 MB. Please choose a smaller photo.');
      }
      const bitmapOrImg = await loadImageForCanvas(file);
      const canvas = document.createElement('canvas');
      try {
        const natW = bitmapOrImg.width || bitmapOrImg.naturalWidth;
        const natH = bitmapOrImg.height || bitmapOrImg.naturalHeight;
        if (!natW || !natH) throw new Error('Could not read image dimensions for "' + file.name + '".');
        if (natW * natH > 64000000) throw new Error('"' + file.name + '" exceeds the 64-megapixel safety limit. Please use a standard photo.');

        const maxDim = Math.max(natW, natH);
        const resizeScale = maxDim > 2200 ? 2200 / maxDim : 1;
        const outW = Math.round(natW * resizeScale);
        const outH = Math.round(natH * resizeScale);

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

        // Preserve exact aspect ratio (including tall receipts!) within max 1100pt height
        let pageW = 612;
        let pageH = Math.max(200, Math.round((outH / outW) * pageW));
        if (pageH > 1100) {
          pageW = Math.max(200, Math.round(pageW * (1100 / pageH)));
          pageH = 1100;
        }
        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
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
      return window.createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: 2200 })
        .catch(() => window.createImageBitmap(file, { imageOrientation: 'from-image' }))
        .catch(() => loadHtmlImage(file));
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

  async function isOcrCachedOffline() {
    if (!('caches' in window)) return false;
    try {
      const cache = await caches.open('readandfill-ocr-v1');
      const keys = await cache.keys();
      const hasModel = keys.some(r => r.url.includes('/vendor/ocr/eng.traineddata.gz'));
      const hasCore = keys.some(r => r.url.includes('/vendor/ocr/tesseract-core-'));
      return hasModel && hasCore;
    } catch (_) {
      return false;
    }
  }

  return {
    recognizePdfPages,
    imagesToPdfBuffer,
    terminateWorker,
    isOcrCachedOffline
  };
})();
