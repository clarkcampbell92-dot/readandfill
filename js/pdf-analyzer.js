/* ==========================================================================
   ClearForm — Smart Client-Side PDF Analyzer & Field Detector
   Handles:
     1. Interactive AcroForm PDFs (text, checkbox, radio, dropdown)
     2. Flat Text / Blank-Line PDFs (underscores, vector rules, split dates,
        inline choices, and labels placed below signature/date lines)
     3. Readable paragraphs, bullet lists, and section headings in logical order
     4. Local pertinent-info extraction (contacts, fees, deadlines, alerts)
   100% client-side — zero data ever leaves the browser.
   ========================================================================== */

window.ClearFormAnalyzer = (function () {
  'use strict';

  const STRICT_CHOICE_KEYWORDS = new Set([
    'credit', 'debit', 'health savings', 'hsa', 'fsa', 'checking', 'savings',
    'yes', 'no', 'male', 'female', 'non-binary', 'other',
    'single', 'married', 'divorced', 'widowed', 'separated',
    'self', 'spouse', 'child', 'dependent', 'parent',
    'visa', 'mastercard', 'amex', 'discover', 'cash', 'check'
  ]);

  const SHORT_ONLY_CHOICE_KEYWORDS = new Set([
    'home', 'cell', 'mobile', 'work', 'email', 'mail', 'phone', 'text'
  ]);

  const OFFICE_USE_PATTERNS = [
    /\btherapist'?s?\s+signature\b/i,
    /\bprovider'?s?\s+signature\b/i,
    /\bclinician'?s?\s+signature\b/i,
    /\bstaff\s+signature\b/i,
    /\bdiagnosis\s+code/i,
    /\bicd[\s-]?10\b/i,
    /\boffice\s+use\s+only\b/i,
    /\bfor\s+office\s+use\b/i,
    /\bfor\s+internal\s+use\b/i,
    /\bintake\s+coordinator\b/i,
    /\breceived\s+by\b/i,
    /\bverified\s+by\b/i
  ];

  const OPTIONAL_SECTION_PATTERNS = [
    /if\s+different/i,
    /if\s+applicable/i,
    /secondary\s+insurance/i,
    /guardian/i,
    /responsible\s+party/i,
    /optional/i,
    /credit\s+card/i
  ];

  /**
   * Main entry point: analyzes raw PDF ArrayBuffer entirely in memory.
   * Optional `options`: { ocrPages: { [pageIndex]: rawTextItems[] }, ocrLines: { [pageIndex]: vectorLines[] } }
   */
  async function analyzePdf(arrayBuffer, fileName, options) {
    const ocrPages = (options && options.ocrPages) || null;
    const ocrLines = (options && options.ocrLines) || null;
    let usedOcr = false;
    const scannedPageIndices = [];
    const bytesForPdfLib = new Uint8Array(arrayBuffer.slice(0));
    const bytesForPdfJs = new Uint8Array(arrayBuffer.slice(0));

    // Load with pdf-lib (to inspect AcroForms, XFA, & detect encryption)
    let pdfLibDoc = null;
    let acroFieldsRaw = [];
    let isEncrypted = false;
    let hasXfa = false;
    try {
      pdfLibDoc = await window.PDFLib.PDFDocument.load(bytesForPdfLib, {
        ignoreEncryption: true
      });
      isEncrypted = Boolean(pdfLibDoc.isEncrypted);
      try {
        const { PDFName, PDFDict } = window.PDFLib;
        const acroDict = pdfLibDoc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
        if (acroDict && acroDict.has(PDFName.of('XFA'))) hasXfa = true;
      } catch (_) {}
      try {
        const form = pdfLibDoc.getForm();
        acroFieldsRaw = form.getFields();
      } catch (_) {
        acroFieldsRaw = [];
      }
    } catch (err) {
      throw new Error('Could not open this PDF file. It may be corrupted or strongly password-protected.');
    } finally {
      try { bytesForPdfLib.fill(0); } catch (_) {}
    }

    // Load with PDF.js (using fake/in-page worker if loaded via file://)
    let pdfJsDoc;
    try {
      const loadingTask = window.pdfjsLib.getDocument({
        data: bytesForPdfJs,
        useSystemFonts: true,
        isEvalSupported: false
      });
      pdfJsDoc = await loadingTask.promise;
    } catch (err) {
      if (err && (err.name === 'PasswordException' || /password/i.test(err.message || ''))) {
        throw new Error('This PDF is password-protected. Please unlock or print-to-PDF an unlocked copy first, then open it here.');
      }
      throw new Error('Could not read this PDF file. Please verify it is a valid, uncorrupted PDF.');
    }
    const numPages = pdfJsDoc.numPages;

    // Extract AcroForm metadata mapped by page
    const acroMeta = extractAcroFormMetadata(pdfLibDoc, acroFieldsRaw);
    const acroByPage = acroMeta.byPage;
    const hasSignedSignature = acroMeta.hasSignedSignature;
    const hasAcroForms = acroFieldsRaw.length > 0 && Object.values(acroByPage).some(arr => arr.some(f => !f.isReadOnly));

    const pages = [];
    const allItems = []; // ordered stream of { kind: 'page-start' | 'heading' | 'reading' | 'field', ... }
    const allPageTexts = [];
    let totalTextChars = 0;
    let totalFlatFields = 0;
    let totalAcroFields = 0;
    let fieldCounter = 0;

    try {
      for (let pageIndex = 0; pageIndex < numPages; pageIndex++) {
        const pageNum = pageIndex + 1;
        const pdfPage = await pdfJsDoc.getPage(pageNum);
        const viewport = pdfPage.getViewport({ scale: 1.0 });
        const pageWidth = viewport.width;
        const pageHeight = viewport.height;

        const textContent = await pdfPage.getTextContent();
        const vectorShapes = await extractVectorShapes(pdfPage);
        const vectorLines = vectorShapes.lines;
        const vectorBoxes = vectorShapes.boxes;
        const vectorCheckboxes = vectorShapes.checkboxes;

        let rawTextItems = normalizeTextItems(textContent);
        const nativeCharCount = rawTextItems.map(t => t.str).join(' ').replace(/\s+/g, '').length;
        const pageAcroFields = acroByPage[pageIndex] || [];
        const hasEditableAcroOnPage = pageAcroFields.some(f => !f.isReadOnly);

        if (nativeCharCount < 15 && !hasEditableAcroOnPage && pageAcroFields.length === 0) {
          if (ocrPages && Array.isArray(ocrPages[pageIndex]) && ocrPages[pageIndex].length > 0) {
            rawTextItems = ocrPages[pageIndex];
            usedOcr = true;
            if (ocrLines && Array.isArray(ocrLines[pageIndex]) && ocrLines[pageIndex].length > 0) {
              ocrLines[pageIndex].forEach(l => vectorLines.push(l));
            }
          } else {
            scannedPageIndices.push(pageIndex);
          }
        }

        const pagePlainText = rawTextItems.map(t => t.str).join(' ');
        totalTextChars += pagePlainText.replace(/\s+/g, '').length;

        const rows = groupItemsIntoRows(rawTextItems, pageWidth);
        const filteredVectorLines = filterTextUnderlines(vectorLines, rows, pageWidth);

        let pageFlow = [];

        if (pageAcroFields.length > 0) {
          // Resolve human labels for AcroForm fields using nearby page text if needed
          resolveAcroFieldLabels(pageAcroFields, rows);
          const merged = buildAcroPageFlow(rows, pageAcroFields, pageIndex, pageNum, pageWidth);
          pageFlow = merged.items;
          totalAcroFields += merged.fieldCount;
        } else {
          // Detect flat blank-line, checkbox, and drawn-box fields + preserve headings & readable paragraphs
          const flatResult = buildFlatPageFlow(rows, filteredVectorLines, vectorBoxes, vectorCheckboxes, pageIndex, pageNum, pageWidth);
          pageFlow = flatResult.items;
          totalFlatFields += flatResult.fieldCount;
        }

        // Assign stable IDs to fields & count
        let pageFieldCount = 0;
        let pageClientFieldCount = 0;
        pageFlow.forEach(item => {
          if (item.kind === 'field') {
            fieldCounter += 1;
            item.id = 'field_' + fieldCounter;
            item.fieldIndex = fieldCounter;
            pageFieldCount += 1;
            if (!item.officeUse) pageClientFieldCount += 1;
          }
        });

        const pageTitle = inferPageTitle(pageFlow, pageNum);
        allPageTexts.push({
          pageNum,
          title: pageTitle,
          text: rows.map(r => r.fullText).join('\n'),
          fieldCount: pageFieldCount,
          clientFieldCount: pageClientFieldCount
        });

        pages.push({
          pageIndex,
          pageNum,
          width: pageWidth,
          height: pageHeight,
          title: pageTitle,
          fieldCount: pageFieldCount,
          clientFieldCount: pageClientFieldCount,
          items: pageFlow
        });

        allItems.push({
          kind: 'page-start',
          id: 'page_' + pageNum,
          pageIndex,
          pageNum,
          title: pageTitle,
          fieldCount: pageFieldCount
        });
        pageFlow.forEach(it => allItems.push(it));
      }
    } finally {
      try { await pdfJsDoc.destroy(); } catch (_) {}
    }

    // Determine PDF classification (consistent with per-page scannedPageIndices threshold)
    let pdfType = 'read-only';
    let pdfTypeLabel = 'Readable PDF (No Blank Fields Found)';
    if (scannedPageIndices.length === numPages && totalTextChars < 15 && !hasAcroForms) {
      pdfType = 'scanned';
      pdfTypeLabel = 'Scanned / Image-Only PDF';
    } else if (usedOcr && totalFlatFields > 0) {
      pdfType = 'ocr-form';
      pdfTypeLabel = 'Scanned PDF (Read Privately with On-Device OCR)';
    } else if (usedOcr) {
      pdfType = 'ocr-text';
      pdfTypeLabel = 'Scanned PDF (Read Privately with On-Device OCR)';
    } else if (totalAcroFields > 0 && totalFlatFields > 0) {
      pdfType = 'hybrid';
      pdfTypeLabel = 'Hybrid PDF (Fillable + Blank-Line Fields)';
    } else if (totalAcroFields > 0) {
      pdfType = 'acroform';
      pdfTypeLabel = 'Interactive Fillable PDF';
    } else if (totalFlatFields > 0) {
      pdfType = 'flat-text';
      pdfTypeLabel = 'Blank-Line PDF (Auto-Detected Fields)';
    }

    // Enrich signatures with accurate section context, authorization statements, and "Signature X of Y / Final Signature" labels
    enrichSignaturesAndSections(allItems);

    const keyInfo = extractKeyInfo(allPageTexts, pages);
    const fields = allItems.filter(it => it.kind === 'field');

    return {
      fileName: fileName || 'document.pdf',
      pdfType,
      pdfTypeLabel,
      usedOcr,
      scannedPageIndices,
      isEncrypted,
      hasXfa,
      hasSignedSignature,
      numPages,
      pages,
      items: allItems,
      fields,
      keyInfo,
      hasOfficeUseFields: fields.some(f => f.officeUse)
    };
  }

  /**
   * Ensures every client Signature field has:
   *  - Accurate section context (never falsely inheriting an optional subsection like Secondary Insurance)
   *  - The exact signing/authorization statement attached (from directly before or after on the same page)
   *  - Clear numbering: Signature 1 of N ... Final Signature (N of N)
   */
  function enrichSignaturesAndSections(allItems) {
    const authRegex = /\b(i\s+authorize|by\s+signing|please\s+sign|acknowledge|release\s+of\s+any\s+medical|agree(?:ing)?\s+to\s+keep|terms\s+and\s+prac)/i;

    const getBlockText = (it) => {
      if (!it) return '';
      if (it.kind === 'heading') return it.text || '';
      if (it.kind === 'reading') return it.isList ? (it.bullets || []).join(' ') : (it.paragraphs || []).join(' ');
      return '';
    };

    for (let i = 0; i < allItems.length; i++) {
      const it = allItems[i];
      if (it.kind !== 'field' || it.fieldType !== 'signature' || it.officeUse) continue;

      let statement = '';
      // Look up to 2 items backward on the same page for an authorization statement
      for (let b = i - 1; b >= Math.max(0, i - 3); b--) {
        const prev = allItems[b];
        if (prev.pageNum !== it.pageNum || prev.kind === 'page-start') break;
        const txt = getBlockText(prev);
        if (authRegex.test(txt)) {
          statement = txt;
          break;
        }
      }

      // If none before, look up to 3 items forward on the same page (e.g., Credit Card page disclaimer below Signature)
      if (!statement) {
        for (let f = i + 1; f <= Math.min(allItems.length - 1, i + 4); f++) {
          const nxt = allItems[f];
          if (nxt.pageNum !== it.pageNum || nxt.kind === 'page-start') break;
          const txt = getBlockText(nxt);
          if (authRegex.test(txt)) {
            statement = txt;
            break;
          }
        }
      }

      if (statement) {
        it.signingStatement = statement;
      }

      // Fix section if a required patient authorization signature sat under an optional subsection (e.g. Secondary Insurance)
      if (statement && /patients?\/insured|release\s+of\s+(?:any\s+)?medical|i\s+authorize\s+the\s+release|authorize\s+payment/i.test(statement)) {
        it.section = 'Patient / Client Authorization';
        it.sectionOptional = false;
        // Also update the companion Date field right next to this signature!
        const nextItem = allItems[i + 1];
        if (nextItem && nextItem.kind === 'field' && nextItem.fieldType === 'date' && nextItem.pageNum === it.pageNum && !nextItem.officeUse) {
          nextItem.section = 'Patient / Client Authorization';
          nextItem.sectionOptional = false;
        }
      } else if (statement && /acknowledge|notice\s+of\s+privacy|terms\s+and/i.test(statement)) {
        it.section = 'Privacy Notice Acknowledgement';
        it.sectionOptional = false;
        const nextItem = allItems[i + 1];
        if (nextItem && nextItem.kind === 'field' && nextItem.fieldType === 'date' && nextItem.pageNum === it.pageNum && !nextItem.officeUse) {
          nextItem.section = 'Privacy Notice Acknowledgement';
          nextItem.sectionOptional = false;
        }
      }
    }

    // Number all non-office client signatures so users always know if it's Signature 1 of 3 or Final Signature
    const clientSigs = allItems.filter(it => it.kind === 'field' && it.fieldType === 'signature' && !it.officeUse);
    clientSigs.forEach((sig, idx) => {
      sig.signatureOrder = idx + 1;
      sig.signatureTotal = clientSigs.length;
      sig.isFinalSignature = idx === clientSigs.length - 1;
    });
  }

  /* ------------------------------------------------------------------------
     1. AcroForm Metadata Extraction (via pdf-lib)
     ------------------------------------------------------------------------ */
  function extractAcroFormMetadata(pdfDoc, fields) {
    const byPage = {};
    let hasSignedSignature = false;
    if (!pdfDoc || !fields.length) return { byPage, hasSignedSignature };

    const pdfPages = pdfDoc.getPages();
    const pageRefMap = new Map();
    pdfPages.forEach((p, idx) => {
      if (p.ref) pageRefMap.set(p.ref.toString(), idx);
    });

    const { PDFName, PDFString, PDFHexString, PDFDict, PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown, PDFOptionList, PDFSignature } = window.PDFLib;

    fields.forEach(field => {
      let isReadOnly = false;
      try {
        if (typeof field.isReadOnly === 'function' && field.isReadOnly()) isReadOnly = true;
      } catch (_) {}

      const rawName = field.getName();
      let tooltip = '';
      try {
        const tu = field.acroField.dict.get(PDFName.of('TU'));
        if (tu instanceof PDFString || tu instanceof PDFHexString) {
          tooltip = tu.decodeText().trim();
        }
      } catch (_) {}

      const widgets = field.acroField.getWidgets();
      if (!widgets || !widgets.length) return;

      // Skip Hidden (0x2) / NoView (0x20) / zero-area widgets
      const firstWidget = widgets[0];
      try {
        const flags = firstWidget.getFlags ? firstWidget.getFlags() : 0;
        if ((flags & 2) || (flags & 32)) return;
      } catch (_) {}
      const rectCheck = firstWidget.getRectangle();
      if (!rectCheck || rectCheck.width < 2 || rectCheck.height < 2) return;

      // Determine page index from first widget (resolving PDFRef via pdfDoc.context.lookup!)
      let pageIndex = 0;
      try {
        const pRef = firstWidget.P();
        if (pRef && pageRefMap.has(pRef.toString())) {
          pageIndex = pageRefMap.get(pRef.toString());
        } else {
          for (let i = 0; i < pdfPages.length; i++) {
            const annots = pdfPages[i].node.Annots();
            if (annots && annots.asArray().some(a => {
              const resolved = pdfDoc.context.lookup(a);
              return resolved === firstWidget.dict || a === firstWidget.dict;
            })) {
              pageIndex = i;
              break;
            }
          }
        }
      } catch (_) {
        pageIndex = 0;
      }

      const rect = firstWidget.getRectangle();
      let controlType = 'text';
      let acroSubtype = 'text';
      let options = [];
      let initialValue = '';
      let isMultiline = false;

      let maxLength = null;
      if (field instanceof PDFCheckBox) {
        controlType = 'checkbox';
        acroSubtype = 'checkbox';
        try { initialValue = field.isChecked(); } catch (_) { initialValue = false; }
      } else if (field instanceof PDFRadioGroup) {
        controlType = 'radio';
        acroSubtype = 'radio';
        try {
          options = field.getOptions().map(opt => ({ label: humanizeName(opt), value: opt }));
          initialValue = field.getSelected() || '';
        } catch (_) {}
      } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
        controlType = 'select';
        acroSubtype = (field instanceof PDFOptionList) ? 'optionlist' : 'dropdown';
        try {
          options = field.getOptions().map(opt => ({ label: opt, value: opt }));
          const sel = field.getSelected();
          if (Array.isArray(sel)) {
            initialValue = sel.length > 1 ? sel.join(', ') : (sel[0] || '');
          } else {
            initialValue = sel || '';
          }
        } catch (_) {}
      } else if (field instanceof PDFTextField) {
        controlType = 'text';
        acroSubtype = 'text';
        try { initialValue = field.getText() || ''; } catch (_) { initialValue = ''; }
        try { isMultiline = field.isMultiline(); } catch (_) { isMultiline = false; }
        try { maxLength = field.getMaxLength() || null; } catch (_) { maxLength = null; }
      } else if (PDFSignature && field instanceof PDFSignature) {
        // Never overwrite an already-cryptographically-signed signature field (/V with /ByteRange or /Contents)
        try {
          const sigVal = field.acroField.dict.lookupMaybe(PDFName.of('V'), PDFDict);
          if (sigVal && (sigVal.has(PDFName.of('ByteRange')) || sigVal.has(PDFName.of('Contents')))) {
            hasSignedSignature = true;
            return;
          }
        } catch (_) {}
        controlType = 'signature';
        acroSubtype = 'signature';
        initialValue = '';
      } else {
        return; // Skip pushbuttons/non-fillable annotations
      }

      // Skip blank read-only fields, but preserve read-only fields that hold a completed value (e.g. "Total Score: 12") as readable text
      if (isReadOnly) {
        const hasVal = initialValue === true || (typeof initialValue === 'string' && initialValue.trim().length > 0);
        if (!hasVal) return;
      }

      if (!byPage[pageIndex]) byPage[pageIndex] = [];
      byPage[pageIndex].push({
        source: 'acroform',
        isReadOnly,
        acroName: rawName,
        acroSubtype,
        maxLength,
        tooltip,
        rawLabel: tooltip || humanizeName(rawName),
        needsLabelLookup: !tooltip && isGenericFieldName(rawName),
        controlType,
        options,
        initialValue,
        isMultiline,
        rect: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height
        },
        pageIndex
      });
    });

    return { byPage, hasSignedSignature };
  }

  function isGenericFieldName(name) {
    const clean = (name || '').trim();
    return /^(text|field|check\s*box|checkbox|radio|dropdown|group|f\d|c\d|topmostsubform|untitled)[\s_\-\[\]0-9a-z.]*$/i.test(clean) &&
      /\d/.test(clean);
  }

  function humanizeName(raw) {
    if (!raw) return 'Field';
    let s = raw.replace(/^.*\./, ''); // strip XFA/subform prefix
    s = s.replace(/\[\d+\]/g, '');
    s = s.replace(/[_-]+/g, ' ');
    s = s.replace(/([a-z])([A-Z])/g, '$1 $2');
    s = s.replace(/\s+/g, ' ').trim();
    if (!s) return 'Field';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function resolveAcroFieldLabels(acroFields, rows) {
    acroFields.forEach(af => {
      if (!af.needsLabelLookup) return;
      const rx = af.rect.x;
      const ry = af.rect.y + af.rect.height / 2;
      let bestText = '';
      let bestDist = Infinity;

      rows.forEach(row => {
        const dy = row.y - ry;
        // Same row to the left
        if (Math.abs(dy) <= 12) {
          row.items.forEach(it => {
            const rightEdge = it.x + it.width;
            if (rightEdge <= rx + 10) {
              const dist = rx - rightEdge;
              if (dist >= -10 && dist < 120 && dist < bestDist) {
                const txt = it.str.replace(/[:_]+$/g, '').trim();
                if (txt.length >= 2) {
                  bestDist = dist;
                  bestText = txt;
                }
              }
            }
          });
        }
        // Directly above within 22pt
        if (dy > 6 && dy <= 24) {
          row.items.forEach(it => {
            if (Math.abs(it.x - rx) <= 40) {
              const dist = dy + Math.abs(it.x - rx) * 0.5 + 30;
              if (dist < bestDist) {
                const txt = it.str.replace(/[:_]+$/g, '').trim();
                if (txt.length >= 2) {
                  bestDist = dist;
                  bestText = txt;
                }
              }
            }
          });
        }
      });

      if (bestText) {
        af.rawLabel = bestText;
      }
    });
  }

  function buildAcroPageFlow(rows, acroFields, pageIndex, pageNum, pageWidth) {
    // Sort AcroForm fields top-to-bottom, left-to-right (row tolerance ~12pt)
    const sortedFields = [...acroFields].sort((a, b) => {
      if (Math.abs(a.rect.y - b.rect.y) > 12) return b.rect.y - a.rect.y;
      return a.rect.x - b.rect.x;
    });

    // Exclude rows that are solely inline labels for an AcroForm field on the same baseline
    const nonLabelRows = rows.filter(r => {
      const sharesRowWithField = sortedFields.some(af => {
        const fieldMidY = af.rect.y + af.rect.height / 2;
        return Math.abs(r.y - fieldMidY) <= 12 || Math.abs(r.y - af.rect.y) <= 10;
      });
      if (!sharesRowWithField) return true;
      // Keep the row if it's a long instruction sentence (> 60 chars)
      return r.fullText.length > 60;
    });

    // Convert remaining text rows into reading/heading blocks with their y positions
    const textBlocks = buildReadingBlocksFromRows(nonLabelRows, pageWidth);
    const combined = [];

    textBlocks.forEach(tb => combined.push({ sortY: tb.topY, sortX: 0, orderType: 0, payload: tb }));
    sortedFields.forEach(af => combined.push({ sortY: af.rect.y + af.rect.height, sortX: af.rect.x, orderType: 1, payload: af }));

    combined.sort((a, b) => {
      if (Math.abs(a.sortY - b.sortY) > 12) return b.sortY - a.sortY;
      if (a.orderType !== b.orderType) return a.orderType - b.orderType;
      return a.sortX - b.sortX;
    });

    const items = [];
    let currentSection = '';
    let fieldCount = 0;

    combined.forEach(entry => {
      if (entry.orderType === 0) {
        const tb = entry.payload;
        if (tb.kind === 'heading') {
          currentSection = tb.text;
        }
        items.push(Object.assign({}, tb, { pageIndex, pageNum }));
      } else {
        const af = entry.payload;
        if (af.isReadOnly) {
          const roLabel = cleanFieldLabel(af.rawLabel);
          const roVal = af.initialValue === true ? 'Checked (Yes)' : String(af.initialValue || '').trim();
          items.push({
            kind: 'reading',
            isList: false,
            isReadOnlyField: true,
            readOnlyLabel: roLabel,
            readOnlyValue: roVal,
            section: currentSection,
            paragraphs: [`${roLabel}: ${roVal} (locked / read-only)`],
            pageIndex,
            pageNum
          });
          return;
        }
        const smart = inferSmartFieldProperties(af.rawLabel, currentSection, af.controlType, af.isMultiline);
        fieldCount += 1;
        items.push({
          kind: 'field',
          source: 'acroform',
          acroName: af.acroName,
          acroSubtype: af.acroSubtype || 'text',
          maxLength: af.maxLength || null,
          pageIndex,
          pageNum,
          section: currentSection,
          sectionOptional: isOptionalSection(currentSection),
          label: cleanFieldLabel(af.rawLabel),
          fieldType: af.controlType === 'signature' ? 'signature' : smart.fieldType,
          isBirthDate: smart.isBirthDate || false,
          hint: smart.hint,
          placeholder: smart.placeholder,
          autocomplete: smart.autocomplete,
          officeUse: smart.officeUse,
          options: af.options || [],
          value: af.initialValue,
          initialValue: af.initialValue,
          rect: af.rect
        });
      }
    });

    return { items, fieldCount };
  }

  /* ------------------------------------------------------------------------
     2. PDF.js Text & Vector Line Extraction
     ------------------------------------------------------------------------ */
  function normalizeTextItems(textContent) {
    const styles = textContent.styles || {};
    const out = [];
    for (const item of textContent.items) {
      if (!item || typeof item.str !== 'string') continue;
      if (item.str.length === 0) continue;
      const tr = item.transform || [12, 0, 0, 12, 0, 0];
      const fontSize = Math.max(6, Math.hypot(tr[0], tr[1]) || Math.abs(tr[3]) || 11);
      const x = tr[4];
      const y = tr[5];
      const width = item.width || (item.str.length * fontSize * 0.5);
      const fontName = item.fontName || '';
      const styleInfo = styles[fontName] || {};
      const fontFamily = (styleInfo.fontFamily || fontName || '').toLowerCase();
      const isBold = /bold|black|heavy|semibold|demi|med/i.test(fontName) || /bold/i.test(fontFamily);

      out.push({
        str: item.str,
        x,
        y,
        width,
        height: item.height || fontSize,
        fontSize,
        fontName,
        isBold
      });
    }
    return out;
  }

  async function extractVectorShapes(pdfPage) {
    const lines = [];
    const boxes = [];
    const checkboxes = [];
    try {
      const opList = await pdfPage.getOperatorList();
      const OPS = window.pdfjsLib.OPS;
      let ctm = [1, 0, 0, 1, 0, 0];
      const stack = [];
      let curX = 0;
      let curY = 0;

      const applyMatrix = (m, x, y) => ({
        x: m[0] * x + m[2] * y + m[4],
        y: m[1] * x + m[3] * y + m[5]
      });

      const multiply = (m1, m2) => [
        m1[0] * m2[0] + m1[2] * m2[1],
        m1[1] * m2[0] + m1[3] * m2[1],
        m1[0] * m2[2] + m1[2] * m2[3],
        m1[1] * m2[2] + m1[3] * m2[3],
        m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
        m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
      ];

      let subPathPoints = [];

      const flushSubPath = () => {
        if (subPathPoints.length < 2) {
          subPathPoints = [];
          return;
        }
        // Check if subpath traces an axis-aligned 4-sided rectangle (e.g., pdf-lib / Word drawRectangle!)
        if (subPathPoints.length >= 4 && subPathPoints.length <= 5) {
          let allAxisAligned = true;
          let horizCount = 0;
          let vertCount = 0;
          for (let k = 1; k < subPathPoints.length; k++) {
            const dx = Math.abs(subPathPoints[k].x - subPathPoints[k - 1].x);
            const dy = Math.abs(subPathPoints[k].y - subPathPoints[k - 1].y);
            if (dy <= 2.5 && dx > 3) horizCount++;
            else if (dx <= 2.5 && dy > 3) vertCount++;
            else if (dx > 2.5 || dy > 2.5) allAxisAligned = false;
          }
          // Include implicit closePath edge from last point back to start point
          const pFirst = subPathPoints[0];
          const pLast = subPathPoints[subPathPoints.length - 1];
          const closeDx = Math.abs(pLast.x - pFirst.x);
          const closeDy = Math.abs(pLast.y - pFirst.y);
          if (closeDx > 3 && closeDy <= 2.5) horizCount++;
          else if (closeDy > 3 && closeDx <= 2.5) vertCount++;

          if (allAxisAligned && horizCount >= 2 && vertCount >= 2) {
            const xs = subPathPoints.map(p => p.x);
            const ys = subPathPoints.map(p => p.y);
            const minX = Math.min(...xs), maxX = Math.max(...xs);
            const minY = Math.min(...ys), maxY = Math.max(...ys);
            recordRectTransformed(minX, minY, maxX - minX, maxY - minY);
            subPathPoints = [];
            return;
          }
        }
        // Otherwise record any horizontal line segments
        for (let k = 1; k < subPathPoints.length; k++) {
          const p1 = subPathPoints[k - 1];
          const p2 = subPathPoints[k];
          if (Math.abs(p1.y - p2.y) <= 2.5) {
            const left = Math.min(p1.x, p2.x);
            const w = Math.abs(p2.x - p1.x);
            if (w >= 28) {
              lines.push({ x: left, y: (p1.y + p2.y) / 2, width: w });
            }
          }
        }
        subPathPoints = [];
      };

      const recordRectTransformed = (left, bottom, w, h) => {
        if (h <= 3.5 && w >= 28) {
          lines.push({ x: left, y: bottom, width: w });
        } else if (w >= 7 && w <= 22 && h >= 7 && h <= 22 && Math.abs(w - h) <= 4.5) {
          checkboxes.push({ x: left, y: bottom, width: w, height: h });
        } else if (w >= 34 && w <= 520 && h >= 12 && h <= 36) {
          boxes.push({ x: left, y: bottom, width: w, height: h });
        }
      };

      const recordRect = (rx, ry, rw, rh) => {
        const p1 = applyMatrix(ctm, rx, ry);
        const p2 = applyMatrix(ctm, rx + rw, ry + rh);
        recordRectTransformed(
          Math.min(p1.x, p2.x),
          Math.min(p1.y, p2.y),
          Math.abs(p2.x - p1.x),
          Math.abs(p2.y - p1.y)
        );
      };

      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i];
        const args = opList.argsArray[i];

        if (fn === OPS.save) {
          flushSubPath();
          stack.push(ctm.slice());
        } else if (fn === OPS.restore) {
          flushSubPath();
          if (stack.length) ctm = stack.pop();
        } else if (fn === OPS.transform && args && args.length === 6) {
          flushSubPath();
          ctm = multiply(ctm, args);
        } else if (fn === OPS.moveTo && args) {
          flushSubPath();
          curX = args[0];
          curY = args[1];
          subPathPoints = [applyMatrix(ctm, curX, curY)];
        } else if (fn === OPS.lineTo && args) {
          curX = args[0];
          curY = args[1];
          subPathPoints.push(applyMatrix(ctm, curX, curY));
        } else if (fn === OPS.closePath) {
          flushSubPath();
        } else if (fn === OPS.rectangle && args) {
          flushSubPath();
          recordRect(args[0], args[1], args[2], args[3]);
        } else if (fn === OPS.constructPath && args && args.length >= 2) {
          flushSubPath();
          const subOps = args[0];
          const subArgs = args[1];
          let idx = 0;
          for (let j = 0; j < subOps.length; j++) {
            const sop = subOps[j];
            if (sop === OPS.moveTo) {
              flushSubPath();
              curX = subArgs[idx++];
              curY = subArgs[idx++];
              subPathPoints = [applyMatrix(ctm, curX, curY)];
            } else if (sop === OPS.lineTo) {
              curX = subArgs[idx++];
              curY = subArgs[idx++];
              subPathPoints.push(applyMatrix(ctm, curX, curY));
            } else if (sop === OPS.closePath) {
              flushSubPath();
            } else if (sop === OPS.curveTo) {
              flushSubPath();
              curX = subArgs[idx + 4];
              curY = subArgs[idx + 5];
              idx += 6;
            } else if (sop === OPS.curveTo2 || sop === OPS.curveTo3) {
              flushSubPath();
              curX = subArgs[idx + 2];
              curY = subArgs[idx + 3];
              idx += 4;
            } else if (sop === OPS.rectangle) {
              flushSubPath();
              const rx = subArgs[idx++];
              const ry = subArgs[idx++];
              const rw = subArgs[idx++];
              const rh = subArgs[idx++];
              recordRect(rx, ry, rw, rh);
            }
          }
          flushSubPath();
        }
      }
      flushSubPath();
    } catch (_) {
      // Non-fatal: fallback to underscore-based detection only
    }

    // Deduplicate overlapping vector lines on same y
    const dedupedLines = [];
    lines.sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x));
    for (const ln of lines) {
      const prev = dedupedLines[dedupedLines.length - 1];
      if (prev && Math.abs(prev.y - ln.y) <= 2.5 && ln.x <= prev.x + prev.width + 3) {
        const right = Math.max(prev.x + prev.width, ln.x + ln.width);
        prev.width = right - prev.x;
      } else {
        dedupedLines.push(Object.assign({}, ln));
      }
    }

    // Deduplicate boxes & checkboxes (PDFs sometimes fill then stroke the same rect)
    const dedupRects = (arr) => {
      const out = [];
      for (const r of arr) {
        const dup = out.some(o => Math.abs(o.x - r.x) < 2 && Math.abs(o.y - r.y) < 2 && Math.abs(o.width - r.width) < 3);
        if (!dup) out.push(r);
      }
      return out;
    };

    return {
      lines: dedupedLines,
      boxes: dedupRects(boxes),
      checkboxes: dedupRects(checkboxes)
    };
  }

  /**
   * Filter out vector lines that are simply text underlines (e.g. underlined titles)
   * or full-width decorative page borders.
   */
  function filterTextUnderlines(vectorLines, rows, pageWidth) {
    return vectorLines.filter(vl => {
      // Ignore full-page horizontal rules
      if (vl.width > pageWidth * 0.88) return false;

      // Check if text sits directly above this line overlapping > 55% of the line's width
      for (const row of rows) {
        const dy = row.y - vl.y;
        if (dy >= -1.5 && dy <= Math.max(5.5, (row.fontSize || 11) * 0.45)) {
          let totalOverlap = 0;
          for (const it of row.items) {
            const clean = it.str.replace(/[_\s]/g, '');
            if (!clean) continue;
            const overlapStart = Math.max(vl.x, it.x);
            const overlapEnd = Math.min(vl.x + vl.width, it.x + it.width);
            const overlap = Math.max(0, overlapEnd - overlapStart);
            totalOverlap += overlap;
          }
          if (totalOverlap > vl.width * 0.55) {
            return false; // It's an underline beneath heading/body text!
          }
        }
      }
      return true;
    });
  }

  function groupItemsIntoRows(items, pageWidth) {
    if (!items.length) return [];
    const sorted = [...items].sort((a, b) => {
      if (Math.abs(a.y - b.y) > 3.5) return b.y - a.y;
      return a.x - b.x;
    });

    const rows = [];
    for (const it of sorted) {
      let targetRow = null;
      for (let i = rows.length - 1; i >= Math.max(0, rows.length - 4); i--) {
        const r = rows[i];
        const tol = Math.max(3.5, Math.min(r.fontSize, it.fontSize) * 0.42);
        if (Math.abs(r.y - it.y) <= tol) {
          targetRow = r;
          break;
        }
      }
      if (!targetRow) {
        targetRow = {
          y: it.y,
          fontSize: it.fontSize,
          items: [it]
        };
        rows.push(targetRow);
      } else {
        targetRow.items.push(it);
      }
    }

    rows.sort((a, b) => b.y - a.y);

    rows.forEach(row => {
      row.items.sort((a, b) => a.x - b.x);
      let full = '';
      let prevEnd = null;
      let boldChars = 0;
      let totalChars = 0;
      let maxFont = 0;

      for (const it of row.items) {
        if (prevEnd !== null && it.x - prevEnd > it.fontSize * 0.25 && !full.endsWith(' ') && !it.str.startsWith(' ')) {
          full += ' ';
        }
        full += it.str;
        prevEnd = it.x + it.width;
        const cLen = it.str.replace(/\s/g, '').length;
        totalChars += cLen;
        if (it.isBold) boldChars += cLen;
        if (it.fontSize > maxFont) maxFont = it.fontSize;
      }

      row.fullText = full.replace(/\s+/g, ' ').trim();
      row.leftX = row.items[0].x;
      row.rightX = Math.max(...row.items.map(i => i.x + i.width));
      row.fontSize = maxFont || row.fontSize;
      row.isBold = totalChars > 0 && (boldChars / totalChars) >= 0.7;
      const center = (row.leftX + row.rightX) / 2;
      row.isCentered = Math.abs(center - pageWidth / 2) < pageWidth * 0.12 && (row.rightX - row.leftX) < pageWidth * 0.75;
    });

    return rows.filter(r => r.fullText.length > 0);
  }

  /* ------------------------------------------------------------------------
     3. Flat Blank-Line Form Parser (Text + Underscores + Vector Rules)
     ------------------------------------------------------------------------ */
  function tokenizeRowWithBlanks(row, pageVectorLines, dryRun = false) {
    const tokens = [];

    // Split each PDF text item into alternating text & underscore-blank tokens
    for (const item of row.items) {
      const str = item.str;
      if (!str) continue;

      if (!/_{3,}/.test(str)) {
        tokens.push({
          type: 'text',
          str,
          x: item.x,
          y: item.y,
          width: item.width,
          fontSize: item.fontSize
        });
        continue;
      }

      // Compute weighted character positions for precise blank-line X coordinates
      const weights = [];
      let totalW = 0;
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        let w = 1.0;
        if (ch === '_') w = 1.02;
        else if (/[ilI1.,:;!|'\s\/]/.test(ch)) w = 0.52;
        else if (/[MWm@]/.test(ch)) w = 1.35;
        weights.push(w);
        totalW += w;
      }

      const regex = /(_{3,})/g;
      let lastIdx = 0;
      let match;

      const sliceWidth = (start, end) => {
        let sum = 0;
        for (let k = start; k < end; k++) sum += weights[k];
        return totalW > 0 ? (sum / totalW) * item.width : 0;
      };
      const offsetX = (idx) => item.x + sliceWidth(0, idx);

      while ((match = regex.exec(str)) !== null) {
        if (match.index > lastIdx) {
          const piece = str.slice(lastIdx, match.index);
          tokens.push({
            type: 'text',
            str: piece,
            x: offsetX(lastIdx),
            y: item.y,
            width: sliceWidth(lastIdx, match.index),
            fontSize: item.fontSize
          });
        }
        const bStart = match.index;
        const bEnd = match.index + match[0].length;
        tokens.push({
          type: 'blank',
          str: match[0],
          x: offsetX(bStart),
          y: item.y,
          width: sliceWidth(bStart, bEnd),
          fontSize: item.fontSize
        });
        lastIdx = bEnd;
      }

      if (lastIdx < str.length) {
        const piece = str.slice(lastIdx);
        tokens.push({
          type: 'text',
          str: piece,
          x: offsetX(lastIdx),
          y: item.y,
          width: sliceWidth(lastIdx, str.length),
          fontSize: item.fontSize
        });
      }
    }

    // Also merge any standalone vector lines or drawn input boxes on this row's baseline
    const matchingVec = pageVectorLines.filter(vl => Math.abs(vl.y - row.y) <= (vl.isBox ? 10 : vl.isOcrLine ? 8 : 5.5) && !vl._used);
    for (const vl of matchingVec) {
      // Avoid duplicating an existing underscore blank
      const alreadyCovered = tokens.some(t => t.type === 'blank' &&
        Math.max(t.x, vl.x) < Math.min(t.x + t.width, vl.x + vl.width));
      if (!alreadyCovered) {
        if (!dryRun) vl._used = true;
        tokens.push({
          type: 'blank',
          str: '____',
          x: vl.x,
          y: vl.y,
          width: vl.width,
          fontSize: row.fontSize || 11
        });
      }
    }

    tokens.sort((a, b) => a.x - b.x);

    // Merge adjacent blank tokens separated by tiny whitespace (< 5pt)
    const merged = [];
    for (const tok of tokens) {
      if (tok.type === 'text' && !tok.str.trim()) continue;
      const prev = merged[merged.length - 1];
      if (prev && prev.type === 'blank' && tok.type === 'blank' && (tok.x - (prev.x + prev.width)) < 5) {
        const right = Math.max(prev.x + prev.width, tok.x + tok.width);
        prev.width = right - prev.x;
        prev.str += tok.str;
      } else if (prev && prev.type === 'text' && tok.type === 'text' && (tok.x - (prev.x + prev.width)) < Math.max(14, tok.fontSize * 1.4)) {
        const gap = tok.x - (prev.x + prev.width);
        const sep = (gap > tok.fontSize * 0.2 && !prev.str.endsWith(' ') && !tok.str.startsWith(' ')) ? ' ' : '';
        prev.str += sep + tok.str;
        prev.width = (tok.x + tok.width) - prev.x;
      } else {
        merged.push(Object.assign({}, tok));
      }
    }

    return merged;
  }

  function buildFlatPageFlow(rows, vectorLines, vectorBoxes, vectorCheckboxes, pageIndex, pageNum, pageWidth) {
    // Filter drawn rectangular input boxes: keep only EMPTY boxes (no text sitting inside them)
    const emptyBoxes = (vectorBoxes || []).filter(box => {
      if (box.width > pageWidth * 0.85) return false;
      for (const r of rows) {
        if (r.y >= box.y - 2 && r.y <= box.y + box.height + 2) {
          for (const it of r.items) {
            if (!it.str.trim()) continue;
            const overlap = Math.min(box.x + box.width, it.x + it.width) - Math.max(box.x, it.x);
            if (overlap > Math.min(box.width, it.width) * 0.35) {
              return false; // text lives inside this box (e.g., shaded header or callout)
            }
          }
        }
      }
      return true;
    });

    // Treat empty drawn boxes' bottom edges as fillable blanks on matching rows
    const mergedVectorLines = [...vectorLines];
    for (const bx of emptyBoxes) {
      mergedVectorLines.push({
        x: bx.x + 2,
        y: bx.y + Math.max(2, (bx.height - 11) / 2),
        width: Math.max(20, bx.width - 4),
        isBox: true,
        boxHeight: bx.height
      });
    }

    // Filter small drawn square checkboxes: keep only empty ones near text on the same row
    const emptyCheckboxes = (vectorCheckboxes || []).filter(cb => {
      for (const r of rows) {
        if (r.y >= cb.y - 3 && r.y <= cb.y + cb.height + 3) {
          for (const it of r.items) {
            if (!it.str.trim()) continue;
            const overlap = Math.min(cb.x + cb.width, it.x + it.width) - Math.max(cb.x, it.x);
            if (overlap > cb.width * 0.5) return false;
          }
        }
      }
      return true;
    });

    // Also create synthetic blank-only rows for vector lines that don't sit on any text row
    // (for example, Page 6's signature and date lines above "(Signature)" and "(Date)"!)
    const allRows = rows.map(r => Object.assign({}, r, { isSyntheticVectorRow: false }));

    const unusedVecs = mergedVectorLines.filter(vl => {
      const onExistingRow = rows.some(r => Math.abs(r.y - vl.y) <= (vl.isBox ? 10 : 5.5));
      return !onExistingRow;
    });

    // Group unused vector lines into horizontal rows
    const vecRows = [];
    for (const vl of unusedVecs) {
      let grp = vecRows.find(vr => Math.abs(vr.y - vl.y) <= 5);
      if (!grp) {
        grp = {
          y: vl.y,
          fontSize: 11,
          items: [],
          fullText: '____',
          leftX: vl.x,
          rightX: vl.x + vl.width,
          isBold: false,
          isCentered: false,
          isSyntheticVectorRow: true,
          vectorBlanks: [vl]
        };
        vecRows.push(grp);
      } else {
        grp.vectorBlanks.push(vl);
        grp.leftX = Math.min(grp.leftX, vl.x);
        grp.rightX = Math.max(grp.rightX, vl.x + vl.width);
      }
    }
    vecRows.forEach(vr => {
      vr.vectorBlanks.sort((a, b) => a.x - b.x);
      allRows.push(vr);
    });

    allRows.sort((a, b) => b.y - a.y);

    const items = [];
    let currentSection = '';
    let fieldCount = 0;
    let pendingReadingRows = [];
    const consumedRowIndices = new Set();

    const flushReading = () => {
      if (!pendingReadingRows.length) return;
      const blocks = buildReadingBlocksFromRows(pendingReadingRows, pageWidth);
      blocks.forEach(b => {
        if (b.kind === 'heading') currentSection = b.text;
        items.push(Object.assign({}, b, { pageIndex, pageNum }));
      });
      pendingReadingRows = [];
    };

    for (let i = 0; i < allRows.length; i++) {
      if (consumedRowIndices.has(i)) continue;
      const row = allRows[i];

      // CASE 0: Check for text checkbox symbols (☐, □, ○, [ ], ( )) or drawn square checkboxes on this row!
      if (!row.isSyntheticVectorRow) {
        const cbFields = detectRowCheckboxes(row, emptyCheckboxes, currentSection, pageIndex, pageNum);
        if (cbFields.length > 0) {
          flushReading();
          cbFields.forEach(f => {
            fieldCount += 1;
            items.push(f);
          });
          // Also preserve trailing fill-in blanks on checkbox rows (e.g. "[ ] Other: ________")
          const followTokens = tokenizeRowWithBlanks(row, mergedVectorLines);
          if (followTokens.some(t => t.type === 'blank')) {
            const extraFields = parseInlineFormRow(followTokens, currentSection, pageIndex, pageNum);
            extraFields.forEach(f => {
              fieldCount += 1;
              items.push(f);
            });
          }
          continue;
        }
      }

      let tokens;
      if (row.isSyntheticVectorRow) {
        tokens = row.vectorBlanks.map(vl => ({
          type: 'blank',
          str: '____',
          x: vl.x,
          y: vl.y,
          width: vl.width,
          fontSize: 11
        }));
      } else {
        tokens = tokenizeRowWithBlanks(row, mergedVectorLines);
      }

      const blankTokens = tokens.filter(t => t.type === 'blank');
      const textTokens = tokens.filter(t => t.type === 'text' && t.str.trim().length > 0);

      // CASE 1: No blank lines on this row -> normal reading/heading row
      if (blankTokens.length === 0) {
        pendingReadingRows.push(row);
        continue;
      }

      // CASE 2: Row has ONLY blank lines (e.g. Page 6: ____  ____ above "(Signature)  (Date)")
      if (textTokens.length === 0) {
        const nextRow = allRows[i + 1];
        if (nextRow && !nextRow.isSyntheticVectorRow && (row.y - nextRow.y) > 4 && (row.y - nextRow.y) <= 32) {
          const nextTokens = tokenizeRowWithBlanks(nextRow, mergedVectorLines, true);
          const nextHasBlanks = nextTokens.some(t => t.type === 'blank');
          if (!nextHasBlanks) {
            const matchedFields = matchLabelsBelowBlanks(blankTokens, nextRow.items, currentSection, pageIndex, pageNum);
            if (matchedFields.length > 0) {
              flushReading();
              consumedRowIndices.add(i + 1);
              matchedFields.forEach(f => {
                fieldCount += 1;
                items.push(f);
              });
              continue;
            }
          }
        }
        // Also check if a drawn input box sits immediately BELOW a label row (common boxed forms!)
        const prevRow = i > 0 ? allRows[i - 1] : null;
        if (prevRow && !prevRow.isSyntheticVectorRow && (prevRow.y - row.y) > 4 && (prevRow.y - row.y) <= 32 && row.vectorBlanks && row.vectorBlanks.some(v => v.isBox)) {
          const matchedAbove = matchLabelsBelowBlanks(blankTokens, prevRow.items, currentSection, pageIndex, pageNum);
          if (matchedAbove.length > 0) {
            // Remove the label row from pendingReadingRows so it isn't duplicated
            if (pendingReadingRows.length && pendingReadingRows[pendingReadingRows.length - 1] === prevRow) {
              pendingReadingRows.pop();
            }
            flushReading();
            matchedAbove.forEach(f => {
              fieldCount += 1;
              items.push(f);
            });
            continue;
          }
        }
        // Otherwise ignore stray blank line
        continue;
      }

      // CASE 3: Row contains inline labels + blank lines!
      flushReading();
      const rowFields = parseInlineFormRow(tokens, currentSection, pageIndex, pageNum);
      if (rowFields.length > 0) {
        rowFields.forEach(f => {
          fieldCount += 1;
          items.push(f);
        });
      } else {
        pendingReadingRows.push(row);
      }
    }

    flushReading();
    return { items, fieldCount };
  }

  /**
   * Detects text checkbox markers (☐, □, ▢, [ ], [_]) or drawn vector square checkboxes
   * on a row and converts them into accessible checkboxes (or radio group for Yes/No).
   */
  function detectRowCheckboxes(row, emptyCheckboxes, currentSection, pageIndex, pageNum) {
    // 1. Check for drawn vector square checkboxes sitting on this row's baseline
    const rowVecCbs = emptyCheckboxes.filter(cb => !cb._used && Math.abs((cb.y + cb.height * 0.2) - row.y) <= 8);
    if (rowVecCbs.length > 0) {
      rowVecCbs.sort((a, b) => a.x - b.x);
      const found = [];
      for (let i = 0; i < rowVecCbs.length; i++) {
        const cb = rowVecCbs[i];
        const nextCbX = i + 1 < rowVecCbs.length ? rowVecCbs[i + 1].x : Infinity;
        // Collect text items immediately to the right of this square before the next square
        const labelPieces = row.items.filter(it => it.x >= cb.x + cb.width - 2 && it.x < nextCbX - 4);
        const label = labelPieces.map(it => it.str).join(' ').replace(/\s+/g, ' ').trim();
        if (label.length >= 1) {
          cb._used = true;
          found.push({
            label: cleanFieldLabel(label),
            box: { x: cb.x, y: cb.y, width: cb.width, height: cb.height }
          });
        }
      }
      if (found.length > 0) {
        return buildCheckboxOrRadioFields(found, row.fullText, currentSection, pageIndex, pageNum);
      }
    }

    // 2. Check for text checkbox/circle symbols: ☐, □, ▢, ❍, ○, ◯, [ ], [___], ( )
    const cbRegex = /([☐□▢❍○◯]|\[[ _]{0,12}\]|\(\s{1,4}\))/g;
    if (!cbRegex.test(row.fullText)) return [];

    // Reconstruct character-level tokens with approximate X positions
    const found = [];
    for (let idx = 0; idx < row.items.length; idx++) {
      const it = row.items[idx];
      const str = it.str;
      cbRegex.lastIndex = 0;
      let match;
      while ((match = cbRegex.exec(str)) !== null) {
        const frac = str.length > 0 ? match.index / str.length : 0;
        const cbX = it.x + frac * it.width;
        const cbW = Math.max(10, (match[0].length / Math.max(1, str.length)) * it.width);

        // Extract label after this checkbox symbol (stopping before next checkbox or underscore blank)
        const restInItem = str.slice(match.index + match[0].length);
        const nextMatchInItem = restInItem.search(/[☐□▢❍○◯]|\[[ _]{0,12}\]|\(\s{1,4}\)|_{3,}/);
        let label = nextMatchInItem >= 0 ? restInItem.slice(0, nextMatchInItem) : restInItem;

        if (nextMatchInItem < 0) {
          for (let k = idx + 1; k < row.items.length; k++) {
            const nxtStr = row.items[k].str;
            const nPos = nxtStr.search(/[☐□▢❍]|\[[ _]{0,12}\]|_{3,}/);
            if (nPos >= 0) {
              label += ' ' + nxtStr.slice(0, nPos);
              break;
            }
            label += ' ' + nxtStr;
          }
        }

        label = label.replace(/\s+/g, ' ').trim();
        if (label.length >= 1) {
          found.push({
            label: cleanFieldLabel(label),
            box: { x: cbX, y: it.y, width: cbW, height: it.fontSize || 11 }
          });
        }
      }
    }

    if (!found.length) return [];
    return buildCheckboxOrRadioFields(found, row.fullText, currentSection, pageIndex, pageNum);
  }

  function buildCheckboxOrRadioFields(foundOptions, fullRowText, currentSection, pageIndex, pageNum) {
    // Extract leading question before the first checkbox (works for both text symbols like "[ ]" and drawn vector squares!)
    let questionPrefix = '';
    const prefixMatch = fullRowText.match(/^([^☐□▢❍\[]+?)[:?]\s*(?:[☐□▢❍]|\[)/);
    if (prefixMatch) {
      questionPrefix = prefixMatch[1].trim();
    } else if (foundOptions.length > 0) {
      const firstLbl = foundOptions[0].label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const beforeOpt = fullRowText.match(new RegExp('^(.+?[:?])\\s*' + firstLbl + '\\b', 'i'));
      if (beforeOpt) questionPrefix = beforeOpt[1].replace(/:$/, '').trim();
    }

    // Mutually exclusive pairs like Yes/No become ONE accessible Radio group
    const lowerSet = new Set(foundOptions.map(o => o.label.toLowerCase()));
    const isYesNo = foundOptions.length === 2 && lowerSet.has('yes') && lowerSet.has('no');

    if (isYesNo) {
      return [{
        kind: 'field',
        source: 'flat',
        pageIndex,
        pageNum,
        section: currentSection,
        sectionOptional: isOptionalSection(currentSection),
        label: questionPrefix || (currentSection ? currentSection + ' (Yes / No)' : 'Yes or No'),
        fieldType: 'radio',
        hint: 'Choose Yes or No. Your choice will be marked with an X on the PDF.',
        placeholder: '',
        autocomplete: 'off',
        officeUse: false,
        options: foundOptions.map(o => ({
          label: o.label,
          value: o.label,
          segment: { x: o.box.x, y: o.box.y, width: o.box.width, fontSize: 11 }
        })),
        value: '',
        segments: foundOptions.map(o => ({ x: o.box.x, y: o.box.y, width: o.box.width, fontSize: 11 }))
      }];
    }

    // Otherwise create clean accessible Checkboxes (allows selecting one or multiple!)
    return foundOptions.map(o => ({
      kind: 'field',
      source: 'flat',
      pageIndex,
      pageNum,
      section: questionPrefix ? `${currentSection ? currentSection + ' — ' : ''}${questionPrefix}` : currentSection,
      sectionOptional: isOptionalSection(currentSection),
      label: o.label,
      fieldType: 'checkbox',
      hint: 'Check this box to mark an X on the PDF.',
      placeholder: '',
      autocomplete: 'off',
      officeUse: false,
      options: [],
      value: false,
      segments: [{ x: o.box.x, y: o.box.y, width: o.box.width, height: o.box.height || 12, fontSize: 11 }]
    }));
  }

  function matchLabelsBelowBlanks(blankTokens, belowItems, currentSection, pageIndex, pageNum) {
    // Cluster belowItems horizontally by large gaps (> 25pt)
    const labelClusters = [];
    const sorted = [...belowItems].sort((a, b) => a.x - b.x);
    for (const it of sorted) {
      if (!it.str.trim()) continue;
      const prev = labelClusters[labelClusters.length - 1];
      if (prev && (it.x - prev.rightX) < 22) {
        prev.text += ' ' + it.str.trim();
        prev.rightX = it.x + it.width;
      } else {
        labelClusters.push({
          text: it.str.trim(),
          x: it.x,
          rightX: it.x + it.width
        });
      }
    }

    const fields = [];
    for (const blk of blankTokens) {
      const blkStart = blk.x - 18;
      const blkEnd = blk.x + blk.width + 18;
      // Find label cluster aligned under this blank line
      const matching = labelClusters.find(c => !c._used && c.x >= blkStart && c.x <= blkEnd);
      if (matching) {
        matching._used = true;
        const cleanLbl = cleanFieldLabel(matching.text);
        const smart = inferSmartFieldProperties(cleanLbl, currentSection, 'text', false);
        fields.push({
          kind: 'field',
          source: 'flat',
          pageIndex,
          pageNum,
          section: currentSection,
          sectionOptional: isOptionalSection(currentSection),
          label: cleanLbl,
          fieldType: smart.fieldType,
          isBirthDate: smart.isBirthDate || false,
          hint: smart.hint,
          placeholder: smart.placeholder,
          autocomplete: smart.autocomplete,
          officeUse: smart.officeUse,
          options: [],
          value: '',
          segments: [{ x: blk.x, y: blk.y, width: blk.width, fontSize: blk.fontSize || 11 }]
        });
      }
    }
    return fields;
  }

  /**
   * Parses a horizontal row containing inline labels and blank segments,
   * handling:
   *  - Split date lines: "Birth Date: ___/___/____"
   *  - Dotted code lines: "Diagnosis Code: 1.____.____ 2.____.____"
   *  - Radio/choice groups: "Credit____ Debit____ Health Savings____"
   *  - Standard labeled fields: "First:_____ Middle:_____ Last:_____"
   */
  function parseInlineFormRow(tokens, currentSection, pageIndex, pageNum) {
    // Step 1: Collapse slash-separated date blanks (blank '/' blank '/' blank)
    // and dot-separated code blanks (blank '.' blank)
    const collapsed = [];
    let i = 0;
    while (i < tokens.length) {
      const t = tokens[i];
      if (t.type === 'blank') {
        const segments = [t];
        let sepType = null;
        let j = i + 1;
        while (j + 1 < tokens.length) {
          const mid = tokens[j];
          const next = tokens[j + 1];
          const midTrim = mid.type === 'text' ? mid.str.trim() : '';
          if ((midTrim === '/' || midTrim === '-') && next.type === 'blank') {
            sepType = 'date-split';
            segments.push(next);
            j += 2;
          } else if (midTrim === '.' && next.type === 'blank') {
            sepType = 'dot-split';
            segments.push(next);
            j += 2;
          } else {
            break;
          }
        }
        collapsed.push({
          type: 'blank-group',
          sepType,
          segments,
          x: segments[0].x,
          y: segments[0].y,
          width: (segments[segments.length - 1].x + segments[segments.length - 1].width) - segments[0].x,
          fontSize: segments[0].fontSize || 11
        });
        i = j;
      } else {
        collapsed.push(t);
        i += 1;
      }
    }

    // Step 2: Pair each blank-group with its preceding label text
    const pairs = [];
    let prefixGroupLabel = '';
    for (let k = 0; k < collapsed.length; k++) {
      const tok = collapsed[k];
      if (tok.type === 'blank-group') {
        let rawLabel = '';
        if (k > 0 && collapsed[k - 1].type === 'text') {
          rawLabel = collapsed[k - 1].str.trim();
        }
        // Handle "Diagnosis Code: 1." -> remember prefix "Diagnosis Code" for "2.", "3.", "4."
        const numberedWithPrefix = rawLabel.match(/^(.+?):\s*(\d+\.?)$/);
        if (numberedWithPrefix) {
          prefixGroupLabel = numberedWithPrefix[1].trim();
          rawLabel = prefixGroupLabel + ' ' + numberedWithPrefix[2].replace(/\.$/, '');
        } else if (/^\d+\.?$/.test(rawLabel) && prefixGroupLabel) {
          rawLabel = prefixGroupLabel + ' ' + rawLabel.replace(/\.$/, '');
        }

        pairs.push({
          rawLabel: rawLabel || 'Field',
          blankGroup: tok
        });
      }
    }

    if (!pairs.length) return [];

    // Step 3: Detect if this entire row is a choice/checkbox group
    // (e.g. "Credit_____ Debit_____ Health Savings_____")
    if (pairs.length >= 2 && pairs.length <= 5) {
      const choiceHits = pairs.filter(p => {
        const norm = cleanFieldLabel(p.rawLabel).toLowerCase();
        if (p.rawLabel.includes(':')) return false;
        if (STRICT_CHOICE_KEYWORDS.has(norm)) return true;
        // Only treat Home/Cell/Work/Email/Phone as choice options when blank line is short (< 48pt)
        if (SHORT_ONLY_CHOICE_KEYWORDS.has(norm) && p.blankGroup.width < 48) return true;
        return false;
      });
      if (choiceHits.length >= 2 && choiceHits.length === pairs.length) {
        const groupLabel = inferChoiceGroupLabel(pairs.map(p => cleanFieldLabel(p.rawLabel)), currentSection);
        return [{
          kind: 'field',
          source: 'flat',
          pageIndex,
          pageNum,
          section: currentSection,
          sectionOptional: isOptionalSection(currentSection),
          label: groupLabel,
          fieldType: 'radio',
          hint: 'Choose one option. Your choice will be marked with an X on the PDF.',
          placeholder: '',
          autocomplete: 'off',
          officeUse: false,
          options: pairs.map(p => ({
            label: cleanFieldLabel(p.rawLabel),
            value: cleanFieldLabel(p.rawLabel),
            segment: p.blankGroup.segments[0]
          })),
          value: '',
          segments: pairs.map(p => p.blankGroup.segments[0])
        }];
      }
    }

    // Step 4: Convert each label+blank pair into a smart accessible field
    const builtFields = pairs.map(pair => {
      const label = cleanFieldLabel(pair.rawLabel);
      const isDateSplit = pair.blankGroup.sepType === 'date-split';
      const smart = inferSmartFieldProperties(label, currentSection, isDateSplit ? 'date' : 'text', false);
      return {
        kind: 'field',
        source: 'flat',
        pageIndex,
        pageNum,
        section: currentSection,
        sectionOptional: isOptionalSection(currentSection),
        label,
        fieldType: isDateSplit ? 'date' : smart.fieldType,
        isBirthDate: smart.isBirthDate || false,
        hint: smart.hint,
        placeholder: smart.placeholder,
        autocomplete: smart.autocomplete,
        officeUse: smart.officeUse,
        options: [],
        value: '',
        sepType: pair.blankGroup.sepType,
        segments: pair.blankGroup.segments.map(s => ({
          x: s.x,
          y: s.y,
          width: s.width,
          fontSize: s.fontSize || 11
        }))
      };
    });

    // If the first field on a row is Office-Use (e.g. "Therapists Signature: ___ Date: ___"),
    // propagate officeUse to trailing Date field on the same row so it hides cleanly too.
    if (builtFields.length >= 2 && builtFields[0].officeUse) {
      for (let m = 1; m < builtFields.length; m++) {
        if (/^date$/i.test(builtFields[m].label)) {
          builtFields[m].officeUse = true;
          builtFields[m].label = builtFields[0].label + ' Date';
          builtFields[m].hint = 'For therapist or office staff only.';
        }
      }
    }

    return builtFields;
  }

  function inferChoiceGroupLabel(optionLabels, currentSection) {
    const joined = optionLabels.join(' ').toLowerCase();
    if (/credit|debit|health savings|hsa/.test(joined)) return 'Card Type';
    if (/single|married|divorced/.test(joined)) return 'Marital Status';
    if (/male|female/.test(joined)) return 'Gender';
    if (/self|spouse|child/.test(joined)) return 'Relationship';
    if (/checking|savings/.test(joined)) return 'Account Type';
    return currentSection ? currentSection + ' Option' : 'Select One Option';
  }

  function cleanFieldLabel(raw) {
    let s = (raw || '').trim();
    s = s.replace(/^\((.+)\)$/, '$1'); // "(Signature)" -> "Signature"
    s = s.replace(/[:_]+$/g, '').trim();
    s = s.replace(/\s+/g, ' ');
    if (/^first$/i.test(s)) return 'First Name';
    if (/^middle$/i.test(s)) return 'Middle Name or Initial';
    if (/^last$/i.test(s)) return 'Last Name';
    if (/^signed$/i.test(s)) return 'Signature';
    return s || 'Field';
  }

  function isOptionalSection(section) {
    if (!section) return false;
    return OPTIONAL_SECTION_PATTERNS.some(re => re.test(section));
  }

  /* ------------------------------------------------------------------------
     4. Smart Field Type, Formatting & Office-Use Inference
     ------------------------------------------------------------------------ */
  function inferSmartFieldProperties(label, section, baseControlType, isMultiline) {
    const lbl = (label || '').trim();
    const officeUse = OFFICE_USE_PATTERNS.some(re => re.test(lbl));

    if (baseControlType === 'checkbox' || baseControlType === 'radio' || baseControlType === 'select') {
      return {
        fieldType: baseControlType,
        hint: baseControlType === 'checkbox' ? 'Check or uncheck this box.' : 'Choose an option.',
        placeholder: '',
        autocomplete: 'off',
        officeUse
      };
    }

    if (isMultiline) {
      return {
        fieldType: 'textarea',
        hint: 'Multi-line text box.',
        placeholder: '',
        autocomplete: 'off',
        sensitive: true,
        officeUse
      };
    }

    if (/\b(exp(iration)?\s*date|exp\.?)\b/i.test(lbl)) {
      return {
        fieldType: 'expdate',
        hint: 'Format: MM/YY (for example, 08/28). Slashes are added automatically.',
        placeholder: 'MM/YY',
        autocomplete: 'off',
        sensitive: true,
        officeUse
      };
    }

    if (baseControlType === 'date' || /\b(birth\s*date|dob|date\s*of\s*birth|date)\b/i.test(lbl)) {
      const isBirth = /birth|dob/i.test(lbl);
      return {
        fieldType: 'date',
        isBirthDate: isBirth,
        hint: 'Format: MM/DD/YYYY (just type the numbers—slashes are added automatically).',
        placeholder: 'MM/DD/YYYY',
        autocomplete: 'off',
        sensitive: isBirth,
        officeUse
      };
    }

    if (/\b(signature|signed)\b/i.test(lbl)) {
      return {
        fieldType: 'signature',
        hint: officeUse ? 'For therapist or office staff only.' : 'Type your full name to sign, or draw your signature.',
        placeholder: 'Type your full legal name',
        autocomplete: 'off',
        sensitive: true,
        officeUse
      };
    }

    if (/\b(phone|cell|mobile|telephone|fax)\b/i.test(lbl)) {
      return {
        fieldType: 'phone',
        hint: 'Type 10 digits—formatted automatically like (734) 555-1234.',
        placeholder: '(555) 555-5555',
        autocomplete: 'off',
        sensitive: false,
        officeUse
      };
    }

    if (/\b(e-?mail)\b/i.test(lbl)) {
      return {
        fieldType: 'email',
        hint: 'Enter your email address (for example, name@example.com).',
        placeholder: 'name@example.com',
        autocomplete: 'off',
        sensitive: false,
        officeUse
      };
    }

    if (/\b(card\s*number|credit\s*card)\b/i.test(lbl)) {
      return {
        fieldType: 'card',
        hint: 'Spaces are added every 4 digits so it is easier to read and verify. Never leaves your device.',
        placeholder: '1234 5678 9012 3456',
        autocomplete: 'off',
        sensitive: true,
        officeUse
      };
    }

    if (/\b(security\s*code|cvv|cvc)\b/i.test(lbl)) {
      return {
        fieldType: 'cvv',
        hint: '3-digit or 4-digit security code on your card.',
        placeholder: '123',
        autocomplete: 'off',
        sensitive: true,
        officeUse
      };
    }

    if (/^state$/i.test(lbl)) {
      return {
        fieldType: 'state',
        hint: '2-letter state abbreviation (for example, MI). Auto-capitalized.',
        placeholder: 'MI',
        autocomplete: 'off',
        sensitive: false,
        officeUse
      };
    }

    if (/\b(zip|postal)\b/i.test(lbl)) {
      return {
        fieldType: 'zip',
        hint: '5-digit ZIP code.',
        placeholder: '48130',
        autocomplete: 'off',
        sensitive: false,
        officeUse
      };
    }

    if (isMultiline) {
      return {
        fieldType: 'textarea',
        hint: 'Multi-line text box.',
        placeholder: '',
        autocomplete: 'off',
        sensitive: true,
        officeUse
      };
    }

    const isSensitiveText = /\b(ssn|social\s*security|account|routing|policy|member\s*id|id\s*number|group\s*number|diagnosis|medical|medication)\b/i.test(lbl);
    return {
      fieldType: 'text',
      hint: officeUse ? 'For therapist or office staff only.' : '',
      placeholder: '',
      autocomplete: 'off',
      sensitive: isSensitiveText,
      officeUse
    };
  }

  /* ------------------------------------------------------------------------
     5. Semantic Reading Block & Paragraph Reconstructor
     ------------------------------------------------------------------------ */
  function buildReadingBlocksFromRows(rows, pageWidth) {
    if (!rows.length) return [];
    const blocks = [];
    let currentPara = null;
    let currentList = null;

    const flushAll = () => {
      if (currentPara) {
        blocks.push(currentPara);
        currentPara = null;
      }
      if (currentList) {
        blocks.push(currentList);
        currentList = null;
      }
    };

    const isHeadingRow = (r, prevRow) => {
      const txt = r.fullText;
      if (txt.length > 95) return false;
      if (/[.?!]$/.test(txt) && txt.length > 45) return false;
      const isAllCaps = txt.length >= 4 && txt === txt.toUpperCase() && /[A-Z]/.test(txt);
      const isShortCentered = r.isCentered && txt.length <= 75;
      const isBoldShort = r.isBold && txt.length <= 75 && !/:/.test(txt.slice(0, 22));
      const isBigFont = r.fontSize >= 13.5 && txt.length <= 75;
      return isShortCentered || isBoldShort || isAllCaps || isBigFont;
    };

    const bulletRegex = /^([•●◦▪■\-*]|\bo)\s+(.+)$/;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const prev = i > 0 ? rows[i - 1] : null;
      const txt = r.fullText;
      if (!txt) continue;

      // Bullet item?
      const bMatch = txt.match(bulletRegex);
      if (bMatch) {
        if (currentPara) {
          blocks.push(currentPara);
          currentPara = null;
        }
        if (!currentList) {
          currentList = { kind: 'reading', isList: true, bullets: [], topY: r.y, lastY: r.y, fontSize: r.fontSize };
        }
        currentList.bullets.push(bMatch[2].trim());
        currentList.lastY = r.y;
        continue;
      }

      // Continuation of an active bullet item?
      if (currentList && prev && (prev.y - r.y) <= r.fontSize * 1.85 && !isHeadingRow(r, prev)) {
        const lastIdx = currentList.bullets.length - 1;
        currentList.bullets[lastIdx] += ' ' + txt;
        currentList.lastY = r.y;
        continue;
      }

      // Heading row?
      if (isHeadingRow(r, prev)) {
        flushAll();
        blocks.push({
          kind: 'heading',
          text: txt,
          topY: r.y,
          fontSize: r.fontSize
        });
        continue;
      }

      // Otherwise normal body text row — decide whether to merge into current paragraph
      if (currentList) {
        blocks.push(currentList);
        currentList = null;
      }

      const gap = prev ? (prev.y - r.y) : 999;
      const isContactKeyLine = /^(your therapist|work cell|email|office|phone|fax|address|billing)\b.*:/i.test(txt);
      const prevWasContact = currentPara && currentPara._isContact;

      if (currentPara && gap <= Math.max(r.fontSize * 1.75, 20) && !isContactKeyLine && !prevWasContact) {
        currentPara.paragraphs[currentPara.paragraphs.length - 1] += ' ' + txt;
        currentPara.lastY = r.y;
      } else if (currentPara && isContactKeyLine && prevWasContact && gap <= 24) {
        currentPara.paragraphs.push(txt);
        currentPara.lastY = r.y;
      } else {
        if (currentPara) blocks.push(currentPara);
        currentPara = {
          kind: 'reading',
          isList: false,
          paragraphs: [txt],
          topY: r.y,
          lastY: r.y,
          fontSize: r.fontSize,
          _isContact: isContactKeyLine
        };
      }
    }

    flushAll();

    // Group adjacent non-heading reading blocks into clean cohesive reading cards
    const grouped = [];
    for (const b of blocks) {
      const prev = grouped[grouped.length - 1];
      if (b.kind === 'reading' && prev && prev.kind === 'reading' && !b.isList && !prev.isList && (prev.lastY - b.topY) < 90) {
        prev.paragraphs.push(...b.paragraphs);
        prev.lastY = b.lastY;
      } else {
        grouped.push(b);
      }
    }

    return grouped;
  }

  function inferPageTitle(pageFlow, pageNum) {
    const firstHeading = pageFlow.find(it => it.kind === 'heading' && it.text.length >= 4);
    if (firstHeading) {
      // If there's a second heading right after an org name (and it's not a street address), prefer the form title
      const headings = pageFlow.filter(it => it.kind === 'heading').slice(0, 2);
      if (
        headings.length === 2 &&
        /llc|inc|counseling|clinic|services|center|medical/i.test(headings[0].text) &&
        !/^\d{2,6}\s/.test(headings[1].text)
      ) {
        return headings[1].text;
      }
      return firstHeading.text;
    }
    return 'Page ' + pageNum;
  }

  /* ------------------------------------------------------------------------
     6. Pertinent Info & Highlights Extractor (100% Local)
     ------------------------------------------------------------------------ */
  function extractKeyInfo(allPageTexts, pages) {
    const phones = new Map();
    const emails = new Set();
    const websites = new Set();
    const addresses = new Set();
    const feesAndPolicies = [];
    const cancelFeesFound = [];

    const phoneRegex = /(\(?\d{3}\)?[\s.\-]\d{3}[\s.\-]\d{4})/g;
    const emailRegex = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
    const webRegex = /\b(?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:com|org|gov|net|edu|io)(?:\/[^\s.,)]*)?/gi;
    const addrRegex = /\b\d{2,6}\s+[A-Z][a-zA-Z0-9.\s]{2,40}(?:Rd\.?|Road|St\.?|Street|Ave\.?|Avenue|Blvd\.?|Dr\.?|Drive|Ln\.?|Lane|Way|Ct\.?|Suite\s*\d+)[^\n]{0,40}\b[A-Z]{2}\s+\d{5}(?:-\d{4})?/g;

    for (const p of allPageTexts) {
      const flat = p.text.replace(/\s+/g, ' ');

      // Emails
      let m;
      while ((m = emailRegex.exec(flat)) !== null) {
        emails.add(m[0]);
      }

      // Websites (exclude email domains)
      while ((m = webRegex.exec(flat)) !== null) {
        const candidate = m[0];
        const beforeChar = flat[m.index - 1] || '';
        if (beforeChar === '@') continue;
        websites.add(candidate);
      }

      // Street addresses
      while ((m = addrRegex.exec(flat)) !== null) {
        addresses.add(m[0].trim());
      }

      // Phone numbers with clean word-boundary context (never truncated mid-word!)
      while ((m = phoneRegex.exec(flat)) !== null) {
        const num = m[1];
        if (!phones.has(num)) {
          const ctxStart = Math.max(0, m.index - 48);
          const ctxEnd = Math.min(flat.length, m.index + num.length + 28);
          let before = flat.slice(ctxStart, m.index);
          let after = flat.slice(m.index + num.length, ctxEnd);
          if (ctxStart > 0) before = before.replace(/^\S*\s+/, '');
          // Stop after snippet before a new label/email/sentence or trim cleanly on word boundary
          after = after.replace(/\s+(?:Email|Fax|Office|Address|Phone)\s*:.*/i, '');
          if (ctxEnd < flat.length) after = after.replace(/\s+\S*$/, '');
          after = after.replace(/[,;:\-]+$/, '');
          const snippet = (before + num + after).replace(/\s+/g, ' ').trim();
          phones.set(num, `${snippet} (Page ${p.pageNum})`);
        }
      }

      // Sentences mentioning fees, dollar amounts, percentages, cancellation, or deadlines
      const sentences = flat.split(/(?<=[.!?])\s+/);
      for (const s of sentences) {
        const clean = s.trim();
        if (clean.length < 18 || clean.length > 340) continue;
        if (/_{4,}/.test(clean)) continue; // skip form blank lines

        const hasMoney = /\$\s?\d[\d,]*(?:\.\d{2})?/.test(clean);
        const hasPercent = /\b\d+(?:\.\d+)?%/.test(clean);
        const hasKeyRule = /\b(no[\s-]?show|cancel(?:led|ation)?|24\s*hour|within\s+\d+\s+days|every\s+(?:monday|tuesday|wednesday|thursday|friday)|surcharge|copay|deductible|911|emergency)\b/i.test(clean);

        if (hasMoney || hasPercent || hasKeyRule) {
          feesAndPolicies.push({ pageNum: p.pageNum, text: clean });

          // Track cancellation/no-show fees specifically to catch contradictions!
          if (hasMoney && /no[\s-]?show|cancel/i.test(clean)) {
            const amtMatch = clean.match(/\$\s?(\d[\d,]*(?:\.\d{2})?)/);
            if (amtMatch) {
              cancelFeesFound.push({
                pageNum: p.pageNum,
                raw: '$' + amtMatch[1],
                numeric: parseFloat(amtMatch[1].replace(/,/g, ''))
              });
            }
          }
        }
      }
    }

    // Detect contradictory cancellation fees (like $50 on Page 1 vs $100.00 on Page 5!)
    const alerts = [];
    if (cancelFeesFound.length >= 2) {
      const uniqueNums = new Set(cancelFeesFound.map(c => c.numeric));
      if (uniqueNums.size >= 2) {
        const parts = cancelFeesFound.map(c => `${c.raw} on Page ${c.pageNum}`).join(' vs. ');
        alerts.push(`Heads up — different cancellation/no-show fees are mentioned in this document (${parts}). You may want to confirm which applies.`);
      }
    }

    // Deduplicate policies
    const seenPol = new Set();
    const uniquePolicies = [];
    for (const fp of feesAndPolicies) {
      const key = fp.text.toLowerCase().slice(0, 60);
      if (!seenPol.has(key)) {
        seenPol.add(key);
        uniquePolicies.push(fp);
      }
    }

    return {
      contacts: [
        ...Array.from(addresses).map(a => `Address: ${a}`),
        ...Array.from(phones.values()),
        ...Array.from(emails).map(e => `Email: ${e}`),
        ...Array.from(websites).map(w => `Website: ${w}`)
      ],
      policies: uniquePolicies.slice(0, 8),
      alerts,
      pageMap: pages.map(p => ({
        pageNum: p.pageNum,
        title: p.title,
        fieldCount: p.fieldCount,
        clientFieldCount: p.clientFieldCount
      }))
    };
  }

  return {
    analyzePdf
  };
})();
