/* ==========================================================================
   ClearForm — Private Client-Side PDF Writer
   Populates both AcroForm fields (including unchecking/clearing, OptionList,
   and Signature rects) and flat blank-line / checkbox / drawn-box fields
   cleanly back onto the original PDF bytes using pdf-lib.
   ========================================================================== */

window.ClearFormWriter = (function () {
  'use strict';

  function sanitizeWinAnsi(text, preserveNewlines) {
    let s = String(text || '')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/\u00A0/g, ' ');
    if (preserveNewlines) {
      s = s.replace(/\r\n/g, '\n').replace(/[^\x0A\x20-\x7E\xA0-\xFF\u20AC]/g, ' ');
    } else {
      s = s.replace(/[^\x20-\x7E\xA0-\xFF\u20AC]/g, ' ');
    }
    return s;
  }

  /**
   * Generates a filled PDF Uint8Array from the original ArrayBuffer and analyzed model.
   */
  async function writeFilledPdf(originalArrayBuffer, docModel) {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const pdfDoc = await PDFDocument.load(new Uint8Array(originalArrayBuffer.slice(0)), {
      ignoreEncryption: true
    });

    const pages = pdfDoc.getPages();
    const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const sigFont = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

    let form = null;
    try {
      form = pdfDoc.getForm();
    } catch (_) {
      form = null;
    }

    const inkColor = rgb(0.05, 0.12, 0.32);

    // Strip active PDF actions/scripts (/OpenAction, /AA, /Names->/JavaScript) for safety on Save & Print
    try {
      const { PDFName, PDFDict } = window.PDFLib;
      if (pdfDoc.catalog) {
        pdfDoc.catalog.delete(PDFName.of('OpenAction'));
        pdfDoc.catalog.delete(PDFName.of('AA'));
        const names = pdfDoc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
        if (names) names.delete(PDFName.of('JavaScript'));
      }
      pages.forEach(p => {
        try { p.node.delete(PDFName.of('AA')); } catch (_) {}
      });
    } catch (_) {}

    const dirtyAcroNames = new Set();

    for (const field of docModel.fields) {
      const isDrawSigMode = field.fieldType === 'signature' && field.signatureMode === 'draw';
      const hasDrawnSig = isDrawSigMode && Boolean(field.signatureDataUrl);
      // In Draw mode, ignore any stale typed signature text!
      const val = isDrawSigMode ? '' : field.value;
      const isEmpty = (val === '' || val === null || val === undefined || val === false);

      if (field.source === 'acroform' && form) {
        const changed = val !== field.initialValue || hasDrawnSig;
        if (isEmpty && !changed) continue;
        await fillAcroField(pdfDoc, form, pages, field, val, hasDrawnSig, regularFont, sigFont, inkColor);
        if (!hasDrawnSig && field.acroSubtype !== 'signature') dirtyAcroNames.add(field.acroName);
      } else {
        if (isEmpty && !hasDrawnSig) continue;
        await fillFlatField(pdfDoc, pages, field, val, hasDrawnSig, regularFont, boldFont, sigFont, inkColor);
      }
    }

    if (form && dirtyAcroNames.size > 0) {
      for (const name of dirtyAcroNames) {
        try {
          const f = form.getField(name);
          if (f && typeof f.defaultUpdateAppearances === 'function') {
            f.defaultUpdateAppearances(regularFont);
          }
        } catch (_) {}
      }
    }

    return await pdfDoc.save({ updateFieldAppearances: false });
  }

  async function fillAcroField(pdfDoc, form, pages, field, val, hasDrawnSig, regularFont, sigFont, inkColor) {
    // Drawn signature or PDFSignature (/FT /Sig) field -> remove opaque widget overlay first, then stamp cleanly
    if ((hasDrawnSig || field.acroSubtype === 'signature') && field.rect) {
      try {
        const existing = form.getField(field.acroName);
        if (existing) form.removeField(existing);
      } catch (_) {}
      const page = pages[field.pageIndex];
      if (page) {
        if (hasDrawnSig) {
          await drawSignatureImage(pdfDoc, page, field.signatureDataUrl, field.rect.x, field.rect.y, field.rect.width, Math.max(field.rect.height, 26));
        } else if (typeof val === 'string' && val.trim()) {
          drawFittedText(page, val.trim(), field.rect.x + 3, field.rect.y + 4, Math.max(20, field.rect.width - 6), 13, sigFont, inkColor, false);
        }
      }
      return;
    }

    try {
      if (field.fieldType === 'checkbox') {
        const cb = form.getCheckBox(field.acroName);
        if (val) cb.check();
        else cb.uncheck();
      } else if (field.fieldType === 'radio') {
        const rg = form.getRadioGroup(field.acroName);
        if (val) rg.select(String(val));
        else rg.clear();
      } else if (field.fieldType === 'select') {
        const ctrl = field.acroSubtype === 'optionlist'
          ? form.getOptionList(field.acroName)
          : form.getDropdown(field.acroName);
        if (val) ctrl.select(String(val));
        else ctrl.clear();
      } else {
        const tf = form.getTextField(field.acroName);
        let safe = sanitizeWinAnsi(val, field.fieldType === 'textarea');
        const maxLen = field.maxLength || (typeof tf.getMaxLength === 'function' ? tf.getMaxLength() : null);
        if (maxLen && safe.length > maxLen) {
          // Try stripping formatting punctuation (e.g. phone/date/zip) first before truncating
          const compact = safe.replace(/[\s()\-/]/g, '');
          safe = compact.length <= maxLen ? compact : safe.slice(0, maxLen);
        }
        tf.setText(safe);
      }
    } catch (err) {
      // Fallback: draw text directly inside the field rectangle using regular font (or sigFont for signatures)
      const page = pages[field.pageIndex];
      if (page && field.rect && typeof val === 'string' && val.trim()) {
        const fallbackFont = field.fieldType === 'signature' ? sigFont : regularFont;
        drawFittedText(page, val, field.rect.x + 2, field.rect.y + 3, Math.max(20, field.rect.width - 4), 11, fallbackFont, inkColor, false);
      }
    }
  }

  async function fillFlatField(pdfDoc, pages, field, val, hasDrawnSig, regularFont, boldFont, sigFont, inkColor) {
    const page = pages[field.pageIndex];
    if (!page) return;

    // 1. Flat Checkbox (drawn square or [ ] / ☐ symbol)
    if (field.fieldType === 'checkbox' && val === true) {
      const seg = (field.segments || [])[0];
      if (seg) {
        const xCenter = seg.x + Math.max(1.5, (seg.width - 7.5) / 2);
        const yPos = seg.y + (seg.height ? Math.max(1.5, (seg.height - 9) / 2) : 1.5);
        page.drawText('X', {
          x: xCenter,
          y: yPos,
          size: 11,
          font: boldFont,
          color: inkColor
        });
      }
      return;
    }

    // 2. Radio choice row (e.g. "Credit____ Debit____ Health Savings____" or "[ ] Yes  [ ] No")
    if (field.fieldType === 'radio' && field.options && field.options.length) {
      const chosen = field.options.find(o => o.value === val);
      if (chosen && chosen.segment) {
        const seg = chosen.segment;
        const xCenter = seg.x + Math.max(1.5, (seg.width - 8) / 2);
        const yPos = seg.y + (seg.height ? Math.max(1.5, (seg.height - 9) / 2) : 2);
        page.drawText('X', {
          x: xCenter,
          y: yPos,
          size: 11.5,
          font: boldFont,
          color: inkColor
        });
      }
      return;
    }

    const segs = field.segments || [];
    if (!segs.length) return;

    // 3. Drawn signature PNG
    if (hasDrawnSig) {
      const seg = segs[0];
      await drawSignatureImage(pdfDoc, page, field.signatureDataUrl, seg.x, seg.y + 1, seg.width, 28);
      return;
    }

    const textStr = String(val).trim();
    if (!textStr) return;

    // 4. Split date segments (e.g. Birth Date: ___/___/____) — handles partial dates cleanly too!
    if (field.sepType === 'date-split' && segs.length >= 2) {
      const parts = textStr.split(/[\/\-]/).map(s => s.trim()).filter(Boolean);
      const count = Math.min(parts.length, segs.length);
      for (let i = 0; i < count; i++) {
        const seg = segs[i];
        const fontSize = Math.min(11, Math.max(8, (seg.fontSize || 11) - 0.5));
        drawFittedText(page, parts[i], seg.x + 2, seg.y + 2.5, Math.max(12, seg.width - 4), fontSize, regularFont, inkColor, true);
      }
      return;
    }

    // 5. Dot-split code segments (e.g. 1.____.____)
    if (field.sepType === 'dot-split' && segs.length === 2 && textStr.includes('.')) {
      const parts = textStr.split('.');
      for (let i = 0; i < 2; i++) {
        const seg = segs[i];
        drawFittedText(page, (parts[i] || '').trim(), seg.x + 2, seg.y + 2.5, Math.max(12, seg.width - 4), 10, regularFont, inkColor, true);
      }
      return;
    }

    // 6. Standard single-line text or typed signature
    const seg = segs[0];
    const isSig = field.fieldType === 'signature';
    const font = isSig ? sigFont : regularFont;
    const baseSize = isSig ? Math.min(14, (seg.fontSize || 11) + 2.5) : Math.min(11, Math.max(9, (seg.fontSize || 11) - 0.5));
    const yOffset = isSig ? 3.2 : 2.5;

    drawFittedText(page, textStr, seg.x + 3, seg.y + yOffset, Math.max(20, seg.width - 6), baseSize, font, inkColor, false);
  }

  function drawFittedText(page, text, x, y, maxWidth, baseFontSize, font, color, centerText) {
    const safeText = sanitizeWinAnsi(text, false);
    let size = baseFontSize;
    let width = font.widthOfTextAtSize(safeText, size);

    while (width > maxWidth && size > 6.5) {
      size -= 0.5;
      width = font.widthOfTextAtSize(safeText, size);
    }

    let drawX = x;
    if (centerText && width < maxWidth) {
      drawX = x + (maxWidth - width) / 2;
    }

    page.drawText(safeText, {
      x: drawX,
      y,
      size,
      font,
      color
    });
  }

  async function drawSignatureImage(pdfDoc, page, dataUrl, x, y, maxWidth, maxHeight) {
    try {
      const base64 = dataUrl.split(',')[1];
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

      const png = await pdfDoc.embedPng(bytes);
      const dims = png.scale(1);
      const availW = Math.max(12, maxWidth - 8);
      const availH = Math.max(12, maxHeight - 2);
      const scale = Math.min(availW / dims.width, availH / dims.height);
      const drawW = dims.width * scale;
      const drawH = dims.height * scale;

      page.drawImage(png, {
        x: x + 4,
        y: y + 1,
        width: drawW,
        height: drawH
      });
    } catch (_) {}
  }

  return {
    writeFilledPdf
  };
})();
