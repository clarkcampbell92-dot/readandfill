/* ==========================================================================
   Read & Fill — Accessible UI Controller (V1 Launch Release)
   100% Private & Local: only display/voice preferences are saved locally;
   PDFs and form answers stay strictly in temporary memory and are zeroed
   when you click Clear & Start Over or close the tab.
   ========================================================================== */

(function () {
  'use strict';

  const VALID_THEMES = new Set(['theme-yellow-black', 'theme-white-black', 'theme-black-white', 'theme-cream']);
  const VALID_SIZES = new Set(['size-standard', 'size-large', 'size-xlarge', 'size-huge', 'size-massive']);
  const VALID_PREVIEWS = new Set(['preview-dark', 'preview-yellow', 'preview-normal']);

  const US_STATES = new Set([
    'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA',
    'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ',
    'NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT',
    'VA','WA','WV','WI','WY','DC','PR','VI','GU','AS','MP'
  ]);

  const state = {
    originalBytes: null,
    docModel: null,
    filledBytes: null,
    viewMode: 'all', // 'all' | 'focus' | 'read-only'
    showReading: true,
    hideOfficeUse: true,
    autoReadFocus: false,
    hoverSpeechEnabled: false,
    dyslexiaFriendly: false,
    voiceRate: 1.0,
    selectedVoiceURI: '',
    isLongSpeechActive: false,
    isSpeechPaused: false,
    speechChunks: [],
    speechChunkIndex: 0,
    speechModalTriggerBtn: null,
    speechReturnFocusEl: null,
    activeUtterance: null,
    speechStartTimer: null,
    focusIndex: 0,
    reviewFilter: 'filled',
    previewZoom: 1.25,
    previewFitWidth: false,
    previewContrast: 'preview-dark',
    lastSignatureText: '',
    lastSignatureDataUrl: '',
    lastSectionJumpIndex: -1,
    lastFocusedFieldId: '',
    isLoadingPdf: false,
    previewRenderToken: 0,
    speechSessionId: 0,
    loadToken: 0,
    isPreparingPreview: false,
    isRunningOcr: false,
    ocrToken: 0,
    ocrCachePages: {},
    ocrCacheLines: {},
    currentStep: 1,
    hasDownloadedLatest: false,
    announceTimer: null,
    recentTouchTime: 0,
    activeBlobUrls: new Set(),
    activePrintFrames: new Set(),
    activeCleanupTimers: new Set()
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    srAnnouncer: $('sr-announcer'),
    toggleSettingsBtn: $('toggle-settings-btn'),
    quickViewToggleBtn: $('quick-view-toggle-btn'),
    settingsDrawer: $('settings-drawer'),
    voiceSelect: $('voice-select'),
    testVoiceBtn: $('test-voice-btn'),
    toggleHoverSpeech: $('toggle-hover-speech'),
    toggleDyslexiaMode: $('toggle-dyslexia-mode'),
    presetHighContrastBtn: $('preset-high-contrast-btn'),
    presetStandardLightBtn: $('preset-standard-light-btn'),

    speechBar: $('speech-bar'),
    speechStatusLabel: $('speech-status-label'),
    rewindSpeechBtn: $('rewind-speech-btn'),
    pauseSpeechBtn: $('pause-speech-btn'),
    forwardSpeechBtn: $('forward-speech-btn'),
    stopSpeechBtn: $('stop-speech-btn'),

    step1: $('step-ind-1'),
    step2: $('step-ind-2'),
    step3: $('step-ind-3'),

    viewUpload: $('view-upload'),
    viewForm: $('view-form'),
    viewSave: $('view-save'),

    dropZone: $('drop-zone'),
    fileInput: $('pdf-file-input'),
    chooseFileBtn: $('choose-file-btn'),
    uploadStatus: $('upload-status'),
    uploadError: $('upload-error'),
    demoFlatBtn: $('demo-flat-btn'),
    demoAcroBtn: $('demo-acro-btn'),

    formErrorBanner: $('form-error-banner'),
    pdfTypeBadge: $('pdf-type-badge'),
    pdfStatsBadge: $('pdf-stats-badge'),
    docTitleHeading: $('doc-title-heading'),
    readWholeTopBtn: $('read-whole-top-btn'),
    jumpFirstFieldBtn: $('jump-first-field-btn'),
    startOverBtn: $('start-over-btn'),

    modeAllBtn: $('mode-all-btn'),
    modeFocusBtn: $('mode-focus-btn'),
    modeReadOnlyBtn: $('mode-read-only-btn'),
    jumpNextSectionBtn: $('jump-next-section-btn'),
    toggleFormOptionsBtn: $('toggle-form-options-btn'),
    formOptionsDrawer: $('form-options-drawer'),
    toggleReading: $('toggle-reading-blocks'),
    toggleHideOffice: $('toggle-hide-office'),
    officeUseToggleWrap: $('office-use-toggle-wrap'),
    toggleAutoRead: $('toggle-auto-read'),
    autoReadToggleWrap: $('auto-read-toggle-wrap'),

    progressWrap: $('progress-wrap'),
    progressText: $('progress-text'),
    progressPercent: $('progress-percent'),
    progressBar: $('progress-bar'),
    progressFill: $('progress-fill'),

    encryptedNotice: $('encrypted-notice'),
    xfaNotice: $('xfa-notice'),
    xfaNoticeText: $('xfa-notice-text'),
    signedPdfNotice: $('signed-pdf-notice'),
    prefilledNotice: $('prefilled-notice'),
    prefilledNoticeText: $('prefilled-notice-text'),
    prefilledReviewBtn: $('prefilled-review-btn'),
    prefilledCsvBtn: $('prefilled-csv-btn'),
    keyAlertHost: $('key-alert-host'),
    readerToolsPanel: $('reader-tools-panel'),
    exportAccessibleHtmlBtn: $('export-accessible-html-btn'),
    exportPlainTextBtn: $('export-plain-text-btn'),
    exportCsvBtn: $('export-csv-btn'),
    keyInfoPanel: $('key-info-panel'),
    keyInfoSummary: $('key-info-summary'),
    keyInfoBody: $('key-info-body'),
    scannedNotice: $('scanned-notice'),
    scannedChooseOtherBtn: $('scanned-choose-other-btn'),
    runOcrBtn: $('run-ocr-btn'),
    runOcrFirst5Btn: $('run-ocr-first5-btn'),
    cancelOcrBtn: $('cancel-ocr-btn'),
    ocrProgressWrap: $('ocr-progress-wrap'),
    ocrProgressText: $('ocr-progress-text'),
    ocrProgressPercent: $('ocr-progress-percent'),
    ocrProgressBar: $('ocr-progress-bar'),
    ocrProgressFill: $('ocr-progress-fill'),
    hybridScannedNotice: $('hybrid-scanned-notice'),
    hybridScannedText: $('hybrid-scanned-text'),
    runHybridOcrBtn: $('run-hybrid-ocr-btn'),
    ocrCompleteNotice: $('ocr-complete-notice'),

    wholeFormContainer: $('whole-form-container'),
    focusViewContainer: $('focus-view-container'),
    focusCounter: $('focus-counter'),
    focusCardHost: $('focus-card-host'),
    focusPrevBtn: $('focus-prev-btn'),
    focusNextBtn: $('focus-next-btn'),
    focusNextReadingBtn: $('focus-next-reading-btn'),
    focusNextSectionBtn: $('focus-next-section-btn'),
    focusNextUnfilledBtn: $('focus-next-unfilled-btn'),

    bottomSaveHeading: $('bottom-save-heading'),
    bottomSaveDesc: $('bottom-save-desc'),
    bottomExportHtmlBtn: $('bottom-export-html-btn'),
    previewPdfBtn: $('preview-pdf-btn'),
    floatingNextFieldBtn: $('floating-next-field-btn'),

    saveSummaryText: $('save-summary-text'),
    downloadAgainBtn: $('download-again-btn'),
    downloadSuccessBanner: $('download-success-banner'),
    writeWarningBanner: $('write-warning-banner'),
    sharePdfBtn: $('share-pdf-btn'),
    printPdfBtn: $('print-pdf-btn'),
    backToEditBtn: $('back-to-edit-btn'),
    clearAllBtn: $('clear-all-btn'),
    reviewFilterFilledBtn: $('review-filter-filled-btn'),
    reviewFilterEmptyBtn: $('review-filter-empty-btn'),
    readAllAnswersBtn: $('read-all-answers-btn'),
    step3ExportCsvBtn: $('step3-export-csv-btn'),
    incompleteWarningBox: $('incomplete-warning-box'),
    unsignedWarningBox: $('unsigned-warning-box'),
    answersReviewList: $('answers-review-list'),
    previewFitBtn: $('preview-fit-btn'),
    previewZoomOut: $('preview-zoom-out'),
    previewZoomIn: $('preview-zoom-in'),
    previewZoomLabel: $('preview-zoom-label'),
    previewPagesHost: $('preview-pages-host')
  };

  /* ------------------------------------------------------------------------
     Initialization & Preferences (strictly local, allowlisted)
     ------------------------------------------------------------------------ */
  function init() {
    if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    }
    // Only fall back to main-thread worker script when opened directly from local file:// disk
    if (location.protocol === 'file:' && !window.pdfjsWorker) {
      const s = document.createElement('script');
      s.src = 'vendor/pdf.worker.min.js';
      document.head.appendChild(s);
    }
    restoreDisplayPreferences();
    initVoices();
    bindToolbarControls();
    bindHoverSpeech();
    bindUploadHandlers();
    bindFormToolbarHandlers();
    bindSaveHandlers();
    bindGlobalShortcuts();
    bindStepHistory();
    initModalsAndConfig();
    initOfflineStatusAndPwa();
  }

  function announce(message) {
    if (!els.srAnnouncer || !message) return;
    clearTimeout(state.announceTimer);
    els.srAnnouncer.textContent = '';
    state.announceTimer = setTimeout(() => {
      els.srAnnouncer.textContent = message;
    }, 60);
  }

  function setButtonTextWithArrow(btn, labelText, arrowChar, position = 'end') {
    if (!btn) return;
    btn.textContent = '';
    const arrowSpan = document.createElement('span');
    arrowSpan.setAttribute('aria-hidden', 'true');
    arrowSpan.textContent = arrowChar;
    if (position === 'start') {
      btn.appendChild(arrowSpan);
      btn.appendChild(document.createTextNode(' ' + labelText));
    } else {
      btn.appendChild(document.createTextNode(labelText + ' '));
      btn.appendChild(arrowSpan);
    }
  }

  function getScrollBehavior() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  }

  function readMigratedPref(newKey, legacyKey) {
    try {
      const v = localStorage.getItem(newKey);
      if (v !== null) return v;
      if (legacyKey) {
        const old = localStorage.getItem(legacyKey);
        if (old !== null) {
          localStorage.setItem(newKey, old);
          localStorage.removeItem(legacyKey);
          return old;
        }
      }
    } catch (_) {}
    return null;
  }

  function restoreDisplayPreferences() {
    try {
      const savedTheme = readMigratedPref('readandfill_theme', 'clearform_theme');
      const savedSize = readMigratedPref('readandfill_size', 'clearform_size');
      const savedSpeed = readMigratedPref('readandfill_speed', 'clearform_speed');
      const savedVoice = readMigratedPref('readandfill_voice', 'clearform_voice');
      const savedHover = localStorage.getItem('readandfill_hover_speech');
      const savedDyslexia = localStorage.getItem('readandfill_dyslexia');
      const savedPreview = localStorage.getItem('readandfill_preview_contrast');

      if (savedTheme && VALID_THEMES.has(savedTheme)) applyTheme(savedTheme, false);
      if (savedSize && VALID_SIZES.has(savedSize)) applySize(savedSize, false);
      if (savedSpeed) {
        const parsed = parseFloat(savedSpeed);
        if (!Number.isNaN(parsed)) applyVoiceSpeed(Math.min(2.5, Math.max(0.5, parsed)), false);
      }
      if (savedVoice) state.selectedVoiceURI = savedVoice;

      state.hoverSpeechEnabled = savedHover === 'true';
      els.toggleHoverSpeech.checked = state.hoverSpeechEnabled;

      applyDyslexiaMode(savedDyslexia === 'true', false);

      if (savedPreview && VALID_PREVIEWS.has(savedPreview)) {
        applyPreviewContrast(savedPreview, false);
      } else {
        applyPreviewContrast('preview-dark', false);
      }
    } catch (_) {}
  }

  function applyTheme(themeClass, save = true) {
    if (!VALID_THEMES.has(themeClass)) return;
    const html = document.documentElement;
    VALID_THEMES.forEach(c => html.classList.remove(c));
    html.classList.add(themeClass);
    document.querySelectorAll('[data-theme]').forEach(btn => {
      const active = btn.dataset.theme === themeClass;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (save) {
      try { localStorage.setItem('readandfill_theme', themeClass); } catch (_) {}
    }
    syncQuickViewToggle();
  }

  function applySize(sizeClass, save = true) {
    if (!VALID_SIZES.has(sizeClass)) return;
    const html = document.documentElement;
    VALID_SIZES.forEach(c => html.classList.remove(c));
    html.classList.add(sizeClass);
    document.querySelectorAll('[data-size]').forEach(btn => {
      const active = btn.dataset.size === sizeClass;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (save) {
      try { localStorage.setItem('readandfill_size', sizeClass); } catch (_) {}
    }
    syncQuickViewToggle();
  }

  function syncQuickViewToggle() {
    const btn = els.quickViewToggleBtn;
    if (!btn) return;
    const html = document.documentElement;
    const isStandardLight = html.classList.contains('theme-black-white') && html.classList.contains('size-standard');
    btn.textContent = isStandardLight ? 'High-Contrast' : 'Standard View';
    btn.removeAttribute('aria-pressed');
    btn.setAttribute('aria-label', isStandardLight ? 'High-Contrast — switch back to large high-contrast view' : 'Standard View — switch to light mode');
  }

  function applyDyslexiaMode(enabled, save = true) {
    state.dyslexiaFriendly = Boolean(enabled);
    document.documentElement.classList.toggle('dyslexia-friendly', state.dyslexiaFriendly);
    if (els.toggleDyslexiaMode) els.toggleDyslexiaMode.checked = state.dyslexiaFriendly;
    if (save) {
      try { localStorage.setItem('readandfill_dyslexia', String(state.dyslexiaFriendly)); } catch (_) {}
    }
  }

  function applyVoiceSpeed(rate, save = true) {
    const safeRate = Math.min(2.5, Math.max(0.5, Number(rate) || 1.0));
    state.voiceRate = safeRate;
    document.querySelectorAll('[data-speed]').forEach(btn => {
      const active = Math.abs(parseFloat(btn.dataset.speed) - safeRate) < 0.05;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (save) {
      try { localStorage.setItem('readandfill_speed', String(safeRate)); } catch (_) {}
    }
  }

  function applyPreviewContrast(modeClass, save = true) {
    if (!VALID_PREVIEWS.has(modeClass)) return;
    state.previewContrast = modeClass;
    if (els.previewPagesHost) {
      VALID_PREVIEWS.forEach(c => els.previewPagesHost.classList.remove(c));
      els.previewPagesHost.classList.add(modeClass);
    }
    document.querySelectorAll('[data-preview-mode]').forEach(btn => {
      const active = btn.dataset.previewMode === modeClass;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (save) {
      try { localStorage.setItem('readandfill_preview_contrast', modeClass); } catch (_) {}
    }
  }

  /**
   * Privacy-strict voice picker: ONLY lists local on-device voices (localService === true)
   * so reading medical/SSN/card PDFs aloud NEVER sends text to Google/Microsoft cloud TTS.
   */
  function getLocalOnlyVoices() {
    if (!('speechSynthesis' in window)) return [];
    const all = window.speechSynthesis.getVoices() || [];
    return all.filter(v => v && v.localService === true);
  }

  function initVoices() {
    if (!('speechSynthesis' in window) || !els.voiceSelect) return;

    const populate = () => {
      const localVoices = getLocalOnlyVoices();
      els.voiceSelect.innerHTML = '';

      if (!localVoices.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No local on-device voice found';
        els.voiceSelect.appendChild(opt);
        return;
      }

      const sorted = [...localVoices].sort((a, b) => {
        const aEn = /^en/i.test(a.lang) ? 0 : 1;
        const bEn = /^en/i.test(b.lang) ? 0 : 1;
        if (aEn !== bEn) return aEn - bEn;
        return a.name.localeCompare(b.name);
      });

      const defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = `Default On-Device (${sorted[0].name})`;
      els.voiceSelect.appendChild(defOpt);

      sorted.forEach(v => {
        const opt = document.createElement('option');
        opt.value = v.voiceURI;
        opt.textContent = `${v.name} (${v.lang})`;
        if (state.selectedVoiceURI && v.voiceURI === state.selectedVoiceURI) {
          opt.selected = true;
        }
        els.voiceSelect.appendChild(opt);
      });
    };

    populate();
    window.speechSynthesis.onvoiceschanged = populate;
  }

  function bindToolbarControls() {
    els.toggleSettingsBtn.addEventListener('click', () => {
      const open = els.settingsDrawer.classList.toggle('hidden') === false;
      els.toggleSettingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      announce(open ? 'Display and voice settings expanded' : 'Display and voice settings collapsed');
    });

    const closeSettingsBtn = $('close-settings-btn');
    if (closeSettingsBtn) {
      closeSettingsBtn.addEventListener('click', () => {
        els.settingsDrawer.classList.add('hidden');
        els.toggleSettingsBtn.setAttribute('aria-expanded', 'false');
        els.toggleSettingsBtn.focus();
        announce('Display and voice settings collapsed');
      });
    }

    if (els.quickViewToggleBtn) {
      syncQuickViewToggle();
      els.quickViewToggleBtn.addEventListener('click', () => {
        const html = document.documentElement;
        const isStandardLight = html.classList.contains('theme-black-white') && html.classList.contains('size-standard');
        if (isStandardLight) {
          applyTheme('theme-yellow-black', true);
          applySize('size-large', true);
          applyPreviewContrast('preview-dark', true);
          announce('Switched back to High-Contrast Large View');
        } else {
          applyTheme('theme-black-white', true);
          applySize('size-standard', true);
          applyPreviewContrast('preview-normal', true);
          announce('Switched to Standard Light View');
        }
      });
    }

    document.querySelectorAll('[data-theme]').forEach(btn => {
      btn.addEventListener('click', () => {
        applyTheme(btn.dataset.theme, true);
        if (btn.dataset.theme === 'theme-black-white' || btn.dataset.theme === 'theme-cream') {
          applyPreviewContrast('preview-normal', true);
        } else {
          applyPreviewContrast('preview-dark', true);
        }
        announce('Color theme set to ' + btn.textContent.trim());
      });
    });

    document.querySelectorAll('[data-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        applySize(btn.dataset.size, true);
        announce('Text size set to ' + btn.textContent.trim());
      });
    });

    document.querySelectorAll('[data-speed]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rate = parseFloat(btn.dataset.speed) || 1.0;
        applyVoiceSpeed(rate, true);
        announce('Voice speed set to ' + btn.textContent.trim());
      });
    });

    els.voiceSelect.addEventListener('change', () => {
      state.selectedVoiceURI = els.voiceSelect.value;
      try { localStorage.setItem('readandfill_voice', state.selectedVoiceURI); } catch (_) {}
      announce('On-device voice updated');
    });

    els.testVoiceBtn.addEventListener('click', () => {
      speakLong('Hello! This is how Read and Fill will read your documents aloud using an on-device voice.', { focusControls: false });
    });

    if (els.toggleDyslexiaMode) {
      els.toggleDyslexiaMode.addEventListener('change', () => {
        applyDyslexiaMode(els.toggleDyslexiaMode.checked, true);
        announce(state.dyslexiaFriendly ? 'Dyslexia-friendly reading spacing turned on' : 'Dyslexia-friendly reading spacing turned off');
      });
    }

    if (els.presetHighContrastBtn) {
      els.presetHighContrastBtn.addEventListener('click', () => {
        applyTheme('theme-yellow-black', true);
        applySize('size-large', true);
        applyPreviewContrast('preview-dark', true);
        announce('Switched to High-Contrast Large view');
      });
    }

    if (els.presetStandardLightBtn) {
      els.presetStandardLightBtn.addEventListener('click', () => {
        applyTheme('theme-black-white', true);
        applySize('size-standard', true);
        applyPreviewContrast('preview-normal', true);
        announce('Switched to Standard Light view');
      });
    }

    els.toggleHoverSpeech.addEventListener('change', () => {
      state.hoverSpeechEnabled = els.toggleHoverSpeech.checked;
      try { localStorage.setItem('readandfill_hover_speech', String(state.hoverSpeechEnabled)); } catch (_) {}
      announce(state.hoverSpeechEnabled ? 'Mouse hover reading turned on' : 'Mouse hover reading turned off');
    });

    if (els.rewindSpeechBtn) els.rewindSpeechBtn.addEventListener('click', () => seekSpeechSeconds(-15));
    els.pauseSpeechBtn.addEventListener('click', togglePauseSpeech);
    if (els.forwardSpeechBtn) els.forwardSpeechBtn.addEventListener('click', () => seekSpeechSeconds(15));
    els.stopSpeechBtn.addEventListener('click', () => {
      stopSpeaking(true);
      announce('Stopped reading aloud');
    });
  }

  /* ------------------------------------------------------------------------
     Rock-Solid On-Device Speech Engine (Chunk-Based Pause/Resume & ±15s Seek)
     ------------------------------------------------------------------------ */
  function createUtterance(text) {
    const localVoices = getLocalOnlyVoices();
    if (!localVoices.length) return null; // Fail closed: never fall back to a cloud TTS voice!
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = state.voiceRate || 1.0;
    let chosen = null;
    if (state.selectedVoiceURI) {
      chosen = localVoices.find(v => v.voiceURI === state.selectedVoiceURI);
    }
    if (!chosen) {
      chosen = localVoices.find(v => /^en/i.test(v.lang)) || localVoices[0];
    }
    if (!chosen) return null;
    utter.voice = chosen;
    return utter;
  }

  function splitIntoSpeechChunks(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const rawSentences = clean.match(/[^.!?]+[.!?]*\s*/g) || [clean];
    const chunks = [];

    const pushWrapped = (str) => {
      let remaining = str.trim();
      while (remaining.length > 160) {
        let cut = remaining.lastIndexOf(',', 155);
        if (cut < 60) cut = remaining.lastIndexOf(' ', 155);
        if (cut < 40) cut = 155;
        chunks.push(remaining.slice(0, cut + 1).trim());
        remaining = remaining.slice(cut + 1).trim();
      }
      if (remaining) chunks.push(remaining);
    };

    let buf = '';
    for (const part of rawSentences) {
      if (part.length > 160) {
        if (buf.trim()) { chunks.push(buf.trim()); buf = ''; }
        pushWrapped(part);
      } else if ((buf + part).length > 160 && buf.trim()) {
        chunks.push(buf.trim());
        buf = part;
      } else {
        buf += part;
      }
    }
    if (buf.trim()) chunks.push(buf.trim());
    return chunks;
  }

  function speakLong(text, opts = {}) {
    if (!('speechSynthesis' in window) || !text) return;
    const prevFocus = document.activeElement;
    const shouldSaveFocus = prevFocus && prevFocus !== document.body && (!els.speechBar || !els.speechBar.contains(prevFocus));
    stopSpeaking(false);
    if (shouldSaveFocus) state.speechReturnFocusEl = prevFocus;

    const chunks = splitIntoSpeechChunks(text);
    if (!chunks.length) return;

    state.speechChunks = chunks;
    state.speechChunkIndex = 0;
    state.isLongSpeechActive = true;
    state.isSpeechPaused = false;
    state.speechModalTriggerBtn = opts.modalTriggerBtn || null;

    if (state.speechModalTriggerBtn) {
      state.speechModalTriggerBtn.textContent = 'Stop Reading';
    }

    playSpeechFromChunk(0);

    // Move focus to Pause button when reading on the main page so Spacebar pauses cleanly!
    if (!state.speechModalTriggerBtn && opts.focusControls !== false && els.pauseSpeechBtn) {
      setTimeout(() => {
        if (state.isLongSpeechActive && !document.querySelector('dialog[open]')) {
          els.pauseSpeechBtn.focus();
        }
      }, 70);
    }
  }

  function playSpeechFromChunk(startIdx) {
    if (!('speechSynthesis' in window) || !state.speechChunks.length) return;
    clearTimeout(state.speechStartTimer);
    window.speechSynthesis.cancel();
    state.speechSessionId += 1;
    const mySession = state.speechSessionId;

    state.speechChunkIndex = Math.max(0, Math.min(state.speechChunks.length - 1, startIdx));
    state.isLongSpeechActive = true;
    state.isSpeechPaused = false;
    updateSpeechBarUI();

    const speakCurrent = () => {
      if (mySession !== state.speechSessionId || state.isSpeechPaused) return;
      if (state.speechChunkIndex >= state.speechChunks.length) {
        stopSpeaking(true);
        return;
      }
      updateSpeechBarUI();
      const utter = createUtterance(state.speechChunks[state.speechChunkIndex]);
      if (!utter) {
        stopSpeaking(true);
        announce('No local on-device voice is installed in this browser. Read Aloud is disabled to protect your privacy.');
        return;
      }
      state.activeUtterance = utter; // keep strong ref so Chromium GC never kills onend!

      utter.onend = () => {
        if (mySession !== state.speechSessionId || state.isSpeechPaused) return;
        state.speechChunkIndex += 1;
        if (state.speechChunkIndex >= state.speechChunks.length) {
          stopSpeaking(true);
        } else {
          speakCurrent();
        }
      };

      utter.onerror = (ev) => {
        if (mySession !== state.speechSessionId) return;
        const code = ev && ev.error ? ev.error : '';
        if (code === 'canceled' || code === 'interrupted') return;
        stopSpeaking(true);
      };

      window.speechSynthesis.speak(utter);
    };

    // Short defer after cancel() avoids Chrome/Windows async cancel race
    state.speechStartTimer = setTimeout(speakCurrent, 55);
  }

  function seekSpeechSeconds(deltaSeconds) {
    if (!state.isLongSpeechActive || !state.speechChunks.length) return;
    const targetWords = Math.max(12, Math.round(Math.abs(deltaSeconds) * 2.5 * (state.voiceRate || 1.0)));
    const dir = deltaSeconds < 0 ? -1 : 1;
    let idx = state.speechChunkIndex;
    let wordsMoved = 0;

    while (wordsMoved < targetWords) {
      const nextIdx = idx + dir;
      if (nextIdx < 0) {
        idx = 0;
        break;
      }
      if (nextIdx >= state.speechChunks.length) {
        stopSpeaking(true);
        announce('Reached end of reading');
        return;
      }
      idx = nextIdx;
      wordsMoved += (state.speechChunks[idx] || '').split(/\s+/).filter(Boolean).length;
    }

    playSpeechFromChunk(idx);
  }

  function speakShort(text) {
    if (!('speechSynthesis' in window) || !text) return;
    if (state.isLongSpeechActive) return;
    const utter = createUtterance(text);
    if (!utter) return;
    window.speechSynthesis.cancel();
    state.activeUtterance = utter;
    window.speechSynthesis.speak(utter);
  }

  /**
   * Chunk-based Pause/Resume: cancels cleanly on pause and restarts from
   * current chunk on resume — 100% reliable across Chrome/Edge/Windows/iOS/Android.
   */
  function togglePauseSpeech() {
    if (!('speechSynthesis' in window) || !state.isLongSpeechActive) return;
    if (state.isSpeechPaused) {
      state.isSpeechPaused = false;
      playSpeechFromChunk(state.speechChunkIndex);
    } else {
      state.isSpeechPaused = true;
      state.speechSessionId += 1;
      clearTimeout(state.speechStartTimer);
      window.speechSynthesis.cancel();
      updateSpeechBarUI();
      announce('Reading paused');
    }
  }

  function stopSpeaking(restoreFocus = false) {
    const focusWasInSpeechBar = Boolean(els.speechBar && document.activeElement && els.speechBar.contains(document.activeElement));
    const returnEl = state.speechReturnFocusEl;
    state.speechSessionId += 1;
    clearTimeout(state.speechStartTimer);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (state.speechModalTriggerBtn) {
      state.speechModalTriggerBtn.textContent = 'Read Aloud';
      state.speechModalTriggerBtn = null;
    }
    state.activeUtterance = null;
    state.isLongSpeechActive = false;
    state.isSpeechPaused = false;
    state.speechChunks = [];
    state.speechChunkIndex = 0;
    state.speechReturnFocusEl = null;
    updateSpeechBarUI();

    if (restoreFocus && focusWasInSpeechBar && !document.querySelector('dialog[open]')) {
      if (returnEl && returnEl.isConnected && returnEl.offsetParent !== null) {
        try { returnEl.focus({ preventScroll: true }); } catch (_) {}
      } else {
        const mainEl = $('main-content');
        if (mainEl) {
          try { mainEl.focus({ preventScroll: true }); } catch (_) {}
        }
      }
    }
  }

  function updateSpeechBarUI() {
    const showDock = state.isLongSpeechActive && !state.speechModalTriggerBtn;
    els.speechBar.classList.toggle('hidden', !showDock);
    document.body.classList.toggle('speech-dock-open', showDock);

    if (showDock) {
      const total = Math.max(1, state.speechChunks.length);
      const cur = Math.min(total, state.speechChunkIndex + 1);
      const isNarrow = window.innerWidth <= 640;
      els.speechStatusLabel.textContent = state.isSpeechPaused
        ? `Paused (${cur}/${total})`
        : `Reading (${cur}/${total})`;
      els.pauseSpeechBtn.textContent = state.isSpeechPaused
        ? (isNarrow ? 'Resume' : 'Resume (Alt+P)')
        : (isNarrow ? 'Pause' : 'Pause (Alt+P)');
      if (els.stopSpeechBtn) els.stopSpeechBtn.textContent = isNarrow ? 'Stop' : 'Stop (Esc)';
    }
  }

  function bindHoverSpeech() {
    let hoverTimer = null;
    let lastSpokenEl = null;

    document.addEventListener('touchstart', () => {
      state.recentTouchTime = Date.now();
    }, { passive: true });

    document.addEventListener('mouseover', (e) => {
      if (!state.hoverSpeechEnabled) return;
      if (Date.now() - state.recentTouchTime < 800) return;
      const target = e.target.closest('button, [role="button"], summary, .toggle-chip, .choice-option');
      if (!target || target === lastSpokenEl || target.disabled) return;

      lastSpokenEl = target;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => {
        const label = (target.getAttribute('aria-label') || target.textContent || '').replace(/\s+/g, ' ').trim();
        if (label && label.length <= 140) {
          speakShort(label);
        }
      }, 160);
    });

    document.addEventListener('mouseout', (e) => {
      const target = e.target.closest('button, [role="button"], summary, .toggle-chip, .choice-option');
      if (target && target === lastSpokenEl) {
        if (!target.contains(e.relatedTarget)) {
          lastSpokenEl = null;
          clearTimeout(hoverTimer);
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Step Switching
     ------------------------------------------------------------------------ */
  function syncFloatingJumpVisibility() {
    if (!els.floatingNextFieldBtn) return;
    const onStep2 = !els.viewForm.classList.contains('hidden');
    const showFloat = onStep2 && state.viewMode === 'all' && Boolean(state.docModel) && getVisibleFields().length > 0;
    els.floatingNextFieldBtn.classList.toggle('hidden', !showFloat);
    document.body.classList.toggle('floating-jump-open', showFloat);
  }

  function bindStepHistory() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    try {
      if (!history.state || typeof history.state.rfStep !== 'number') {
        history.replaceState({ rfStep: 1 }, '');
      }
    } catch (_) {}

    window.addEventListener('popstate', (e) => {
      const targetStep = (e.state && typeof e.state.rfStep === 'number') ? e.state.rfStep : 1;
      if (targetStep === state.currentStep) return;

      // Step 3 -> Step 2 (Back / iPhone swipe / VoiceOver scrub returns safely to editing!)
      if (state.currentStep === 3 && targetStep === 2 && state.docModel) {
        setStep(2, true);
        if (els.docTitleHeading) {
          els.docTitleHeading.setAttribute('tabindex', '-1');
          els.docTitleHeading.focus();
        }
        announce('Returned to editing document');
        return;
      }

      // Step 2/3 -> Step 1: guard unsaved answers before wiping!
      if (targetStep === 1 && state.docModel) {
        const filledCount = getVisibleFields().filter(isFieldFilled).length;
        if (filledCount > 0) {
          const ok = window.confirm(`Go back and clear your ${filledCount} entered ${filledCount === 1 ? 'answer' : 'answers'}? Make sure you have already downloaded your filled PDF.`);
          if (!ok) {
            try { history.pushState({ rfStep: state.currentStep }, ''); } catch (_) {}
            return;
          }
        }
        clearAndReset(true);
      }
    });
  }

  function setStep(stepNumber, fromPopState = false, skipScroll = false) {
    stopSpeaking();
    const prevStep = state.currentStep;
    state.currentStep = stepNumber;
    if (!fromPopState && stepNumber > prevStep && (location.protocol === 'http:' || location.protocol === 'https:')) {
      try { history.pushState({ rfStep: stepNumber }, ''); } catch (_) {}
    }

    els.viewUpload.classList.toggle('hidden', stepNumber !== 1);
    els.viewForm.classList.toggle('hidden', stepNumber !== 2);
    els.viewSave.classList.toggle('hidden', stepNumber !== 3);

    const steps = [els.step1, els.step2, els.step3];
    steps.forEach((el, idx) => {
      const n = idx + 1;
      el.classList.toggle('current', n === stepNumber);
      el.classList.toggle('done', n < stepNumber);
      if (n === stepNumber) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });

    syncFloatingJumpVisibility();

    if (!skipScroll) {
      window.scrollTo({ top: 0, behavior: getScrollBehavior() });
    }
  }

  /* ------------------------------------------------------------------------
     Step 1: Open Local PDF & Sample PDFs
     ------------------------------------------------------------------------ */
  function setUploadBusy(busy) {
    state.isLoadingPdf = Boolean(busy);
    els.chooseFileBtn.disabled = busy;
    els.demoFlatBtn.disabled = busy;
    els.demoAcroBtn.disabled = busy;
  }

  function bindUploadHandlers() {
    els.fileInput.addEventListener('change', (e) => {
      if (state.isLoadingPdf) return;
      const files = e.target.files;
      if (files && files.length) loadUploadedFiles(files);
    });

    els.chooseFileBtn.addEventListener('click', () => {
      if (state.isLoadingPdf) return;
      els.fileInput.click();
    });

    ['dragenter', 'dragover'].forEach(evt => {
      els.dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        els.dropZone.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach(evt => {
      els.dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        els.dropZone.classList.remove('drag-over');
      });
    });

    els.dropZone.addEventListener('drop', (e) => {
      if (state.isLoadingPdf) return;
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) loadUploadedFiles(files);
    });

    if (els.wholeFormContainer) {
      els.wholeFormContainer.addEventListener('focusin', (e) => {
        const card = e.target && e.target.closest ? e.target.closest('.field-card') : null;
        if (card && card.id && card.id.startsWith('card_whole_')) {
          state.lastFocusedFieldId = card.id.slice('card_whole_'.length);
        }
      });
    }

    els.demoFlatBtn.addEventListener('click', async () => {
      showUploadStatus('Generating local sample clinic packet...');
      setUploadBusy(true);
      try {
        const buffer = await window.ClearFormDemos.createSampleFlatPdf();
        await processPdfBuffer(buffer, 'Sample-Clinic-Intake-Packet.pdf');
      } catch (err) {
        showUploadError(err.message);
      } finally {
        setUploadBusy(false);
      }
    });

    els.demoAcroBtn.addEventListener('click', async () => {
      showUploadStatus('Generating local sample fillable application...');
      setUploadBusy(true);
      try {
        const buffer = await window.ClearFormDemos.createSampleAcroFormPdf();
        await processPdfBuffer(buffer, 'Sample-Fillable-Application.pdf');
      } catch (err) {
        showUploadError(err.message);
      } finally {
        setUploadBusy(false);
      }
    });
  }

  function showUploadStatus(msg) {
    els.uploadError.classList.add('hidden');
    els.uploadError.textContent = '';
    els.uploadStatus.textContent = msg;
    els.uploadStatus.classList.remove('hidden');
  }

  function showUploadError(msg) {
    els.uploadStatus.classList.add('hidden');
    els.uploadStatus.textContent = '';
    els.uploadError.textContent = msg;
    els.uploadError.classList.remove('hidden');
  }

  function showFormError(msg) {
    if (!els.formErrorBanner) return;
    els.formErrorBanner.textContent = msg;
    els.formErrorBanner.classList.remove('hidden');
    els.formErrorBanner.scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
  }

  function clearFormError() {
    if (!els.formErrorBanner) return;
    els.formErrorBanner.textContent = '';
    els.formErrorBanner.classList.add('hidden');
  }

  function isSupportedImageFile(file) {
    if (!file) return false;
    const name = (file.name || '').toLowerCase();
    const type = (file.type || '').toLowerCase();
    return /\.(jpe?g|png|webp)$/.test(name) || type === 'image/jpeg' || type === 'image/png' || type === 'image/webp';
  }

  async function loadUploadedFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (files.length === 1 && !isSupportedImageFile(files[0])) {
      return loadUploadedFile(files[0]);
    }
    const imageFiles = files.filter(isSupportedImageFile);
    if (!imageFiles.length) {
      return loadUploadedFile(files[0]);
    }
    const totalSize = imageFiles.reduce((sum, f) => sum + (f.size || 0), 0);
    if (totalSize > 50 * 1024 * 1024) {
      showUploadError('Selected photos are larger than 50 MB total. Please open fewer photos at once.');
      els.fileInput.value = '';
      return;
    }
    if (!window.ReadAndFillOcr || typeof window.ReadAndFillOcr.imagesToPdfBuffer !== 'function') {
      showUploadError('Local photo reader is not available.');
      els.fileInput.value = '';
      return;
    }
    showUploadStatus(`Preparing ${imageFiles.length === 1 ? '"' + imageFiles[0].name + '"' : imageFiles.length + ' photos'} privately on your device...`);
    setUploadBusy(true);
    try {
      const converted = await window.ReadAndFillOcr.imagesToPdfBuffer(imageFiles);
      await processPdfBuffer(converted.buffer, converted.fileName, { autoOcr: true });
    } catch (err) {
      showUploadError(err.message || 'Unable to read those photo files. Please use JPG, PNG, or WebP.');
    } finally {
      setUploadBusy(false);
      els.fileInput.value = '';
    }
  }

  async function loadUploadedFile(file) {
    if (isSupportedImageFile(file)) {
      return loadUploadedFiles([file]);
    }
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      showUploadError('Please choose a PDF file (.pdf) or a photo (.jpg, .png, .webp).');
      els.fileInput.value = '';
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      showUploadError('This PDF is larger than 50 MB and may slow down your browser. Please use a smaller file.');
      els.fileInput.value = '';
      return;
    }
    showUploadStatus('Opening "' + file.name + '" privately on your device...');
    setUploadBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      await processPdfBuffer(buffer, file.name);
    } catch (err) {
      showUploadError(err.message || 'Unable to read that PDF file.');
    } finally {
      setUploadBusy(false);
      els.fileInput.value = '';
    }
  }

  async function processPdfBuffer(arrayBuffer, fileName, opts) {
    state.loadToken += 1;
    state.ocrToken += 1;
    state.isRunningOcr = false;
    state.ocrCachePages = {};
    state.ocrCacheLines = {};
    const myToken = state.loadToken;

    try {
      const model = await window.ClearFormAnalyzer.analyzePdf(arrayBuffer, fileName);
      if (myToken !== state.loadToken) return;

      zeroSensitiveMemoryBuffers();
      state.originalBytes = arrayBuffer;
      state.docModel = model;
      state.filledBytes = null;
      state.focusIndex = 0;
      state.reviewFilter = 'filled';
      state.lastSectionJumpIndex = -1;
      state.lastFocusedFieldId = '';
      state.lastSignatureText = '';
      state.lastSignatureDataUrl = '';
      state.hideOfficeUse = model.hasOfficeUseFields;
      els.toggleHideOffice.checked = state.hideOfficeUse;
      els.officeUseToggleWrap.classList.toggle('hidden', !model.hasOfficeUseFields);

      els.uploadStatus.classList.add('hidden');
      els.uploadStatus.textContent = '';
      els.uploadError.classList.add('hidden');
      els.uploadError.textContent = '';
      clearFormError();

      // If this PDF has zero fields, default cleanly to Reading Only view
      const visibleCount = model.fields.filter(f => !(state.hideOfficeUse && f.officeUse)).length;
      state.viewMode = visibleCount === 0 ? 'read-only' : 'all';

      renderDocumentScreen();
      setStep(2);

      if (opts && opts.autoOcr && model.pdfType === 'scanned') {
        els.docTitleHeading.setAttribute('tabindex', '-1');
        els.docTitleHeading.focus();
        announce(`Opened ${fileName}. Starting private on-device OCR to read text from your photo.`);
        runOnDeviceOcr();
        return;
      }

      const firstField = getVisibleFields()[0];
      const firstHint = firstField ? ` First field is ${firstField.label} on Page ${firstField.pageNum}.` : ' Reading-only document.';
      announce(
        `Opened ${fileName}. ${model.pdfTypeLabel} with ${model.numPages} pages and ${visibleCount} form fields.${firstHint}`
      );
      els.docTitleHeading.setAttribute('tabindex', '-1');
      els.docTitleHeading.focus();
    } catch (err) {
      if (myToken === state.loadToken) {
        showUploadError(err.message || 'Failed to analyze this PDF.');
      }
    }
  }

  /* ------------------------------------------------------------------------
     Step 2: Document Header, Reading Only / Whole / Focus Modes
     ------------------------------------------------------------------------ */
  function bindFormToolbarHandlers() {
    els.modeAllBtn.addEventListener('click', () => setViewMode('all'));
    els.modeFocusBtn.addEventListener('click', () => setViewMode('focus'));
    if (els.modeReadOnlyBtn) els.modeReadOnlyBtn.addEventListener('click', () => setViewMode('read-only'));

    if (els.readWholeTopBtn) els.readWholeTopBtn.addEventListener('click', readWholeDocumentAloud);
    els.jumpFirstFieldBtn.addEventListener('click', jumpToFirstFillableField);
    els.jumpNextSectionBtn.addEventListener('click', jumpToNextFillableSection);
    if (els.floatingNextFieldBtn) els.floatingNextFieldBtn.addEventListener('click', jumpToNextFillableField);
    if (els.focusNextReadingBtn) els.focusNextReadingBtn.addEventListener('click', jumpToNextReadingSection);
    els.focusNextSectionBtn.addEventListener('click', jumpToNextFillableSection);

    els.toggleFormOptionsBtn.addEventListener('click', () => {
      const open = els.formOptionsDrawer.classList.toggle('hidden') === false;
      els.toggleFormOptionsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      announce(open ? 'More options expanded' : 'More options collapsed');
    });

    els.toggleReading.addEventListener('change', () => {
      state.showReading = els.toggleReading.checked;
      state.focusIndex = 0;
      renderActiveView();
      announce(state.showReading ? 'Showing reading paragraphs' : 'Hiding reading paragraphs');
    });

    els.toggleHideOffice.addEventListener('change', () => {
      state.hideOfficeUse = els.toggleHideOffice.checked;
      state.focusIndex = 0;
      renderDocumentScreen();
      announce(state.hideOfficeUse ? 'Hiding office-use fields' : 'Showing office-use fields');
    });

    els.toggleAutoRead.addEventListener('change', () => {
      state.autoReadFocus = els.toggleAutoRead.checked;
      if (!state.autoReadFocus) stopSpeaking();
    });

    els.focusPrevBtn.addEventListener('click', () => moveFocus(-1));
    els.focusNextBtn.addEventListener('click', () => moveFocus(1));
    els.focusNextUnfilledBtn.addEventListener('click', jumpToNextUnfilledFocusItem);

    els.startOverBtn.addEventListener('click', confirmClearAndReset);
    els.previewPdfBtn.addEventListener('click', () => openReviewAndPreview());

    if (els.exportAccessibleHtmlBtn) els.exportAccessibleHtmlBtn.addEventListener('click', downloadAccessibleHtml);
    if (els.bottomExportHtmlBtn) els.bottomExportHtmlBtn.addEventListener('click', downloadAccessibleHtml);
    if (els.exportPlainTextBtn) els.exportPlainTextBtn.addEventListener('click', downloadPlainText);
    if (els.exportCsvBtn) els.exportCsvBtn.addEventListener('click', downloadAnswersCsv);
    if (els.prefilledCsvBtn) els.prefilledCsvBtn.addEventListener('click', downloadAnswersCsv);
    if (els.prefilledReviewBtn) els.prefilledReviewBtn.addEventListener('click', () => openReviewAndPreview());
    if (els.scannedChooseOtherBtn) els.scannedChooseOtherBtn.addEventListener('click', () => clearAndReset());
    if (els.runOcrBtn) els.runOcrBtn.addEventListener('click', () => runOnDeviceOcr());
    if (els.runOcrFirst5Btn) els.runOcrFirst5Btn.addEventListener('click', () => runOnDeviceOcr(5));
    if (els.runHybridOcrBtn) els.runHybridOcrBtn.addEventListener('click', () => runOnDeviceOcr());
    if (els.cancelOcrBtn) els.cancelOcrBtn.addEventListener('click', cancelOnDeviceOcr);
  }

  function updateOcrProgressUi(message, percent) {
    if (!els.ocrProgressWrap) return;
    const pct = Math.max(0, Math.min(100, Math.round(percent || 0)));
    els.ocrProgressWrap.classList.remove('hidden');
    if (els.ocrProgressText) els.ocrProgressText.textContent = message || 'Reading scanned pages privately...';
    if (els.ocrProgressPercent) els.ocrProgressPercent.textContent = pct + '%';
    if (els.ocrProgressBar) els.ocrProgressBar.setAttribute('aria-valuenow', String(pct));
    if (els.ocrProgressFill) els.ocrProgressFill.style.width = pct + '%';
  }

  function getStableFieldKey(f) {
    if (f.acroName) return 'acro::' + f.acroName;
    const x = f.rect ? f.rect.x : ((f.segments && f.segments[0] && f.segments[0].x) || 0);
    const y = f.rect ? f.rect.y : ((f.segments && f.segments[0] && f.segments[0].y) || 0);
    return `pos::${f.pageIndex || 0}::${Math.round(x / 8)}::${Math.round(y / 8)}::${f.fieldType || 'text'}`;
  }

  function cancelOnDeviceOcr() {
    if (!state.isRunningOcr) return;
    state.ocrToken += 1;
    state.isRunningOcr = false;
    if (window.ReadAndFillOcr) window.ReadAndFillOcr.terminateWorker();
    if (els.runOcrBtn) els.runOcrBtn.disabled = false;
    if (els.runOcrFirst5Btn) els.runOcrFirst5Btn.disabled = false;
    if (els.runHybridOcrBtn) els.runHybridOcrBtn.disabled = false;
    if (els.cancelOcrBtn) els.cancelOcrBtn.classList.add('hidden');
    if (els.ocrProgressWrap) els.ocrProgressWrap.classList.add('hidden');
    if (els.runOcrBtn && els.runOcrBtn.offsetParent !== null) els.runOcrBtn.focus();
    else if (els.docTitleHeading) {
      els.docTitleHeading.setAttribute('tabindex', '-1');
      els.docTitleHeading.focus();
    }
    announce('Cancelled on-device OCR.');
  }

  async function runOnDeviceOcr(maxPages) {
    if (!state.originalBytes || !state.docModel || state.isRunningOcr) return;
    if (!window.ReadAndFillOcr || typeof window.ReadAndFillOcr.recognizePdfPages !== 'function') {
      showFormError('On-device OCR engine is not loaded.');
      return;
    }

    clearFormError();
    state.ocrToken += 1;
    const myOcrToken = state.ocrToken;
    const myLoadToken = state.loadToken;
    state.isRunningOcr = true;

    const pendingIndices = Array.isArray(state.docModel.scannedPageIndices) && state.docModel.scannedPageIndices.length
      ? state.docModel.scannedPageIndices.slice()
      : Array.from({ length: state.docModel.numPages }, (_, i) => i);
    const targetIndices = (typeof maxPages === 'number' && maxPages > 0)
      ? pendingIndices.slice(0, maxPages)
      : pendingIndices;

    // Ensure progress card is visible even for hybrid PDFs
    if (els.scannedNotice) els.scannedNotice.classList.remove('hidden');
    if (els.hybridScannedNotice) els.hybridScannedNotice.classList.add('hidden');
    if (els.runOcrBtn) els.runOcrBtn.disabled = true;
    if (els.runOcrFirst5Btn) els.runOcrFirst5Btn.disabled = true;
    if (els.runHybridOcrBtn) els.runHybridOcrBtn.disabled = true;
    if (els.cancelOcrBtn) els.cancelOcrBtn.classList.remove('hidden');
    updateOcrProgressUi('Starting private on-device OCR...', 3);
    announce(`Starting private on-device OCR for ${targetIndices.length} ${targetIndices.length === 1 ? 'page' : 'pages'}. Nothing leaves your device.`);

    try {
      const res = await window.ReadAndFillOcr.recognizePdfPages(
        state.originalBytes,
        targetIndices,
        (info) => {
          if (myOcrToken !== state.ocrToken) return;
          updateOcrProgressUi(info.message, info.percent);
          if (info.stage === 'page-start' && info.totalPages > 1) {
            announce(`Reading page ${info.pageIndex} of ${info.totalPages}`);
          }
        },
        () => myOcrToken !== state.ocrToken || myLoadToken !== state.loadToken
      );

      if (res.cancelled || myOcrToken !== state.ocrToken || myLoadToken !== state.loadToken) return;

      Object.assign(state.ocrCachePages, res.ocrPages || {});
      Object.assign(state.ocrCacheLines, res.ocrLines || {});

      const newModel = await window.ClearFormAnalyzer.analyzePdf(
        state.originalBytes,
        state.docModel.fileName,
        { ocrPages: state.ocrCachePages, ocrLines: state.ocrCacheLines }
      );
      if (myOcrToken !== state.ocrToken || myLoadToken !== state.loadToken) return;

      // Preserve ALL user-edited answers (including flat/OCR fields AND explicit clears!) across OCR re-runs
      const prevEditsByKey = new Map();
      if (state.docModel && Array.isArray(state.docModel.fields)) {
        state.docModel.fields.forEach(f => {
          if (f.userEdited || f.value !== f.initialValue || Boolean(f.signatureDataUrl)) {
            prevEditsByKey.set(getStableFieldKey(f), {
              value: f.value,
              userEdited: true,
              signatureMode: f.signatureMode,
              signatureDataUrl: f.signatureDataUrl
            });
          }
        });
      }
      if (prevEditsByKey.size > 0) {
        newModel.fields.forEach(f => {
          const key = getStableFieldKey(f);
          if (prevEditsByKey.has(key)) {
            Object.assign(f, prevEditsByKey.get(key));
          }
        });
      }

      state.docModel = newModel;
      state.filledBytes = null;
      state.focusIndex = 0;
      state.hideOfficeUse = newModel.hasOfficeUseFields;
      els.toggleHideOffice.checked = state.hideOfficeUse;
      els.officeUseToggleWrap.classList.toggle('hidden', !newModel.hasOfficeUseFields);

      const visibleCount = newModel.fields.filter(f => !(state.hideOfficeUse && f.officeUse)).length;
      state.viewMode = visibleCount === 0 ? 'read-only' : 'all';

      renderDocumentScreen();

      if (newModel.pdfType === 'scanned') {
        showFormError('On-device OCR could not find readable printed text in this scan. Make sure the photo is bright, sharp, and upright.');
        announce('On-device OCR could not detect readable printed text.');
        if (els.runOcrBtn && els.runOcrBtn.offsetParent !== null) els.runOcrBtn.focus();
      } else {
        announce(`Private on-device OCR finished. Found ${visibleCount} form ${visibleCount === 1 ? 'field' : 'fields'} and readable text.`);
        els.docTitleHeading.setAttribute('tabindex', '-1');
        els.docTitleHeading.focus();
      }
    } catch (err) {
      if (myOcrToken === state.ocrToken) {
        showFormError('On-device OCR failed: ' + (err.message || err));
        announce('On-device OCR failed.');
        if (els.runOcrBtn && els.runOcrBtn.offsetParent !== null) els.runOcrBtn.focus();
      }
    } finally {
      if (myOcrToken === state.ocrToken) {
        state.isRunningOcr = false;
        if (els.runOcrBtn) els.runOcrBtn.disabled = false;
        if (els.runOcrFirst5Btn) els.runOcrFirst5Btn.disabled = false;
        if (els.runHybridOcrBtn) els.runHybridOcrBtn.disabled = false;
        if (els.cancelOcrBtn) els.cancelOcrBtn.classList.add('hidden');
        if (els.ocrProgressWrap) els.ocrProgressWrap.classList.add('hidden');
      }
    }
  }

  function syncModeButtons() {
    const isAll = state.viewMode === 'all';
    const isFocus = state.viewMode === 'focus';
    const isReadOnly = state.viewMode === 'read-only';

    els.modeAllBtn.classList.toggle('active', isAll);
    els.modeAllBtn.setAttribute('aria-pressed', isAll ? 'true' : 'false');
    els.modeFocusBtn.classList.toggle('active', isFocus);
    els.modeFocusBtn.setAttribute('aria-pressed', isFocus ? 'true' : 'false');
    if (els.modeReadOnlyBtn) {
      els.modeReadOnlyBtn.classList.toggle('active', isReadOnly);
      els.modeReadOnlyBtn.setAttribute('aria-pressed', isReadOnly ? 'true' : 'false');
    }

    els.wholeFormContainer.classList.toggle('hidden', isFocus);
    els.focusViewContainer.classList.toggle('hidden', !isFocus);
    els.autoReadToggleWrap.classList.toggle('hidden', !isFocus);

    const hasFields = getVisibleFields().length > 0;
    const isScanned = Boolean(state.docModel && state.docModel.pdfType === 'scanned');
    const hideFormChrome = isReadOnly || !hasFields;
    if (els.progressWrap) els.progressWrap.classList.toggle('hidden', hideFormChrome);
    // Hide top-bar "Next Fillable Section" when Focus Mode already displays it directly above the card
    if (els.jumpNextSectionBtn) els.jumpNextSectionBtn.classList.toggle('hidden', hideFormChrome || isFocus);
    if (els.jumpFirstFieldBtn) els.jumpFirstFieldBtn.classList.toggle('hidden', hideFormChrome);
    if (els.focusNextSectionBtn) els.focusNextSectionBtn.classList.toggle('hidden', !hasFields);
    if (els.focusNextUnfilledBtn) els.focusNextUnfilledBtn.classList.toggle('hidden', !hasFields);
    syncFloatingJumpVisibility();

    // Adapt chrome cleanly for Scanned vs Reading-Only vs Form-Filling users
    const modeToolbar = document.querySelector('.mode-toolbar');
    if (modeToolbar) modeToolbar.classList.toggle('hidden', isScanned);
    if (els.readWholeTopBtn) els.readWholeTopBtn.classList.toggle('hidden', isScanned);
    if (els.readerToolsPanel) els.readerToolsPanel.classList.toggle('hidden', isScanned);
    if (els.keyInfoPanel) els.keyInfoPanel.classList.toggle('hidden', isScanned);

    const bottomSaveCard = $('bottom-save-card');
    if (bottomSaveCard) bottomSaveCard.classList.toggle('hidden', isScanned);
    if (els.bottomSaveHeading && els.bottomSaveDesc && els.bottomExportHtmlBtn) {
      if (hideFormChrome) {
        els.bottomSaveHeading.textContent = 'Finished reading this PDF?';
        els.bottomSaveDesc.textContent = 'Save a screen-reader-friendly copy (.html) or open another PDF.';
        els.bottomExportHtmlBtn.classList.remove('hidden');
        els.previewPdfBtn.classList.toggle('hidden', !hasFields);
      } else {
        els.bottomSaveHeading.textContent = 'Finished filling out the form?';
        els.bottomSaveDesc.textContent = 'Review your answers and check the filled PDF preview before downloading.';
        els.bottomExportHtmlBtn.classList.add('hidden');
        els.previewPdfBtn.classList.remove('hidden');
      }
    }
  }

  function setViewMode(mode) {
    if (mode === 'focus' && state.lastFocusedFieldId) {
      const items = getFocusItems();
      const idx = items.findIndex(it => it.kind === 'field' && it.id === state.lastFocusedFieldId);
      if (idx >= 0) state.focusIndex = idx;
    }
    state.viewMode = mode;
    syncModeButtons();
    renderActiveView();
    const label = mode === 'focus' ? 'One at a Time view' : mode === 'read-only' ? 'Reading Only view' : 'Whole Document view';
    announce('Switched to ' + label);
  }

  function renderDocumentScreen() {
    const model = state.docModel;
    els.pdfTypeBadge.textContent = model.pdfTypeLabel;
    const visibleFields = getVisibleFields();
    const totalFields = visibleFields.length;
    els.pdfStatsBadge.textContent = `${model.numPages} ${model.numPages === 1 ? 'Page' : 'Pages'} · ${totalFields} ${totalFields === 1 ? 'Field' : 'Fields'}`;
    els.docTitleHeading.textContent = model.fileName;

    if (visibleFields.length > 0) {
      const first = visibleFields[0];
      setButtonTextWithArrow(els.jumpFirstFieldBtn, `Start Filling (Page ${first.pageNum}: ${truncate(first.label, 18)})`, '\u2193');
    }

    if (els.encryptedNotice) {
      els.encryptedNotice.classList.toggle('hidden', !model.isEncrypted);
    }
    if (els.xfaNotice) {
      els.xfaNotice.classList.toggle('hidden', !model.hasXfa);
      if (model.hasXfa && els.xfaNoticeText) {
        els.xfaNoticeText.textContent = visibleFields.length === 0
          ? 'This dynamic Adobe XFA form contains no browser-editable fields. To fill it out, open it in Adobe Reader (or print the blank form to a standard PDF first).'
          : 'Some government or IRS forms use Adobe-only XFA formatting that browsers cannot fully edit. Check the visual preview on Step 3 before sending—if answers are missing, print the blank PDF to a standard PDF first or use Adobe Reader.';
      }
    }
    if (els.signedPdfNotice) {
      els.signedPdfNotice.classList.toggle('hidden', !model.hasSignedSignature);
    }
    if (els.prefilledNotice && els.prefilledNoticeText) {
      const preFilledCount = visibleFields.filter(f => {
        const iv = f.initialValue;
        return iv === true || (typeof iv === 'string' && iv.trim().length > 0);
      }).length;
      if (preFilledCount > 0) {
        els.prefilledNoticeText.textContent = `This PDF already contains ${preFilledCount} completed ${preFilledCount === 1 ? 'answer' : 'answers'}. Read them cleanly or export straight to Excel / CSV.`;
        els.prefilledNotice.classList.remove('hidden');
      } else {
        els.prefilledNotice.classList.add('hidden');
      }
    }
    const isScannedDoc = model.pdfType === 'scanned';
    els.scannedNotice.classList.toggle('hidden', !isScannedDoc);
    if (els.runOcrFirst5Btn) {
      els.runOcrFirst5Btn.classList.toggle('hidden', !isScannedDoc || model.numPages <= 5);
    }
    if (els.hybridScannedNotice && els.hybridScannedText) {
      const remScanned = !isScannedDoc && Array.isArray(model.scannedPageIndices) ? model.scannedPageIndices : [];
      if (remScanned.length > 0) {
        const pageList = remScanned.slice(0, 6).map(i => i + 1).join(', ') + (remScanned.length > 6 ? '…' : '');
        els.hybridScannedText.textContent = `${remScanned.length} ${remScanned.length === 1 ? 'page' : 'pages'} in this PDF appear to be scanned images (Page ${pageList}). Read them privately on your device?`;
        els.hybridScannedNotice.classList.remove('hidden');
      } else {
        els.hybridScannedNotice.classList.add('hidden');
      }
    }
    if (els.ocrCompleteNotice) {
      els.ocrCompleteNotice.classList.toggle('hidden', !model.usedOcr);
    }

    if (els.readerToolsPanel) {
      els.readerToolsPanel.open = (totalFields === 0 || state.viewMode === 'read-only') && model.pdfType !== 'scanned';
    }

    syncModeButtons();
    renderKeyInfoPanel(model.keyInfo);
    updateProgress();
    renderActiveView();
  }

  function renderKeyInfoPanel(keyInfo) {
    els.keyAlertHost.innerHTML = '';
    if (keyInfo.alerts && keyInfo.alerts.length) {
      els.keyAlertHost.classList.remove('hidden');
      keyInfo.alerts.forEach(alertText => {
        const div = document.createElement('div');
        div.className = 'key-alert';
        div.style.marginBottom = '18px';
        div.setAttribute('role', 'note');
        div.textContent = alertText;
        els.keyAlertHost.appendChild(div);
      });
    } else {
      els.keyAlertHost.classList.add('hidden');
    }

    const cCount = (keyInfo.contacts || []).length;
    const pCount = (keyInfo.policies || []).length;
    els.keyInfoSummary.textContent = `Key Info, Contacts & Page Jump Map (${cCount} contacts, ${pCount} policies)`;
    els.keyInfoPanel.open = false;

    const host = els.keyInfoBody;
    host.innerHTML = '';

    if (keyInfo.pageMap && keyInfo.pageMap.length) {
      const grp = document.createElement('div');
      grp.className = 'key-info-group';
      const h3 = document.createElement('h3');
      h3.textContent = 'Document Map (Jump to Page)';
      grp.appendChild(h3);

      const jumpList = document.createElement('div');
      jumpList.className = 'page-jump-list';
      keyInfo.pageMap.forEach(pm => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'action-btn secondary small-btn';
        const cnt = state.hideOfficeUse ? pm.clientFieldCount : pm.fieldCount;
        const tag = cnt > 0 ? `${cnt} ${cnt === 1 ? 'field' : 'fields'}` : 'Read-only';
        btn.textContent = `Page ${pm.pageNum}: ${truncate(pm.title, 28)} (${tag})`;
        btn.addEventListener('click', () => jumpToPage(pm.pageNum));
        jumpList.appendChild(btn);
      });
      grp.appendChild(jumpList);
      host.appendChild(grp);
    }

    if (keyInfo.contacts && keyInfo.contacts.length) {
      const grp = document.createElement('div');
      grp.className = 'key-info-group';
      const h3 = document.createElement('h3');
      h3.textContent = 'Contacts & Locations Found';
      grp.appendChild(h3);

      const ul = document.createElement('ul');
      ul.className = 'key-info-list';
      keyInfo.contacts.forEach(c => {
        const li = document.createElement('li');
        li.textContent = c;
        ul.appendChild(li);
      });
      grp.appendChild(ul);
      host.appendChild(grp);
    }

    if (keyInfo.policies && keyInfo.policies.length) {
      const grp = document.createElement('div');
      grp.className = 'key-info-group';
      const h3 = document.createElement('h3');
      h3.textContent = 'Fees, Deadlines & Key Policies';
      grp.appendChild(h3);

      const ul = document.createElement('ul');
      ul.className = 'key-info-list';
      keyInfo.policies.forEach(p => {
        const li = document.createElement('li');
        li.textContent = `Page ${p.pageNum}: ${p.text}`;
        ul.appendChild(li);
      });
      grp.appendChild(ul);

      const readAllBtn = document.createElement('button');
      readAllBtn.type = 'button';
      readAllBtn.className = 'action-btn secondary small-btn';
      readAllBtn.style.marginTop = '12px';
      readAllBtn.textContent = 'Read Key Policies Aloud';
      readAllBtn.addEventListener('click', () => {
        speakLong(keyInfo.policies.map(p => p.text).join('. '));
      });
      grp.appendChild(readAllBtn);

      host.appendChild(grp);
    }

    if (!host.children.length) {
      const p = document.createElement('p');
      p.textContent = 'No special contact numbers or fee policies were detected automatically.';
      host.appendChild(p);
    }
  }

  /* ------------------------------------------------------------------------
     Smart Navigation: First Field, Next Fillable, Next Reading, Skip Optional
     ------------------------------------------------------------------------ */
  function jumpToFirstFillableField() {
    if (!state.docModel) return;
    if (state.viewMode === 'read-only') {
      state.viewMode = 'all';
      syncModeButtons();
      renderWholeFormView();
    }
    if (state.viewMode === 'focus') {
      const items = getFocusItems();
      const idx = items.findIndex(it => it.kind === 'field');
      if (idx >= 0) {
        state.focusIndex = idx;
        renderFocusView(true);
      }
    } else {
      const firstField = getVisibleFields()[0];
      if (!firstField) return;
      focusWholeFormField(firstField.id);
    }
  }

  function getFillableSectionStarts() {
    const visible = getVisibleFields();
    const starts = [];
    let lastKey = null;
    for (const f of visible) {
      const key = `${f.pageNum}::${f.section || ''}`;
      if (key !== lastKey) {
        starts.push({ key, field: f });
        lastKey = key;
      }
    }
    return starts;
  }

  function jumpToNextFillableSection() {
    if (!state.docModel) return;
    if (state.viewMode === 'read-only') {
      if (!getVisibleFields().length) {
        announce('This PDF has no fillable fields.');
        return;
      }
      state.viewMode = 'all';
      syncModeButtons();
      renderWholeFormView();
    }

    if (state.viewMode === 'focus') {
      const items = getFocusItems();
      if (!items.length) return;
      const cur = items[state.focusIndex];
      const curKey = cur && cur.kind === 'field' ? `${cur.pageNum}::${cur.section || ''}` : null;

      for (let i = state.focusIndex + 1; i < items.length; i++) {
        const it = items[i];
        if (it.kind !== 'field') continue;
        const key = `${it.pageNum}::${it.section || ''}`;
        if (key !== curKey) {
          state.focusIndex = i;
          renderFocusView(true);
          announce(`Moved to ${it.section ? it.section + ', ' : ''}${it.label}`);
          return;
        }
      }
      const firstIdx = items.findIndex(it => it.kind === 'field');
      if (firstIdx >= 0) {
        state.focusIndex = firstIdx;
        renderFocusView(true);
      }
    } else {
      const starts = getFillableSectionStarts();
      if (!starts.length) return;
      const activeCard = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.field-card') : null;
      let curFieldId = (activeCard && activeCard.id && activeCard.id.startsWith('card_whole_'))
        ? activeCard.id.slice('card_whole_'.length)
        : '';
      if (!curFieldId && state.lastFocusedFieldId) {
        const lastCard = document.getElementById('card_whole_' + state.lastFocusedFieldId);
        if (lastCard) {
          const r = lastCard.getBoundingClientRect();
          if (r.bottom > 0 && r.top < window.innerHeight) curFieldId = state.lastFocusedFieldId;
        }
      }
      if (curFieldId) {
        const visible = getVisibleFields();
        const curField = visible.find(f => f.id === curFieldId);
        if (curField) {
          const curKey = `${curField.pageNum}::${curField.section || ''}`;
          const curStartIdx = starts.findIndex(s => s.key === curKey);
          if (curStartIdx >= 0) {
            state.lastSectionJumpIndex = (curStartIdx + 1) % starts.length;
            const dest = starts[state.lastSectionJumpIndex].field;
            focusWholeFormField(dest.id);
            announce(`Moved to ${dest.section ? dest.section + ', ' : ''}${dest.label}`);
            return;
          }
        }
      }
      state.lastSectionJumpIndex = (state.lastSectionJumpIndex + 1) % starts.length;
      const dest = starts[state.lastSectionJumpIndex].field;
      focusWholeFormField(dest.id);
      announce(`Moved to ${dest.section ? dest.section + ', ' : ''}${dest.label}`);
    }
  }

  function jumpToNextReadingSection() {
    if (!state.docModel || state.viewMode !== 'focus') return;
    const items = getFocusItems();
    if (!items.length) return;
    for (let offset = 1; offset <= items.length; offset++) {
      const idx = (state.focusIndex + offset) % items.length;
      if (items[idx].kind === 'reading-card') {
        state.focusIndex = idx;
        renderFocusView(true);
        return;
      }
    }
    announce('No reading sections are currently visible.');
  }

  function jumpToNextFillableField() {
    if (!state.docModel) return;
    if (state.viewMode === 'focus') {
      jumpToNextUnfilledFocusItem();
      return;
    }
    if (state.viewMode === 'read-only') {
      state.viewMode = 'all';
      syncModeButtons();
      renderWholeFormView();
    }
    const visible = getVisibleFields();
    if (!visible.length) return;

    // 1. If currently inside a field card (or clicking floating button right after focusing a field in viewport),
    //    advance strictly PAST that field (preferring unfilled fields first, then wrapping cleanly)
    const activeCard = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.field-card') : null;
    let activeId = (activeCard && activeCard.id && activeCard.id.startsWith('card_whole_'))
      ? activeCard.id.slice('card_whole_'.length)
      : '';
    if (!activeId && state.lastFocusedFieldId) {
      const lastCard = document.getElementById('card_whole_' + state.lastFocusedFieldId);
      if (lastCard) {
        const r = lastCard.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight) {
          activeId = state.lastFocusedFieldId;
        }
      }
    }
    if (activeId) {
      const curIdx = visible.findIndex(f => f.id === activeId);
      if (curIdx >= 0) {
        for (let i = curIdx + 1; i < visible.length; i++) {
          if (!isFieldFilled(visible[i])) {
            focusWholeFormField(visible[i].id);
            announce(`Moved to ${visible[i].section ? visible[i].section + ', ' : ''}${visible[i].label}`);
            return;
          }
        }
        if (curIdx + 1 < visible.length) {
          const nxt = visible[curIdx + 1];
          focusWholeFormField(nxt.id);
          announce(`Moved to ${nxt.section ? nxt.section + ', ' : ''}${nxt.label}`);
          return;
        }
        // At last field: wrap to first unfilled field if any remain, else jump to Review
        const earlierUnfilled = visible.find((f, idx) => idx < curIdx && !isFieldFilled(f));
        if (earlierUnfilled) {
          focusWholeFormField(earlierUnfilled.id);
          announce(`Wrapped to unfilled field: ${earlierUnfilled.section ? earlierUnfilled.section + ', ' : ''}${earlierUnfilled.label}`);
          return;
        }
        els.previewPdfBtn.scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
        els.previewPdfBtn.focus();
        announce('Reached end of form. Ready to review and save.');
        return;
      }
    }

    // 2. Otherwise (user has been scrolling through reading blocks), find first fillable field below current viewport top
    const thresholdY = Math.min(220, Math.round(window.innerHeight * 0.28));
    let firstBelowAny = null;
    let firstBelowUnfilled = null;
    for (const f of visible) {
      const card = document.getElementById('card_whole_' + f.id);
      if (!card) continue;
      const rect = card.getBoundingClientRect();
      if (rect.top > thresholdY) {
        if (!firstBelowAny) firstBelowAny = f;
        if (!isFieldFilled(f) && !firstBelowUnfilled) {
          firstBelowUnfilled = f;
          break;
        }
      }
    }

    const chosen = firstBelowUnfilled || firstBelowAny || visible.find(f => !isFieldFilled(f));
    if (chosen) {
      focusWholeFormField(chosen.id);
      announce(`Moved to ${chosen.section ? chosen.section + ', ' : ''}${chosen.label}`);
    } else {
      els.previewPdfBtn.scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
      els.previewPdfBtn.focus();
      announce('All fields are filled. Ready to review and save.');
    }
  }

  function skipOptionalSection(pageNum, sectionName) {
    if (!state.docModel) return;
    const keyToSkip = `${pageNum}::${sectionName || ''}`;
    const cleanName = (sectionName || 'optional section').replace(/\s*\(optional\)\s*/ig, '').trim();

    if (state.viewMode === 'focus') {
      const items = getFocusItems();
      for (let i = state.focusIndex + 1; i < items.length; i++) {
        const it = items[i];
        if (it.kind === 'field' && `${it.pageNum}::${it.section || ''}` === keyToSkip) continue;
        state.focusIndex = i;
        renderFocusView(true);
        const dest = it.kind === 'field' ? (it.section ? `${it.section}, ${it.label}` : it.label) : `Page ${it.pageNum} reading section`;
        announce(`Skipped ${cleanName}. Moved to ${dest}.`);
        return;
      }
      openReviewAndPreview();
    } else {
      const visible = getVisibleFields();
      let seenSection = false;
      for (const f of visible) {
        const k = `${f.pageNum}::${f.section || ''}`;
        if (k === keyToSkip) seenSection = true;
        else if (seenSection) {
          focusWholeFormField(f.id);
          announce(`Skipped ${cleanName}. Moved to ${f.section ? f.section + ', ' : ''}${f.label}.`);
          return;
        }
      }
      els.previewPdfBtn.scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
      els.previewPdfBtn.focus();
      announce(`Skipped ${cleanName}. Ready to review and save.`);
    }
  }

  function findFocusableInsideCard(card) {
    if (!card) return null;
    // 1. Prefer checked radio if it's a radio group
    const checkedRadio = card.querySelector('input[type="radio"]:checked');
    if (checkedRadio && checkedRadio.offsetParent !== null) return checkedRadio;
    // 2. Always prefer the actual fillable input control FIRST (never stop on a helper button!)
    const inputs = card.querySelectorAll('input, select, textarea, canvas[tabindex="0"]');
    for (const el of inputs) {
      if (el.offsetParent !== null && !el.disabled) return el;
    }
    // 3. Fallback to button only if the card contains no visible input control
    const buttons = card.querySelectorAll('button');
    for (const el of buttons) {
      if (el.offsetParent !== null && !el.disabled) return el;
    }
    return null;
  }

  function focusWholeFormField(fieldId) {
    const card = document.getElementById('card_whole_' + fieldId);
    if (!card) return;
    state.lastFocusedFieldId = fieldId;
    card.scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
    const target = findFocusableInsideCard(card);
    if (target) target.focus({ preventScroll: true });
  }

  function jumpToPage(pageNum) {
    if (state.viewMode !== 'focus') {
      const el = document.getElementById('whole-page-' + pageNum);
      if (el) {
        el.scrollIntoView({ behavior: getScrollBehavior(), block: 'start' });
        const heading = el.querySelector('h3');
        if (heading) {
          heading.setAttribute('tabindex', '-1');
          heading.focus({ preventScroll: true });
        }
      }
    } else {
      const items = getFocusItems();
      const idx = items.findIndex(it => it.pageNum === pageNum);
      if (idx >= 0) {
        state.focusIndex = idx;
        renderFocusView(true);
      }
    }
  }

  function getVisibleFields() {
    if (!state.docModel) return [];
    return state.docModel.fields.filter(f => !(state.hideOfficeUse && f.officeUse));
  }

  function getFocusItems() {
    if (!state.docModel) return [];
    const list = [];
    let pendingReadingText = [];
    let pendingReadingContext = null;

    const flushPendingReading = () => {
      if (pendingReadingText.length && state.showReading) {
        list.push({
          kind: 'reading-card',
          pageNum: pendingReadingContext.pageNum,
          section: pendingReadingContext.section,
          blocks: pendingReadingText.slice()
        });
      }
      pendingReadingText = [];
      pendingReadingContext = null;
    };

    let activeSection = '';
    for (const item of state.docModel.items) {
      if (item.kind === 'page-start') {
        flushPendingReading();
        activeSection = item.title || ('Page ' + item.pageNum);
      } else if (item.kind === 'heading') {
        activeSection = item.text;
        if (state.showReading) {
          if (!pendingReadingContext) pendingReadingContext = { pageNum: item.pageNum, section: activeSection };
          pendingReadingText.push(item);
        }
      } else if (item.kind === 'reading') {
        if (state.showReading) {
          if (!pendingReadingContext) pendingReadingContext = { pageNum: item.pageNum, section: activeSection };
          pendingReadingText.push(item);
        }
      } else if (item.kind === 'field') {
        if (state.hideOfficeUse && item.officeUse) continue;
        flushPendingReading();
        list.push(item);
      }
    }
    flushPendingReading();
    return list;
  }

  function renderActiveView() {
    if (!state.docModel) return;
    if (state.viewMode === 'focus') {
      renderFocusView(false);
    } else {
      renderWholeFormView();
    }
  }

  /* ------------------------------------------------------------------------
     Whole Document / Reading Only View Renderer
     ------------------------------------------------------------------------ */
  function renderWholeFormView() {
    const host = els.wholeFormContainer;
    host.innerHTML = '';
    const isReadOnlyMode = state.viewMode === 'read-only';

    for (const page of state.docModel.pages) {
      const pageFields = isReadOnlyMode
        ? []
        : page.items.filter(it => it.kind === 'field' && !(state.hideOfficeUse && it.officeUse));
      const pageFilledInReadOnly = isReadOnlyMode
        ? page.items.filter(it => it.kind === 'field' && !(state.hideOfficeUse && it.officeUse) && isFieldFilled(it))
        : [];
      const pageReadings = page.items.filter(it => it.kind === 'reading' || it.kind === 'heading');

      if (!state.showReading && !isReadOnlyMode && pageFields.length === 0) continue;
      if (isReadOnlyMode && pageReadings.length === 0 && pageFilledInReadOnly.length === 0) continue;

      // Use plain <div> (not <section aria-labelledby>) so 20-page PDFs don't flood NVDA's D landmark list!
      const card = document.createElement('div');
      card.className = 'page-section-card';
      card.id = 'whole-page-' + page.pageNum;

      const banner = document.createElement('div');
      banner.className = 'page-banner';
      const h3 = document.createElement('h3');
      h3.className = 'page-banner-title';
      h3.id = 'page-heading-' + page.pageNum;
      h3.textContent = `Page ${page.pageNum} of ${state.docModel.numPages} — ${page.title}`;
      banner.appendChild(h3);

      const badge = document.createElement('span');
      badge.className = 'badge secondary-badge';
      badge.textContent = pageFields.length > 0
        ? `${pageFields.length} ${pageFields.length === 1 ? 'field to fill' : 'fields to fill'}`
        : 'Reading Page';
      banner.appendChild(badge);
      card.appendChild(banner);

      const renderedSkipSections = new Set();
      let lastFieldSectionKey = null;

      for (const item of page.items) {
        if (item.kind === 'heading') {
          if (!isReadOnlyMode && !state.showReading && pageFields.length === 0) continue;
          const hasOptionalFieldsUnder = !isReadOnlyMode && pageFields.some(f => f.section === item.text && f.sectionOptional);
          if (hasOptionalFieldsUnder && !renderedSkipSections.has(item.text)) {
            renderedSkipSections.add(item.text);
            const cleanSec = item.text.replace(/\s*\(optional\)\s*/ig, '').trim();
            const row = document.createElement('div');
            row.className = 'section-subhead-row';
            const sh = document.createElement('h4');
            sh.textContent = /optional/i.test(item.text) ? item.text : item.text + ' (Optional)';
            row.appendChild(sh);

            const skipBtn = document.createElement('button');
            skipBtn.type = 'button';
            skipBtn.className = 'action-btn secondary small-btn';
            setButtonTextWithArrow(skipBtn, `Skip optional section: ${cleanSec}`, '\u2192');
            skipBtn.addEventListener('click', () => skipOptionalSection(page.pageNum, item.text));
            row.appendChild(skipBtn);
            card.appendChild(row);
          } else {
            const sh = document.createElement('h4');
            sh.className = 'section-subhead';
            sh.textContent = item.text;
            card.appendChild(sh);
          }
        } else if (item.kind === 'reading') {
          if (!state.showReading && !isReadOnlyMode) continue;
          card.appendChild(buildReadingElement(item, page.pageNum, isReadOnlyMode));
        } else if (item.kind === 'field') {
          if (state.hideOfficeUse && item.officeUse) continue;
          if (isReadOnlyMode) {
            if (isFieldFilled(item)) {
              const ansBlock = {
                kind: 'reading',
                isList: false,
                paragraphs: [`${item.label}: ${formatDisplayAnswer(item)}`]
              };
              card.appendChild(buildReadingElement(ansBlock, page.pageNum, true));
            }
            continue;
          }
          const secKey = `${page.pageNum}::${item.section || ''}`;
          const isNewSection = secKey !== lastFieldSectionKey;
          lastFieldSectionKey = secKey;
          card.appendChild(buildFieldElement(item, false, isNewSection));
        }
      }

      if (pageFields.length === 0 && pageReadings.length === 0) {
        const emptyP = document.createElement('p');
        emptyP.className = 'muted-note';
        emptyP.textContent = 'No readable text or blank fields found on this page.';
        card.appendChild(emptyP);
      }

      host.appendChild(card);
    }

    if (!host.children.length) {
      const p = document.createElement('p');
      p.className = 'muted-note';
      p.textContent = (state.docModel && state.docModel.pdfType === 'scanned')
        ? 'No readable text or form fields could be extracted because this PDF is a scanned image.'
        : 'No readable text blocks were found in this PDF. Try switching back to Whole Document view.';
      host.appendChild(p);
    }
  }

  /* ------------------------------------------------------------------------
     One-at-a-Time Focus View Renderer
     ------------------------------------------------------------------------ */
  function renderFocusView(shouldFocusInput) {
    const items = getFocusItems();
    const host = els.focusCardHost;
    host.innerHTML = '';

    if (!items.length) {
      els.focusCounter.textContent = 'No items to display';
      const p = document.createElement('p');
      p.textContent = 'Try turning on "Show Reading Paragraphs" under More Options to view this document.';
      host.appendChild(p);
      els.focusPrevBtn.disabled = true;
      els.focusNextBtn.disabled = true;
      return;
    }

    if (state.focusIndex < 0) state.focusIndex = 0;
    if (state.focusIndex >= items.length) state.focusIndex = items.length - 1;

    const current = items[state.focusIndex];
    const hasFields = getVisibleFields().length > 0;
    els.focusCounter.textContent = `Item ${state.focusIndex + 1} of ${items.length} · Page ${current.pageNum}`;
    els.focusPrevBtn.disabled = state.focusIndex === 0;
    const isLast = state.focusIndex === items.length - 1;
    els.focusNextBtn.disabled = isLast && !hasFields;
    setButtonTextWithArrow(els.focusNextBtn, (isLast && hasFields) ? 'Review & Preview PDF' : 'Next', '\u2192');

    let speakSummary = '';

    if (current.kind === 'reading-card') {
      const wrap = document.createElement('div');
      wrap.className = 'reading-block';

      const header = document.createElement('div');
      header.className = 'reading-block-header';
      const cardHeading = document.createElement('h3');
      cardHeading.className = 'reading-tag';
      cardHeading.style.margin = '0';
      cardHeading.textContent = `Page ${current.pageNum} · Reading Section`;
      header.appendChild(cardHeading);

      const allReadableText = [];
      current.blocks.forEach(b => {
        if (b.kind === 'heading') allReadableText.push(b.text);
        else if (b.isList) allReadableText.push(...b.bullets);
        else allReadableText.push(...b.paragraphs);
      });
      speakSummary = allReadableText.join('. ');

      const readBtn = document.createElement('button');
      readBtn.type = 'button';
      readBtn.className = 'action-btn secondary small-btn';
      readBtn.textContent = 'Read Aloud';
      readBtn.addEventListener('click', () => speakLong(speakSummary));
      header.appendChild(readBtn);
      wrap.appendChild(header);

      current.blocks.forEach(b => {
        if (b.kind === 'heading') {
          const h = document.createElement('h4');
          h.className = 'section-subhead';
          h.style.marginTop = '10px';
          h.textContent = b.text;
          wrap.appendChild(h);
        } else if (b.isList) {
          const ul = document.createElement('ul');
          ul.className = 'reading-bullet';
          b.bullets.forEach(line => {
            const li = document.createElement('li');
            li.textContent = line;
            ul.appendChild(li);
          });
          wrap.appendChild(ul);
        } else {
          b.paragraphs.forEach(pt => {
            const p = document.createElement('p');
            p.className = 'reading-paragraph';
            p.textContent = pt;
            wrap.appendChild(p);
          });
        }
      });

      host.appendChild(wrap);
      if (shouldFocusInput) {
        // Focus the heading (not the whole div) so NVDA announces the heading cleanly instead of a run-on blob!
        cardHeading.setAttribute('tabindex', '-1');
        cardHeading.focus();
      }
    } else {
      const fieldEl = buildFieldElement(current, true);
      host.appendChild(fieldEl);
      const sigPrefix = current.signatureOrder
        ? (current.isFinalSignature ? `Final signature, ${current.signatureOrder} of ${current.signatureTotal}. ` : `Signature ${current.signatureOrder} of ${current.signatureTotal}. `)
        : '';
      speakSummary = `${sigPrefix}${current.section ? current.section + '. ' : ''}${current.label}. ${current.signingStatement || current.hint || ''}`;

      if (shouldFocusInput) {
        const target = findFocusableInsideCard(fieldEl);
        if (target) target.focus();
      }
    }

    if (state.autoReadFocus && speakSummary) {
      speakLong(speakSummary, { focusControls: false });
    }
  }

  function moveFocus(delta) {
    const items = getFocusItems();
    if (!items.length) return;
    if (delta > 0 && state.focusIndex >= items.length - 1) {
      if (getVisibleFields().length > 0) openReviewAndPreview();
      return;
    }
    state.focusIndex = Math.max(0, Math.min(items.length - 1, state.focusIndex + delta));
    renderFocusView(true);
    announce(`Item ${state.focusIndex + 1} of ${items.length}`);
  }

  function jumpToNextUnfilledFocusItem() {
    const items = getFocusItems();
    if (!items.length) return;
    for (let offset = 1; offset <= items.length; offset++) {
      const idx = (state.focusIndex + offset) % items.length;
      const it = items[idx];
      if (it.kind === 'field' && !isFieldFilled(it)) {
        state.focusIndex = idx;
        renderFocusView(true);
        return;
      }
    }
    announce('All visible fields have been filled!');
  }

  /* ------------------------------------------------------------------------
     Reusable Reading & Smart Form Field Builders
     ------------------------------------------------------------------------ */
  function getSigningReadText(field) {
    if (field.signingStatement) return field.signingStatement;
    if (!state.docModel) return '';
    const page = state.docModel.pages.find(p => p.pageNum === field.pageNum);
    if (!page) return '';
    const collected = [];
    for (const item of page.items) {
      if (item.kind === 'field' && item.id === field.id) break;
      if (item.kind === 'reading') {
        if (item.isList) collected.push(...item.bullets);
        else collected.push(...item.paragraphs);
      }
    }
    return collected.slice(-4).join(' ').trim();
  }

  function buildReadingElement(block, pageNum, showReadBtn = false) {
    const wrap = document.createElement('div');
    wrap.className = 'reading-block';

    const header = document.createElement('div');
    header.className = 'reading-block-header';
    const tag = document.createElement('span');
    tag.className = 'reading-tag';
    tag.textContent = `Page ${pageNum} · Information to Read`;
    header.appendChild(tag);

    if (showReadBtn) {
      const plainText = block.isList ? block.bullets.join('. ') : block.paragraphs.join(' ');
      const readBtn = document.createElement('button');
      readBtn.type = 'button';
      readBtn.className = 'action-btn secondary small-btn';
      readBtn.textContent = 'Read Aloud';
      readBtn.setAttribute('aria-label', `Read Aloud — Page ${pageNum} text`);
      readBtn.addEventListener('click', () => speakLong(plainText));
      header.appendChild(readBtn);
    }
    wrap.appendChild(header);

    if (block.isList) {
      const ul = document.createElement('ul');
      ul.className = 'reading-bullet';
      block.bullets.forEach(line => {
        const li = document.createElement('li');
        li.textContent = line;
        ul.appendChild(li);
      });
      wrap.appendChild(ul);
    } else {
      block.paragraphs.forEach(pText => {
        const p = document.createElement('p');
        p.className = 'reading-paragraph';
        p.textContent = pText;
        wrap.appendChild(p);
      });
    }

    return wrap;
  }

  function buildFieldElement(field, isFocusMode, isNewSection = true) {
    const card = document.createElement('div');
    card.className = 'field-card';
    card.id = (isFocusMode ? 'card_focus_' : 'card_whole_') + field.id;
    if (isFieldFilled(field)) card.classList.add('is-filled');
    if (field.officeUse) card.classList.add('is-office');

    const inputId = (isFocusMode ? 'focus_' : 'whole_') + field.id;
    const hintId = inputId + '_hint';
    const ctxId = inputId + '_ctx';
    const stmtId = inputId + '_stmt';
    const fbId = inputId + '_fb';

    if (isFocusMode && field.sectionOptional && field.section) {
      const cleanSec = field.section.replace(/\s*\(optional\)\s*/ig, '').trim();
      const skipBanner = document.createElement('div');
      skipBanner.className = 'skip-section-banner';
      const span = document.createElement('span');
      span.textContent = `Optional Section: ${cleanSec}`;
      skipBanner.appendChild(span);

      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'action-btn secondary small-btn';
      setButtonTextWithArrow(skipBtn, `Skip optional section: ${cleanSec}`, '\u2192');
      skipBtn.addEventListener('click', () => skipOptionalSection(field.pageNum, field.section));
      skipBanner.appendChild(skipBtn);
      card.appendChild(skipBanner);
    }

    const topRow = document.createElement('div');
    topRow.className = 'field-top-row';

    const ctxWrap = document.createElement('div');
    const ctxLine = document.createElement('p');
    ctxLine.className = 'field-context';
    ctxLine.id = ctxId;
    ctxLine.textContent = `Page ${field.pageNum}${field.section ? ' · ' + field.section : ''}`;
    ctxWrap.appendChild(ctxLine);

    const badgeRow = document.createElement('div');
    badgeRow.className = 'doc-badge-row';
    if (field.signatureOrder) {
      const sigBadge = document.createElement('span');
      sigBadge.className = 'badge';
      sigBadge.textContent = field.isFinalSignature
        ? `Final Signature (${field.signatureOrder} of ${field.signatureTotal})`
        : `Signature ${field.signatureOrder} of ${field.signatureTotal}`;
      badgeRow.appendChild(sigBadge);
    }
    if (field.officeUse) {
      const b = document.createElement('span');
      b.className = 'badge office-badge';
      b.textContent = 'Office / Therapist Use Only';
      badgeRow.appendChild(b);
    } else if (field.sectionOptional) {
      const b = document.createElement('span');
      b.className = 'badge secondary-badge';
      b.textContent = 'Optional Section';
      badgeRow.appendChild(b);
    }
    if (badgeRow.children.length) ctxWrap.appendChild(badgeRow);
    topRow.appendChild(ctxWrap);
    card.appendChild(topRow);

    const signingReadText = field.fieldType === 'signature' ? getSigningReadText(field) : (field.signingStatement || '');
    if (field.signingStatement || (field.fieldType === 'signature' && signingReadText)) {
      const stmtBox = document.createElement('div');
      stmtBox.className = 'signing-statement-box';

      const stmtHeader = document.createElement('div');
      stmtHeader.className = 'signing-statement-header';
      const stTitle = document.createElement('p');
      stTitle.className = 'signing-statement-title';
      stTitle.textContent = `Nearby text from Page ${field.pageNum}:`;
      stmtHeader.appendChild(stTitle);

      const readSigBtn = document.createElement('button');
      readSigBtn.type = 'button';
      readSigBtn.className = 'action-btn secondary small-btn';
      readSigBtn.textContent = 'Read Nearby Text Aloud';
      readSigBtn.addEventListener('click', () => speakLong(signingReadText));
      stmtHeader.appendChild(readSigBtn);
      stmtBox.appendChild(stmtHeader);

      if (field.signingStatement) {
        const stText = document.createElement('p');
        stText.id = stmtId;
        stText.style.margin = '0';
        stText.textContent = field.signingStatement;
        stmtBox.appendChild(stText);
      }
      card.appendChild(stmtBox);
    }

    const describedIds = [];
    if (isFocusMode || isNewSection) describedIds.push(ctxId);
    if (field.signingStatement) describedIds.push(stmtId);
    if (field.hint) describedIds.push(hintId);

    if (field.fieldType === 'checkbox') {
      buildCheckboxControl(card, field, inputId, hintId, describedIds);
    } else if (field.fieldType === 'radio') {
      buildRadioControl(card, field, inputId, hintId, describedIds);
    } else if (field.fieldType === 'select') {
      buildSelectControl(card, field, inputId, hintId, describedIds);
    } else if (field.fieldType === 'signature') {
      buildSignatureControl(card, field, inputId, hintId, fbId, describedIds, isFocusMode);
    } else {
      buildTextControl(card, field, inputId, hintId, fbId, describedIds, isFocusMode);
    }

    return card;
  }

  function buildTextControl(card, field, inputId, hintId, fbId, describedIds, isFocusMode) {
    const label = document.createElement('label');
    label.className = 'field-label';
    label.setAttribute('for', inputId);
    label.textContent = field.label;
    card.appendChild(label);

    if (field.hint) {
      const hint = document.createElement('p');
      hint.className = 'field-hint';
      hint.id = hintId;
      hint.textContent = field.hint;
      card.appendChild(hint);
    }

    const isMultiline = field.fieldType === 'textarea';
    const input = document.createElement(isMultiline ? 'textarea' : 'input');
    input.id = inputId;
    input.className = isMultiline ? 'big-textarea' : 'big-input';
    input.setAttribute('autocomplete', 'off');
    // Keep browser cloud spellcheck OFF on all form answers to protect private medical/SSN/financial text
    input.setAttribute('spellcheck', 'false');
    if (!isMultiline) {
      input.type = field.fieldType === 'email' ? 'email' : 'text';
      if (field.fieldType === 'phone') {
        input.setAttribute('inputmode', 'tel');
      } else if (['card', 'cvv', 'date', 'expdate'].includes(field.fieldType)) {
        input.setAttribute('inputmode', 'numeric');
      }
    }
    if (field.placeholder) input.placeholder = field.placeholder;
    const allDesc = [...describedIds, fbId];
    input.setAttribute('aria-describedby', allDesc.join(' '));
    input.value = field.value || '';

    const feedback = document.createElement('div');
    feedback.className = 'field-feedback';
    feedback.id = fbId;
    let lastAnnounced = '';

    const syncValidation = (announceTransitions) => {
      const res = applyFeedback(feedback, field.value, field);
      if (res.status === 'warn') input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      if (announceTransitions && (res.status === 'ok' || res.status === 'warn') && res.text !== lastAnnounced) {
        announce(res.status === 'ok' ? 'Looks good' : res.text);
        lastAnnounced = res.text;
      } else if (!res.status) {
        lastAnnounced = '';
      }
      return res;
    };

    syncValidation(false);

    input.addEventListener('input', () => {
      const rawVal = input.value;
      const selStart = typeof input.selectionStart === 'number' ? input.selectionStart : rawVal.length;
      const formatted = formatSmartValue(rawVal, field.fieldType);
      if (formatted !== rawVal) {
        // Preserve cursor position when editing digits mid-field (phone, date, card, numeric ZIP)
        const isNumericFormatted = ['date', 'expdate', 'card', 'cvv'].includes(field.fieldType)
          || (field.fieldType === 'phone' && !rawVal.trim().startsWith('+') && rawVal.replace(/\D/g, '').length <= 11)
          || (field.fieldType === 'zip' && !/[a-zA-Z]/.test(rawVal));
        const charsBefore = isNumericFormatted
          ? rawVal.slice(0, selStart).replace(/\D/g, '').length
          : selStart;
        input.value = formatted;
        try {
          if (isNumericFormatted) {
            let seen = 0;
            let newPos = formatted.length;
            if (charsBefore === 0) {
              newPos = 0;
            } else {
              for (let i = 0; i < formatted.length; i++) {
                if (/\d/.test(formatted[i])) {
                  seen += 1;
                  if (seen === charsBefore) {
                    newPos = i + 1;
                    break;
                  }
                }
              }
            }
            input.setSelectionRange(newPos, newPos);
          } else {
            const clamped = Math.min(charsBefore, formatted.length);
            input.setSelectionRange(clamped, clamped);
          }
        } catch (_) {}
      }
      field.value = input.value;
      field.userEdited = true;
      card.classList.toggle('is-filled', isFieldFilled(field));
      syncValidation(true);
      refreshReuseAnswerButtons();
      updateProgress();
    });

    input.addEventListener('blur', () => {
      if (field.value && String(field.value).trim() && ['email', 'state', 'phone', 'date', 'expdate', 'zip', 'card', 'cvv'].includes(field.fieldType)) {
        syncValidation(true);
      }
    });

    if (isFocusMode && !isMultiline) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          moveFocus(1);
        }
      });
    }

    card.appendChild(input);
    card.appendChild(feedback);

    const reuseKey = getReuseCategory(field);
    if (reuseKey) {
      const reuseWrap = document.createElement('div');
      reuseWrap.className = 'reuse-row';
      const reuseBtn = document.createElement('button');
      reuseBtn.type = 'button';
      reuseBtn.className = 'action-btn secondary small-btn reuse-answer-btn hidden';
      reuseBtn.dataset.fieldId = field.id;
      reuseBtn.dataset.reuseKey = reuseKey;
      reuseBtn.addEventListener('click', () => {
        const valToReuse = reuseBtn.dataset.reuseVal;
        if (!valToReuse) return;
        input.value = formatSmartValue(valToReuse, field.fieldType);
        field.value = input.value;
        field.userEdited = true;
        card.classList.add('is-filled');
        syncValidation(false);
        reuseBtn.classList.add('hidden');
        refreshReuseAnswerButtons();
        updateProgress();
        announce(`Reused ${valToReuse} for ${field.label}`);
      });
      reuseWrap.appendChild(reuseBtn);
      card.appendChild(reuseWrap);
      const existingVal = findReusableValueFor(reuseKey, field.id);
      if (existingVal && !field.value) {
        reuseBtn.dataset.reuseVal = existingVal;
        reuseBtn.textContent = `Reuse: "${truncate(existingVal, 26)}"`;
        reuseBtn.classList.remove('hidden');
      }
    }

    if (field.fieldType === 'date' && !field.isBirthDate) {
      const tools = document.createElement('div');
      tools.className = 'field-tools-row';
      const todayBtn = document.createElement('button');
      todayBtn.type = 'button';
      todayBtn.className = 'action-btn secondary small-btn';
      todayBtn.textContent = "Insert Today's Date";
      todayBtn.setAttribute('aria-label', `Insert Today's Date — Page ${field.pageNum} ${field.label}`);
      todayBtn.addEventListener('click', () => {
        const now = new Date();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const yyyy = now.getFullYear();
        const todayStr = `${mm}/${dd}/${yyyy}`;
        input.value = todayStr;
        field.value = todayStr;
        field.userEdited = true;
        card.classList.add('is-filled');
        syncValidation(false);
        updateProgress();
        announce(`Inserted today's date: ${todayStr}`);
      });
      tools.appendChild(todayBtn);
      card.appendChild(tools);
    }
  }

  function buildCheckboxControl(card, field, inputId, hintId, describedIds) {
    if (field.hint) {
      const hint = document.createElement('p');
      hint.className = 'field-hint';
      hint.id = hintId;
      hint.textContent = field.hint;
      card.appendChild(hint);
    }

    const label = document.createElement('label');
    label.className = 'choice-option';
    label.setAttribute('for', inputId);

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = inputId;
    cb.checked = Boolean(field.value);
    if (describedIds && describedIds.length) cb.setAttribute('aria-describedby', describedIds.join(' '));
    cb.addEventListener('change', () => {
      field.value = cb.checked;
      field.userEdited = true;
      card.classList.toggle('is-filled', isFieldFilled(field));
      updateProgress();
    });

    const span = document.createElement('span');
    span.textContent = field.label;

    label.appendChild(cb);
    label.appendChild(span);
    card.appendChild(label);
  }

  function buildRadioControl(card, field, inputId, hintId, describedIds) {
    const fs = document.createElement('fieldset');
    fs.className = 'choice-fieldset';
    if (describedIds && describedIds.length) fs.setAttribute('aria-describedby', describedIds.join(' '));

    const legend = document.createElement('legend');
    legend.className = 'field-label';
    legend.textContent = field.label;
    fs.appendChild(legend);

    if (field.hint) {
      const hint = document.createElement('p');
      hint.className = 'field-hint';
      hint.id = hintId;
      hint.textContent = field.hint;
      fs.appendChild(hint);
    }

    const grp = document.createElement('div');
    grp.className = 'choice-group';

    (field.options || []).forEach((opt, idx) => {
      const optId = `${inputId}_opt_${idx}`;
      const lbl = document.createElement('label');
      lbl.className = 'choice-option';
      lbl.setAttribute('for', optId);

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = inputId;
      radio.id = optId;
      radio.value = opt.value;
      radio.checked = field.value === opt.value;
      radio.addEventListener('change', () => {
        field.value = opt.value;
        field.userEdited = true;
        card.classList.toggle('is-filled', true);
        updateProgress();
      });

      const span = document.createElement('span');
      span.textContent = opt.label;

      lbl.appendChild(radio);
      lbl.appendChild(span);
      grp.appendChild(lbl);
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'action-btn secondary small-btn';
    clearBtn.style.marginTop = '12px';
    clearBtn.textContent = 'Clear Selection';
    clearBtn.setAttribute('aria-label', `Clear Selection — ${field.label}`);
    clearBtn.addEventListener('click', () => {
      field.value = '';
      field.userEdited = true;
      grp.querySelectorAll('input[type="radio"]').forEach(r => { r.checked = false; });
      card.classList.remove('is-filled');
      updateProgress();
      announce(`Cleared selection for ${field.label}`);
    });

    fs.appendChild(grp);
    fs.appendChild(clearBtn);
    card.appendChild(fs);
  }

  function buildSelectControl(card, field, inputId, hintId, describedIds) {
    const label = document.createElement('label');
    label.className = 'field-label';
    label.setAttribute('for', inputId);
    label.textContent = field.label;
    card.appendChild(label);

    if (field.hint) {
      const hint = document.createElement('p');
      hint.className = 'field-hint';
      hint.id = hintId;
      hint.textContent = field.hint;
      card.appendChild(hint);
    }

    const select = document.createElement('select');
    select.id = inputId;
    select.className = 'big-select';
    if (describedIds && describedIds.length) select.setAttribute('aria-describedby', describedIds.join(' '));

    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = '— Choose an option —';
    select.appendChild(emptyOpt);

    (field.options || []).forEach(opt => {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      if (field.value === opt.value) o.selected = true;
      select.appendChild(o);
    });

    select.addEventListener('change', () => {
      field.value = select.value;
      field.userEdited = true;
      card.classList.toggle('is-filled', isFieldFilled(field));
      updateProgress();
    });

    card.appendChild(select);
  }

  function buildSignatureControl(card, field, inputId, hintId, fbId, describedIds, isFocusMode) {
    if (!field.signatureMode) field.signatureMode = 'type';

    const label = document.createElement('label');
    label.className = 'field-label';
    label.setAttribute('for', inputId);
    label.textContent = field.label;
    card.appendChild(label);

    if (field.hint) {
      const hint = document.createElement('p');
      hint.className = 'field-hint';
      hint.id = hintId;
      hint.textContent = field.hint;
      card.appendChild(hint);
    }

    const tabs = document.createElement('div');
    tabs.className = 'sig-tabs';
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Signature input method');
    const typeTab = document.createElement('button');
    typeTab.type = 'button';
    typeTab.className = 'seg-btn' + (field.signatureMode === 'type' ? ' active' : '');
    typeTab.textContent = 'Type Signature (Recommended)';
    typeTab.setAttribute('aria-pressed', field.signatureMode === 'type' ? 'true' : 'false');
    const drawTab = document.createElement('button');
    drawTab.type = 'button';
    drawTab.className = 'seg-btn' + (field.signatureMode === 'draw' ? ' active' : '');
    drawTab.textContent = 'Draw Signature';
    drawTab.setAttribute('aria-pressed', field.signatureMode === 'draw' ? 'true' : 'false');
    tabs.appendChild(typeTab);
    tabs.appendChild(drawTab);
    card.appendChild(tabs);

    const typeWrap = document.createElement('div');
    const input = document.createElement('input');
    input.type = 'text';
    input.id = inputId;
    input.className = 'big-input';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.placeholder = 'Type your full name to sign';
    input.value = field.value || '';
    input.setAttribute('aria-describedby', [...describedIds, fbId].join(' '));

    const preview = document.createElement('div');
    preview.className = 'sig-preview';
    preview.setAttribute('aria-hidden', 'true');
    preview.textContent = field.value || 'Signature preview';

    const feedback = document.createElement('div');
    feedback.className = 'field-feedback';
    feedback.id = fbId;
    applyFeedback(feedback, field.value, field);

    input.addEventListener('input', () => {
      field.value = input.value;
      if (input.value.trim()) {
        state.lastSignatureText = input.value.trim();
        refreshReuseSignatureButtons();
      }
      preview.textContent = input.value || 'Signature preview';
      card.classList.toggle('is-filled', isFieldFilled(field));
      applyFeedback(feedback, field.value, field);
      updateProgress();
    });

    if (isFocusMode) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          moveFocus(1);
        }
      });
    }

    typeWrap.appendChild(input);
    typeWrap.appendChild(preview);
    typeWrap.appendChild(feedback);

    const reuseBtn = document.createElement('button');
    reuseBtn.type = 'button';
    reuseBtn.className = 'action-btn secondary small-btn reuse-sig-btn' + (state.lastSignatureText && !field.value ? '' : ' hidden');
    reuseBtn.style.marginTop = '12px';
    reuseBtn.dataset.fieldId = field.id;
    reuseBtn.textContent = state.lastSignatureText ? `Reuse Signature ("${state.lastSignatureText}")` : 'Reuse Signature';
    reuseBtn.addEventListener('click', () => {
      if (!state.lastSignatureText) return;
      input.value = state.lastSignatureText;
      field.value = state.lastSignatureText;
      field.userEdited = true;
      preview.textContent = state.lastSignatureText;
      reuseBtn.classList.add('hidden');
      card.classList.add('is-filled');
      applyFeedback(feedback, field.value, field);
      updateProgress();
      announce('Applied your saved signature');
    });
    typeWrap.appendChild(reuseBtn);

    const drawWrap = document.createElement('div');
    drawWrap.className = 'sig-canvas-wrap';
    const canvasFrame = document.createElement('div');
    canvasFrame.className = 'sig-pad-frame';
    const canvas = document.createElement('canvas');
    canvas.className = 'sig-canvas';
    canvas.width = 640;
    canvas.height = 180;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('tabindex', '0');
    canvas.setAttribute('aria-label', 'Signature drawing pad. Use mouse or touch, or switch to Type Signature above.');

    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#0a1f52';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const trimCanvasToDataUrl = (srcCanvas) => {
      try {
        const w = srcCanvas.width;
        const h = srcCanvas.height;
        const data = srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] > 10) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX < minX || maxY < minY) return srcCanvas.toDataURL('image/png');
        const pad = 8;
        const cx = Math.max(0, minX - pad);
        const cy = Math.max(0, minY - pad);
        const cw = Math.min(w - cx, (maxX - minX + 1) + pad * 2);
        const ch = Math.min(h - cy, (maxY - minY + 1) + pad * 2);
        const trimmed = document.createElement('canvas');
        trimmed.width = cw;
        trimmed.height = ch;
        trimmed.getContext('2d').drawImage(srcCanvas, cx, cy, cw, ch, 0, 0, cw, ch);
        return trimmed.toDataURL('image/png');
      } catch (_) {
        return srcCanvas.toDataURL('image/png');
      }
    };

    const drawSavedUrlOnCanvas = (dataUrl) => {
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min((canvas.width - 24) / Math.max(1, img.width), (canvas.height - 24) / Math.max(1, img.height), 1);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      };
      img.src = dataUrl;
    };

    if (field.signatureDataUrl) drawSavedUrlOnCanvas(field.signatureDataUrl);

    let drawing = false;
    let hasMoved = false;
    const getPos = (evt) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (evt.clientX - rect.left) * (canvas.width / rect.width),
        y: (evt.clientY - rect.top) * (canvas.height / rect.height)
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      drawing = true;
      hasMoved = false;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      const pos = getPos(e);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      hasMoved = true;
      const pos = getPos(e);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      e.preventDefault();
    });
    const finishStroke = () => {
      if (!drawing) return;
      drawing = false;
      if (!hasMoved) return; // Ignore accidental single tap without dragging!
      field.signatureDataUrl = trimCanvasToDataUrl(canvas);
      field.userEdited = true;
      state.lastSignatureDataUrl = field.signatureDataUrl;
      document.querySelectorAll('.reuse-drawn-sig-btn').forEach(b => {
        if (b.dataset.fieldId !== field.id) b.classList.remove('hidden');
      });
      card.classList.add('is-filled');
      updateProgress();
    };
    canvas.addEventListener('pointerup', finishStroke);
    canvas.addEventListener('pointercancel', finishStroke);

    const drawBtnRow = document.createElement('div');
    drawBtnRow.className = 'reuse-row';

    const clearCanvasBtn = document.createElement('button');
    clearCanvasBtn.type = 'button';
    clearCanvasBtn.className = 'action-btn secondary small-btn';
    clearCanvasBtn.textContent = 'Clear Drawn Signature';
    clearCanvasBtn.addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      field.signatureDataUrl = '';
      field.userEdited = true;
      card.classList.toggle('is-filled', isFieldFilled(field));
      updateProgress();
      announce('Cleared drawn signature');
    });

    const reuseDrawnBtn = document.createElement('button');
    reuseDrawnBtn.type = 'button';
    reuseDrawnBtn.className = 'action-btn secondary small-btn reuse-drawn-sig-btn' + (state.lastSignatureDataUrl && !field.signatureDataUrl ? '' : ' hidden');
    reuseDrawnBtn.dataset.fieldId = field.id;
    reuseDrawnBtn.textContent = 'Reuse Drawn Signature';
    reuseDrawnBtn.addEventListener('click', () => {
      if (!state.lastSignatureDataUrl) return;
      field.signatureDataUrl = state.lastSignatureDataUrl;
      field.userEdited = true;
      drawSavedUrlOnCanvas(field.signatureDataUrl);
      reuseDrawnBtn.classList.add('hidden');
      card.classList.add('is-filled');
      updateProgress();
      announce('Applied your saved drawn signature');
    });

    drawBtnRow.appendChild(clearCanvasBtn);
    drawBtnRow.appendChild(reuseDrawnBtn);
    canvasFrame.appendChild(canvas);
    drawWrap.appendChild(canvasFrame);
    drawWrap.appendChild(drawBtnRow);

    const syncSigTabs = () => {
      const isType = field.signatureMode === 'type';
      typeTab.classList.toggle('active', isType);
      typeTab.setAttribute('aria-pressed', isType ? 'true' : 'false');
      drawTab.classList.toggle('active', !isType);
      drawTab.setAttribute('aria-pressed', !isType ? 'true' : 'false');
      typeWrap.classList.toggle('hidden', !isType);
      drawWrap.classList.toggle('hidden', isType);
      card.classList.toggle('is-filled', isFieldFilled(field));
      updateProgress();
    };

    typeTab.addEventListener('click', () => {
      field.signatureMode = 'type';
      syncSigTabs();
      input.focus();
    });
    drawTab.addEventListener('click', () => {
      field.signatureMode = 'draw';
      syncSigTabs();
      announce('Switched to Draw Signature pad');
    });

    syncSigTabs();
    card.appendChild(typeWrap);
    card.appendChild(drawWrap);
  }

  /* ------------------------------------------------------------------------
     Smart Auto-Formatters & Validation
     ------------------------------------------------------------------------ */
  function formatSmartValue(raw, fieldType) {
    if (!raw) return '';
    if (fieldType === 'date') {
      const digits = raw.replace(/\D/g, '').slice(0, 8);
      if (digits.length <= 2) return digits;
      if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
      return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    }
    if (fieldType === 'expdate') {
      const digits = raw.replace(/\D/g, '').slice(0, 4);
      if (digits.length <= 2) return digits;
      return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    if (fieldType === 'phone') {
      const trimmed = raw.trim();
      const allDigits = trimmed.replace(/\D/g, '');
      // Preserve international phone numbers (+44, +49, or >10 digits not US +1) cleanly!
      if (trimmed.startsWith('+') || (allDigits.length > 10 && !(allDigits.length === 11 && allDigits.startsWith('1')))) {
        return raw.replace(/[^\d+\s\-().]/g, '').slice(0, 22);
      }
      let digits = allDigits;
      if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
      digits = digits.slice(0, 10);
      if (digits.length <= 3) return digits;
      if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
      return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
    }
    if (fieldType === 'card') {
      const digits = raw.replace(/\D/g, '').slice(0, 19);
      return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
    }
    if (fieldType === 'cvv') return raw.replace(/\D/g, '').slice(0, 4);
    if (fieldType === 'zip') {
      // Allow UK / Canadian / international alphanumeric postal codes (e.g., SW1A 1AA, K1A 0B1)!
      if (/[a-zA-Z]/.test(raw)) {
        return raw.replace(/[^a-zA-Z0-9\s-]/g, '').toUpperCase().slice(0, 12);
      }
      const digits = raw.replace(/\D/g, '').slice(0, 9);
      if (digits.length <= 5) return digits;
      return `${digits.slice(0, 5)}-${digits.slice(5)}`;
    }
    if (fieldType === 'state') {
      return raw.replace(/[^a-zA-Z\s]/g, '').toUpperCase().slice(0, 14);
    }
    return raw;
  }

  function luhnCheck(digits) {
    let sum = 0;
    let shouldDouble = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let d = parseInt(digits[i], 10);
      if (shouldDouble) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  }

  function detectCardBrand(digits) {
    if (/^4/.test(digits)) return 'Visa';
    if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
    if (/^3[47]/.test(digits)) return 'American Express';
    if (/^6(?:011|5)/.test(digits)) return 'Discover';
    return 'Card';
  }

  function getValidationResult(val, field) {
    if (!val || !String(val).trim()) return { text: '', status: '' };
    const fieldType = field.fieldType;
    const str = String(val).trim();

    if (fieldType === 'date') {
      const digits = str.replace(/\D/g, '');
      if (digits.length < 8) return { text: `${8 - digits.length} more digits for date (MM/DD/YYYY or DD/MM/YYYY).`, status: '' };
      const [p1, p2, yyyy] = str.split('/').map(Number);
      const curYear = new Date().getFullYear();
      const checkCal = (m, d, y) => {
        if (m < 1 || m > 12 || d < 1 || d > 31) return false;
        const dt = new Date(y, m - 1, d);
        return dt.getFullYear() === y && dt.getMonth() === (m - 1) && dt.getDate() === d;
      };
      const isMDY = checkCal(p1, p2, yyyy);
      const isDMY = !isMDY && checkCal(p2, p1, yyyy);
      if (!isMDY && !isDMY) {
        return { text: 'Double-check that date—that calendar day does not exist.', status: 'warn' };
      }
      const fmtHint = isDMY ? ' (DD/MM/YYYY)' : '';
      if (field.isBirthDate) {
        if (yyyy < 1900 || yyyy > curYear) return { text: 'Double-check birth year.', status: 'warn' };
        return { text: `\u2713 Birth date looks good${fmtHint}.`, status: 'ok' };
      }
      if (yyyy < 1950 || yyyy > curYear + 10) return { text: 'Double-check the 4-digit year.', status: 'warn' };
      return { text: `\u2713 Date looks good${fmtHint}.`, status: 'ok' };
    }

    if (fieldType === 'expdate') {
      const digits = str.replace(/\D/g, '');
      if (digits.length < 4) return { text: `${4 - digits.length} more digits for MM/YY.`, status: '' };
      const [mm, yy] = str.split('/').map(Number);
      if (mm < 1 || mm > 12) return { text: 'Double-check month (01 to 12).', status: 'warn' };
      const now = new Date();
      const fullYear = 2000 + yy;
      if (fullYear < now.getFullYear() || (fullYear === now.getFullYear() && mm < now.getMonth() + 1)) {
        return { text: 'Heads up: this expiration date appears to be in the past.', status: 'warn' };
      }
      return { text: '\u2713 Expiration date looks good.', status: 'ok' };
    }

    if (fieldType === 'card') {
      const digits = str.replace(/\D/g, '');
      const brand = detectCardBrand(digits);
      const expectedLen = brand === 'American Express' ? 15 : 16;
      if (digits.length < expectedLen) return { text: `${digits.length} of ${expectedLen} digits entered (${brand}).`, status: '' };
      if (luhnCheck(digits)) return { text: `\u2713 Card number looks good (${brand}, ${digits.length} digits).`, status: 'ok' };
      return { text: 'Double-check card number—one digit may be mistyped.', status: 'warn' };
    }

    if (fieldType === 'cvv') {
      const digits = str.replace(/\D/g, '');
      if (digits.length === 3 || digits.length === 4) return { text: '\u2713 Security code looks good.', status: 'ok' };
      return { text: 'Enter 3 digits (or 4 for Amex).', status: '' };
    }

    if (fieldType === 'phone') {
      const len = str.replace(/\D/g, '').length;
      if (str.startsWith('+') && len >= 7 && len <= 15) return { text: '\u2713 Phone number looks good.', status: 'ok' };
      if (len >= 10 && len <= 15) return { text: '\u2713 Phone number looks good.', status: 'ok' };
      return { text: `${10 - len} digits left for a 10-digit phone number (or start with + for international).`, status: '' };
    }

    if (fieldType === 'email') {
      if (str.length < 4) return { text: '', status: '' };
      if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(str)) return { text: '\u2713 Email looks good.', status: 'ok' };
      // Don't yell invalid mid-word before the user even types '@' unless they left the field!
      if (!str.includes('@') && document.activeElement && document.activeElement.type === 'email') {
        return { text: '', status: '' };
      }
      return { text: 'Make sure your email includes @ and a domain (like .com).', status: 'warn' };
    }

    if (fieldType === 'zip') {
      if (/[a-zA-Z]/.test(str)) {
        const clean = str.replace(/[^a-zA-Z0-9]/g, '');
        if (clean.length >= 4 && clean.length <= 10) return { text: '\u2713 Postal code looks good.', status: 'ok' };
        return { text: 'Keep typing your postal code.', status: '' };
      }
      const len = str.replace(/\D/g, '').length;
      if (len === 5 || len === 9) return { text: '\u2713 ZIP / postal code looks good.', status: 'ok' };
      if (len === 4) return { text: '\u2713 Postal code looks good (or add 1 more digit for US ZIP).', status: 'ok' };
      if (len < 4) return { text: `${5 - len} digits left for a 5-digit ZIP code.`, status: '' };
      return { text: `${9 - len} more digits for a 9-digit ZIP+4 code.`, status: '' };
    }

    if (fieldType === 'state') {
      if (str.length === 2) {
        if (US_STATES.has(str)) return { text: `\u2713 State looks good (${str}).`, status: 'ok' };
        if (document.activeElement && document.activeElement.tagName === 'INPUT') {
          return { text: '', status: '' };
        }
        return { text: 'Double-check 2-letter US state abbreviation.', status: 'warn' };
      }
      if (str.length > 2) return { text: '\u2713 State entered.', status: 'ok' };
      return { text: '', status: '' };
    }

    if (fieldType === 'signature') {
      if (str.length >= 2) return { text: '\u2713 Signature ready.', status: 'ok' };
      return { text: '', status: '' };
    }

    return { text: '', status: '' };
  }

  function applyFeedback(el, val, field) {
    const res = getValidationResult(val, field);
    el.textContent = res.text;
    el.classList.toggle('feedback-ok', res.status === 'ok');
    el.classList.toggle('feedback-warn', res.status === 'warn');
    return res;
  }

  function getReuseCategory(field) {
    const lbl = (field.label || '').toLowerCase();
    if (field.officeUse) return '';
    if (field.fieldType === 'email' || /\be-?mail\b/.test(lbl)) return 'email';
    if (field.fieldType === 'phone' || /\b(phone|cell|mobile)\b/.test(lbl)) return 'phone';
    if (field.fieldType === 'zip' || /\b(zip|postal)\b/.test(lbl)) return 'zip';
    if (field.fieldType === 'state' || /^state$/.test(lbl)) return 'state';
    if (/^city$/.test(lbl)) return 'city';
    if (/^address$/.test(lbl)) return 'address';
    if (/^first\b/.test(lbl)) return 'first';
    if (/^last\b/.test(lbl)) return 'last';
    if (/\b(client\s*name|name\s*on\s*card|full\s*name|policy\s*holder\s*name|patient\s*name|your\s*name|^name$)\b/.test(lbl)) return 'fullname';
    return '';
  }

  function findReusableValueFor(reuseKey, excludeFieldId) {
    if (!state.docModel) return '';
    const fields = state.docModel.fields;

    if (reuseKey === 'fullname') {
      for (const f of fields) {
        if (f.id === excludeFieldId) continue;
        if (getReuseCategory(f) === 'fullname' && typeof f.value === 'string' && f.value.trim()) return f.value.trim();
      }
      const firstF = fields.find(f => f.id !== excludeFieldId && getReuseCategory(f) === 'first' && typeof f.value === 'string' && f.value.trim());
      const lastF = fields.find(f => f.id !== excludeFieldId && getReuseCategory(f) === 'last' && typeof f.value === 'string' && f.value.trim());
      if (firstF && lastF) return `${firstF.value.trim()} ${lastF.value.trim()}`;
      return '';
    }

    for (const f of fields) {
      if (f.id === excludeFieldId) continue;
      if (getReuseCategory(f) === reuseKey && typeof f.value === 'string' && f.value.trim()) return f.value.trim();
    }
    return '';
  }

  function refreshReuseAnswerButtons() {
    if (!state.docModel) return;
    document.querySelectorAll('.reuse-answer-btn').forEach(btn => {
      const f = state.docModel.fields.find(x => x.id === btn.dataset.fieldId);
      if (!f || (typeof f.value === 'string' && f.value.trim())) {
        btn.classList.add('hidden');
        return;
      }
      const val = findReusableValueFor(btn.dataset.reuseKey, f.id);
      if (val) {
        btn.dataset.reuseVal = val;
        btn.textContent = `Reuse: "${truncate(val, 26)}"`;
        btn.classList.remove('hidden');
      } else {
        btn.classList.add('hidden');
      }
    });
  }

  function refreshReuseSignatureButtons() {
    if (!state.lastSignatureText || !state.docModel) return;
    document.querySelectorAll('.reuse-sig-btn').forEach(btn => {
      const f = state.docModel.fields.find(x => x.id === btn.dataset.fieldId);
      if (f && !f.value) {
        btn.textContent = `Reuse Signature ("${state.lastSignatureText}")`;
        btn.classList.remove('hidden');
      } else {
        btn.classList.add('hidden');
      }
    });
  }

  function isFieldFilled(field) {
    if (field.fieldType === 'signature' && field.signatureMode === 'draw') {
      return Boolean(field.signatureDataUrl);
    }
    if (field.fieldType === 'checkbox') return Boolean(field.value);
    return typeof field.value === 'string' && field.value.trim().length > 0;
  }

  function updateProgress() {
    state.hasDownloadedLatest = false;
    const visible = getVisibleFields();
    const total = visible.length;
    const filled = visible.filter(isFieldFilled).length;
    const pct = total > 0 ? Math.round((filled / total) * 100) : 0;

    els.progressText.textContent = `${filled} of ${total} fields filled`;
    els.progressPercent.textContent = `${pct}%`;
    els.progressBar.setAttribute('aria-valuenow', String(pct));
    els.progressFill.style.width = pct + '%';
  }

  /* ------------------------------------------------------------------------
     Step 3: Review, High-Contrast Preview, Print & Explicit Download
     ------------------------------------------------------------------------ */
  function bindSaveHandlers() {
    els.downloadAgainBtn.addEventListener('click', triggerDownload);
    if (els.sharePdfBtn) els.sharePdfBtn.addEventListener('click', triggerSharePdf);
    if (els.printPdfBtn) els.printPdfBtn.addEventListener('click', triggerPrintPdf);
    if (els.readAllAnswersBtn) els.readAllAnswersBtn.addEventListener('click', readAllAnswersAloud);
    if (els.step3ExportCsvBtn) els.step3ExportCsvBtn.addEventListener('click', downloadAnswersCsv);
    if (els.reviewFilterFilledBtn) {
      els.reviewFilterFilledBtn.addEventListener('click', () => {
        state.reviewFilter = 'filled';
        renderAnswersReviewList();
        announce('Showing filled answers');
      });
    }
    if (els.reviewFilterEmptyBtn) {
      els.reviewFilterEmptyBtn.addEventListener('click', () => {
        state.reviewFilter = 'empty';
        renderAnswersReviewList();
        announce('Showing empty fields');
      });
    }
    els.backToEditBtn.addEventListener('click', () => {
      setStep(2);
      els.docTitleHeading.setAttribute('tabindex', '-1');
      els.docTitleHeading.focus();
      announce('Returned to editing document');
    });
    els.clearAllBtn.addEventListener('click', confirmClearAndReset);

    document.querySelectorAll('[data-preview-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        applyPreviewContrast(btn.dataset.previewMode, true);
        announce('PDF preview changed to ' + btn.textContent.trim());
      });
    });

    if (els.previewFitBtn) {
      els.previewFitBtn.addEventListener('click', () => {
        state.previewFitWidth = !state.previewFitWidth;
        els.previewPagesHost.classList.toggle('preview-fit-width', state.previewFitWidth);
        els.previewFitBtn.setAttribute('aria-pressed', state.previewFitWidth ? 'true' : 'false');
        els.previewFitBtn.textContent = state.previewFitWidth ? 'Actual Zoom' : 'Fit Width';
        if (els.previewZoomLabel) {
          els.previewZoomLabel.textContent = state.previewFitWidth ? 'Fit' : Math.round(state.previewZoom * 100) + '%';
        }
        announce(state.previewFitWidth ? 'Preview set to Fit Width' : `Preview zoom ${Math.round(state.previewZoom * 100)} percent`);
      });
    }

    els.previewZoomOut.addEventListener('click', () => {
      state.previewFitWidth = false;
      els.previewPagesHost.classList.remove('preview-fit-width');
      if (els.previewFitBtn) {
        els.previewFitBtn.setAttribute('aria-pressed', 'false');
        els.previewFitBtn.textContent = 'Fit Width';
      }
      state.previewZoom = Math.max(0.75, +(state.previewZoom - 0.25).toFixed(2));
      renderFilledPreview();
      announce(`Preview zoom ${Math.round(state.previewZoom * 100)} percent`);
    });

    els.previewZoomIn.addEventListener('click', () => {
      state.previewFitWidth = false;
      els.previewPagesHost.classList.remove('preview-fit-width');
      if (els.previewFitBtn) {
        els.previewFitBtn.setAttribute('aria-pressed', 'false');
        els.previewFitBtn.textContent = 'Fit Width';
      }
      state.previewZoom = Math.min(2.75, +(state.previewZoom + 0.25).toFixed(2));
      renderFilledPreview();
      announce(`Preview zoom ${Math.round(state.previewZoom * 100)} percent`);
    });
  }

  async function openReviewAndPreview() {
    if (!state.originalBytes || !state.docModel || state.isPreparingPreview) return;
    clearFormError();
    if (els.downloadSuccessBanner) {
      els.downloadSuccessBanner.textContent = '';
      els.downloadSuccessBanner.classList.add('hidden');
    }
    state.isPreparingPreview = true;
    els.previewPdfBtn.disabled = true;
    const myLoadToken = state.loadToken;

    try {
      const filled = await window.ClearFormWriter.writeFilledPdf(state.originalBytes, state.docModel);
      if (myLoadToken !== state.loadToken) return;

      if (state.filledBytes && state.filledBytes.fill) state.filledBytes.fill(0);
      state.filledBytes = filled;

      if (els.writeWarningBanner) {
        const warns = Array.isArray(filled && filled.writeWarnings) ? filled.writeWarnings : [];
        if (warns.length > 0) {
          els.writeWarningBanner.textContent = warns.join(' ');
          els.writeWarningBanner.classList.remove('hidden');
        } else {
          els.writeWarningBanner.textContent = '';
          els.writeWarningBanner.classList.add('hidden');
        }
      }

      const visible = getVisibleFields();
      const filledCount = visible.filter(isFieldFilled).length;
      const unsignedCount = visible.filter(f => f.fieldType === 'signature' && !f.sectionOptional && !isFieldFilled(f)).length;
      els.saveSummaryText.textContent =
        `Placed ${filledCount} of ${visible.length} filled answers cleanly onto "${state.docModel.fileName}". Review your answers and page preview below, then click Download or Print when ready.`;

      state.reviewFilter = 'filled';
      setStep(3);
      updateShareButtonVisibility();
      renderAnswersReviewList();
      applyPreviewContrast(state.previewContrast, false);

      // On mobile / narrow viewports, default Step 3 PDF Preview to Fit Width so pages never clip horizontally!
      if (window.innerWidth <= 680) {
        state.previewFitWidth = true;
        els.previewPagesHost.classList.add('preview-fit-width');
        if (els.previewFitBtn) {
          els.previewFitBtn.setAttribute('aria-pressed', 'true');
          els.previewFitBtn.textContent = 'Actual Zoom';
        }
      }

      const saveHeading = $('save-heading');
      if (saveHeading) {
        saveHeading.setAttribute('tabindex', '-1');
        saveHeading.focus();
      }
      const sigMsg = unsignedCount > 0 ? ` Heads up: ${unsignedCount} required signature still blank.` : '';
      announce(`Review ready. ${filledCount} of ${visible.length} fields filled.${sigMsg}`);

      await renderFilledPreview();
    } catch (err) {
      showFormError('Could not prepare the filled PDF: ' + (err.message || err));
    } finally {
      state.isPreparingPreview = false;
      els.previewPdfBtn.disabled = false;
    }
  }

  function formatDisplayAnswer(field) {
    if (field.fieldType === 'signature' && field.signatureMode === 'draw') {
      return field.signatureDataUrl ? '(Drawn signature)' : '';
    }
    if (field.fieldType === 'checkbox') {
      return field.value ? 'Checked (Yes)' : '';
    }
    return String(field.value || '').trim();
  }

  function formatSpokenAnswer(field) {
    const raw = formatDisplayAnswer(field);
    if (!raw) return '';
    if (['zip', 'phone', 'card', 'cvv'].includes(field.fieldType)) {
      return raw.replace(/\d/g, d => d + ' ').replace(/\s+/g, ' ').trim();
    }
    return raw;
  }

  function getReviewIssue(field) {
    if (!field || !isFieldFilled(field)) return '';
    if (field.fieldType === 'signature' && field.signatureMode === 'draw') return '';
    const val = String(field.value || '').trim();
    if (!val) return '';

    const res = getValidationResult(val, field);
    if (res && res.status === 'warn' && res.text) return res.text;

    const ft = field.fieldType;
    const digits = val.replace(/\D/g, '');
    if (ft === 'phone') {
      const isIntl = val.startsWith('+');
      if (isIntl && digits.length < 7) return 'Phone number looks too short.';
      if (!isIntl && digits.length < 10) return `Phone number looks incomplete (${digits.length} of 10 digits).`;
    } else if (ft === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) return 'Email address looks incomplete (needs @ and a domain like .com).';
    } else if (ft === 'date') {
      if (digits.length < 8) return `Date looks incomplete (${digits.length} of 8 digits).`;
    } else if (ft === 'expdate') {
      if (digits.length < 4) return 'Expiration date looks incomplete (MM/YY).';
    } else if (ft === 'zip') {
      if (/[a-zA-Z]/.test(val)) {
        if (val.replace(/[^a-zA-Z0-9]/g, '').length < 4) return 'Postal code looks incomplete.';
      } else if (digits.length < 4 || (digits.length > 5 && digits.length < 9)) {
        return 'ZIP / postal code looks incomplete.';
      }
    } else if (ft === 'card') {
      if (digits.length < 13) return `Card number looks incomplete (${digits.length} digits).`;
    } else if (ft === 'cvv') {
      if (digits.length < 3) return 'Security code looks incomplete (needs 3 or 4 digits).';
    } else if (ft === 'state') {
      if (val.length === 1) return 'State looks incomplete.';
      if (val.length === 2 && !US_STATES.has(val.toUpperCase())) return 'Double-check 2-letter US state abbreviation.';
    } else if (ft === 'signature' && val.length < 2) {
      return 'Typed signature looks too short.';
    }
    return '';
  }

  function getStep3PendingIssues() {
    const visible = getVisibleFields();
    const unsignedSigs = visible.filter(
      f => f.fieldType === 'signature' && !f.sectionOptional && !isFieldFilled(f)
    );
    const incompleteAnswers = visible
      .filter(isFieldFilled)
      .map(f => ({ field: f, reason: getReviewIssue(f) }))
      .filter(x => Boolean(x.reason));
    return { unsignedSigs, incompleteAnswers };
  }

  function confirmSaveWithIssues(actionWord) {
    const { unsignedSigs, incompleteAnswers } = getStep3PendingIssues();
    if (!unsignedSigs.length && !incompleteAnswers.length) return true;

    const parts = [];
    if (incompleteAnswers.length) {
      parts.push(`${incompleteAnswers.length} ${incompleteAnswers.length === 1 ? 'answer looks' : 'answers look'} incomplete or mistyped`);
    }
    if (unsignedSigs.length) {
      parts.push(`${unsignedSigs.length} unsigned signature ${unsignedSigs.length === 1 ? 'field is' : 'fields are'} still blank`);
    }
    const ok = window.confirm(`Heads up: ${parts.join(' and ')}. ${actionWord} anyway?`);
    if (!ok) {
      const targetBox = incompleteAnswers.length ? els.incompleteWarningBox : els.unsignedWarningBox;
      if (targetBox && !targetBox.classList.contains('hidden')) {
        targetBox.setAttribute('tabindex', '-1');
        targetBox.focus();
        targetBox.scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
      }
    }
    return ok;
  }

  function renderAnswersReviewList() {
    const host = els.answersReviewList;
    if (!host || !state.docModel) return;
    host.innerHTML = '';

    const { unsignedSigs, incompleteAnswers } = getStep3PendingIssues();
    const issueMap = new Map(incompleteAnswers.map(x => [x.field.id, x.reason]));

    const incompleteBox = els.incompleteWarningBox;
    if (incompleteBox) {
      incompleteBox.innerHTML = '';
      if (incompleteAnswers.length) {
        incompleteBox.classList.remove('hidden');
        const p = document.createElement('p');
        p.style.margin = '0 0 10px';
        p.textContent = `Heads up: ${incompleteAnswers.length} ${incompleteAnswers.length === 1 ? 'answer looks' : 'answers look'} incomplete or mistyped:`;
        incompleteBox.appendChild(p);
        const btnRow = document.createElement('div');
        btnRow.className = 'page-jump-list';
        incompleteAnswers.forEach(({ field, reason }) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'action-btn secondary small-btn';
          b.textContent = `Jump to Fix (Page ${field.pageNum}: ${field.label})`;
          b.title = reason;
          b.addEventListener('click', () => jumpBackToEditField(field));
          btnRow.appendChild(b);
        });
        incompleteBox.appendChild(btnRow);
      } else {
        incompleteBox.classList.add('hidden');
      }
    }

    const unsignedBox = els.unsignedWarningBox;
    if (unsignedBox) {
      unsignedBox.innerHTML = '';
      if (unsignedSigs.length) {
        unsignedBox.classList.remove('hidden');
        const p = document.createElement('p');
        p.style.margin = '0 0 10px';
        p.textContent = `Heads up: ${unsignedSigs.length} unsigned signature ${unsignedSigs.length === 1 ? 'field is' : 'fields are'} still blank:`;
        unsignedBox.appendChild(p);
        const btnRow = document.createElement('div');
        btnRow.className = 'page-jump-list';
        unsignedSigs.forEach(sig => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'action-btn secondary small-btn';
          b.textContent = `Jump to Sign (Page ${sig.pageNum}: ${sig.section || sig.label})`;
          b.addEventListener('click', () => jumpBackToEditField(sig));
          btnRow.appendChild(b);
        });
        unsignedBox.appendChild(btnRow);
      } else {
        unsignedBox.classList.add('hidden');
      }
    }

    const allVisible = getVisibleFields();
    const filledFields = allVisible.filter(isFieldFilled);
    const emptyFields = allVisible.filter(f => !isFieldFilled(f));

    if (els.reviewFilterFilledBtn) {
      const isFilledTab = state.reviewFilter !== 'empty';
      els.reviewFilterFilledBtn.textContent = `Filled Answers (${filledFields.length})`;
      els.reviewFilterFilledBtn.classList.toggle('active', isFilledTab);
      els.reviewFilterFilledBtn.setAttribute('aria-pressed', isFilledTab ? 'true' : 'false');
    }
    if (els.reviewFilterEmptyBtn) {
      const isEmptyTab = state.reviewFilter === 'empty';
      els.reviewFilterEmptyBtn.textContent = `Empty Fields (${emptyFields.length})`;
      els.reviewFilterEmptyBtn.classList.toggle('active', isEmptyTab);
      els.reviewFilterEmptyBtn.setAttribute('aria-pressed', isEmptyTab ? 'true' : 'false');
    }

    if (els.readAllAnswersBtn) {
      els.readAllAnswersBtn.classList.toggle('hidden', !filledFields.length);
    }

    if (state.reviewFilter === 'empty') {
      if (!emptyFields.length) {
        const li = document.createElement('li');
        li.className = 'muted-note';
        li.textContent = 'Every visible field on this form is filled! You are ready to download or print.';
        host.appendChild(li);
        return;
      }
      emptyFields.forEach(field => {
        const row = document.createElement('li');
        row.className = 'answer-review-row';

        const info = document.createElement('div');
        const meta = document.createElement('p');
        meta.className = 'answer-review-meta';
        meta.textContent = `Page ${field.pageNum}${field.section ? ' · ' + field.section : ''}${field.sectionOptional ? ' · Optional' : ''}`;
        const lbl = document.createElement('p');
        lbl.className = 'answer-review-label';
        lbl.textContent = field.label;
        const val = document.createElement('p');
        val.className = 'muted-note zero-margin';
        val.textContent = 'Not filled yet';

        info.appendChild(meta);
        info.appendChild(lbl);
        info.appendChild(val);
        row.appendChild(info);

        const fillBtn = document.createElement('button');
        fillBtn.type = 'button';
        fillBtn.className = 'action-btn secondary small-btn';
        fillBtn.textContent = 'Fill This Field';
        fillBtn.setAttribute('aria-label', `Fill Page ${field.pageNum} ${field.section ? field.section + ' ' : ''}${field.label}`);
        fillBtn.addEventListener('click', () => jumpBackToEditField(field));
        row.appendChild(fillBtn);

        host.appendChild(row);
      });
      return;
    }

    if (!filledFields.length) {
      const li = document.createElement('li');
      li.className = 'muted-note';
      li.textContent = 'You have not entered any answers yet. Click "Go Back and Edit" to fill out the form.';
      host.appendChild(li);
      return;
    }

    filledFields.forEach(field => {
      const row = document.createElement('li');
      row.className = 'answer-review-row';

      const info = document.createElement('div');
      const meta = document.createElement('p');
      meta.className = 'answer-review-meta';
      meta.textContent = `Page ${field.pageNum}${field.section ? ' · ' + field.section : ''}`;
      const lbl = document.createElement('p');
      lbl.className = 'answer-review-label';
      lbl.textContent = field.label;
      const val = document.createElement('p');
      val.className = 'answer-review-value';
      val.textContent = formatDisplayAnswer(field);

      info.appendChild(meta);
      info.appendChild(lbl);
      info.appendChild(val);
      const issueReason = issueMap.get(field.id);
      if (issueReason) {
        const warnP = document.createElement('p');
        warnP.className = 'answer-review-issue';
        warnP.textContent = `\u26A0 Needs check: ${issueReason}`;
        info.appendChild(warnP);
      }
      row.appendChild(info);

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'action-btn secondary small-btn';
      editBtn.textContent = 'Edit';
      editBtn.setAttribute('aria-label', `Edit Page ${field.pageNum} ${field.section ? field.section + ' ' : ''}${field.label}`);
      editBtn.addEventListener('click', () => jumpBackToEditField(field));
      row.appendChild(editBtn);

      host.appendChild(row);
    });
  }

  function readAllAnswersAloud() {
    const filledFields = getVisibleFields().filter(isFieldFilled);
    if (!filledFields.length) return;
    const summary = filledFields
      .map(f => `${f.label}: ${formatSpokenAnswer(f)}`)
      .join('. ');
    speakLong(`Reviewing your ${filledFields.length} filled answers. ${summary}`);
  }

  function jumpBackToEditField(field) {
    setStep(2, false, true);
    if (state.viewMode === 'read-only') {
      state.viewMode = 'all';
      syncModeButtons();
      renderWholeFormView();
    }
    if (state.viewMode === 'focus') {
      const items = getFocusItems();
      const idx = items.findIndex(it => it.kind === 'field' && it.id === field.id);
      if (idx >= 0) {
        state.focusIndex = idx;
        renderFocusView(true);
      }
    } else {
      focusWholeFormField(field.id);
    }
  }

  function canNativeSharePdf() {
    if (!navigator.share || !navigator.canShare || typeof File !== 'function') return false;
    try {
      const probe = new File([new Uint8Array([37, 80, 68, 70])], 'probe.pdf', { type: 'application/pdf' });
      return navigator.canShare({ files: [probe] });
    } catch (_) {
      return false;
    }
  }

  function updateShareButtonVisibility() {
    if (!els.sharePdfBtn) return;
    els.sharePdfBtn.classList.toggle('hidden', !canNativeSharePdf());
  }

  async function triggerSharePdf() {
    if (!state.filledBytes || !state.docModel) return;
    if (!confirmSaveWithIssues('Share')) return;
    const baseName = safeBaseName();
    const outName = `${baseName}-filled.pdf`;
    try {
      const file = new File([state.filledBytes], outName, { type: 'application/pdf' });
      await navigator.share({
        title: outName,
        files: [file]
      });
      if (els.downloadSuccessBanner) {
        els.downloadSuccessBanner.textContent = `\u2713 Shared "${outName}"! Your original blank PDF was not modified.`;
        els.downloadSuccessBanner.classList.remove('hidden');
      }
      state.hasDownloadedLatest = true;
      announce(`Shared ${outName}`);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      triggerDownload();
    }
  }

  function registerBlobUrl(blob, autoRevokeMs) {
    const url = URL.createObjectURL(blob);
    state.activeBlobUrls.add(url);
    if (autoRevokeMs) {
      const t = setTimeout(() => {
        revokeTrackedBlobUrl(url);
        state.activeCleanupTimers.delete(t);
      }, autoRevokeMs);
      state.activeCleanupTimers.add(t);
    }
    return url;
  }

  function revokeTrackedBlobUrl(url) {
    if (!url) return;
    try { URL.revokeObjectURL(url); } catch (_) {}
    state.activeBlobUrls.delete(url);
  }

  function cleanupAllBlobsAndPrintFrames() {
    state.activeCleanupTimers.forEach(t => clearTimeout(t));
    state.activeCleanupTimers.clear();
    state.activePrintFrames.forEach(f => {
      if (f && f.parentNode) f.parentNode.removeChild(f);
    });
    state.activePrintFrames.clear();
    state.activeBlobUrls.forEach(u => {
      try { URL.revokeObjectURL(u); } catch (_) {}
    });
    state.activeBlobUrls.clear();
  }

  function zeroSensitiveMemoryBuffers() {
    try {
      if (state.originalBytes) new Uint8Array(state.originalBytes).fill(0);
    } catch (_) {}
    try {
      if (state.filledBytes && state.filledBytes.fill) state.filledBytes.fill(0);
    } catch (_) {}
    state.originalBytes = null;
    state.filledBytes = null;
  }

  function safeBaseName() {
    const raw = (state.docModel && state.docModel.fileName)
      ? state.docModel.fileName
          .replace(/\.pdf$/i, '')
          .replace(/[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g, '')
          .replace(/[<>:"/\\|?*\x00-\x1F]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : '';
    return (raw || 'document').slice(0, 120).trim() || 'document';
  }

  function triggerPrintPdf() {
    if (!state.filledBytes) return;
    if (!confirmSaveWithIssues('Print')) return;
    const blob = new Blob([state.filledBytes], { type: 'application/pdf' });
    const url = registerBlobUrl(blob, 0);

    // Safari / iOS often prints blank from hidden 0x0 PDF iframes; open directly in a new tab there
    const ua = navigator.userAgent || '';
    const isSafariOrIos = (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|Android/i.test(ua)) || /iPhone|iPad|iPod/i.test(ua);
    if (isSafariOrIos) {
      window.open(url, '_blank', 'noopener,noreferrer');
      announce('Opened your filled PDF in a new tab so you can print it cleanly');
      const t = setTimeout(() => { revokeTrackedBlobUrl(url); state.activeCleanupTimers.delete(t); }, 240000);
      state.activeCleanupTimers.add(t);
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('tabindex', '-1');
    iframe.title = 'Print PDF frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = url;
    state.activePrintFrames.add(iframe);

    const scheduleCleanup = (ms) => {
      const t = setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        state.activePrintFrames.delete(iframe);
        revokeTrackedBlobUrl(url);
        state.activeCleanupTimers.delete(t);
      }, ms);
      state.activeCleanupTimers.add(t);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        announce('Opened print dialog for your filled PDF');
      } catch (_) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      scheduleCleanup(180000);
    };
    iframe.onerror = () => {
      scheduleCleanup(1000);
      window.open(url, '_blank', 'noopener,noreferrer');
    };
    // Fallback cleanup if onload never fires on mobile browsers
    scheduleCleanup(240000);
    document.body.appendChild(iframe);
  }

  function triggerDownload() {
    if (!state.filledBytes || !state.docModel) return;
    if (!confirmSaveWithIssues('Download')) return;
    const blob = new Blob([state.filledBytes], { type: 'application/pdf' });
    const url = registerBlobUrl(blob, 15000);
    const baseName = safeBaseName();
    const outName = `${baseName}-filled.pdf`;
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (els.downloadSuccessBanner) {
      els.downloadSuccessBanner.textContent = `\u2713 Saved "${outName}" to your Downloads folder! You can now attach it to an email or print it (your original blank PDF was not changed).`;
      els.downloadSuccessBanner.classList.remove('hidden');
    }
    state.hasDownloadedLatest = true;
    announce(`Saved ${outName} to your Downloads folder`);
  }

  function releasePreviewCanvases() {
    if (!els.previewPagesHost) return;
    els.previewPagesHost.querySelectorAll('canvas').forEach(c => {
      c.width = 0;
      c.height = 0;
    });
  }

  async function renderFilledPreview() {
    if (!state.filledBytes) return;
    state.previewRenderToken += 1;
    const myToken = state.previewRenderToken;
    els.previewZoomLabel.textContent = state.previewFitWidth ? 'Fit' : Math.round(state.previewZoom * 100) + '%';
    const host = els.previewPagesHost;
    releasePreviewCanvases();
    host.innerHTML = '<p class="muted-note">Rendering preview pages...</p>';

    let pdfDoc = null;
    try {
      pdfDoc = await window.pdfjsLib.getDocument({
        data: new Uint8Array(state.filledBytes.slice(0)),
        useSystemFonts: true,
        isEvalSupported: false
      }).promise;

      if (myToken !== state.previewRenderToken) return;
      host.innerHTML = '';

      for (let p = 1; p <= pdfDoc.numPages; p++) {
        if (myToken !== state.previewRenderToken) return;
        const page = await pdfDoc.getPage(p);
        let viewport = page.getViewport({ scale: state.previewZoom });
        const maxAxis = Math.max(viewport.width, viewport.height);
        if (maxAxis > 4096) {
          viewport = page.getViewport({ scale: state.previewZoom * (4096 / maxAxis) });
        }

        const frame = document.createElement('div');
        frame.className = 'preview-page-frame';
        frame.setAttribute('tabindex', '0');
        const lbl = document.createElement('p');
        lbl.className = 'preview-page-label';
        lbl.textContent = `Page ${p} of ${pdfDoc.numPages}`;
        frame.appendChild(lbl);

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Preview of filled PDF page ${p}`);
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport }).promise;

        if (myToken !== state.previewRenderToken) return;
        frame.appendChild(canvas);
        host.appendChild(frame);
      }
    } catch (err) {
      if (myToken === state.previewRenderToken) {
        host.innerHTML = '<p class="error-banner">Preview could not be rendered, but your PDF is ready to download above.</p>';
      }
    } finally {
      if (pdfDoc) {
        try { await pdfDoc.destroy(); } catch (_) {}
      }
    }
  }

  function confirmClearAndReset() {
    if (state.docModel && !state.hasDownloadedLatest) {
      const filledCount = getVisibleFields().filter(isFieldFilled).length;
      if (filledCount > 0) {
        const ok = window.confirm(`Clear all ${filledCount} entered ${filledCount === 1 ? 'answer' : 'answers'} and start over? Make sure you have already downloaded your filled PDF.`);
        if (!ok) return;
      }
    }
    clearAndReset();
  }

  function clearAndReset(fromPopState = false) {
    stopSpeaking();
    state.loadToken += 1;
    state.previewRenderToken += 1;
    state.isPreparingPreview = false;
    cleanupAllBlobsAndPrintFrames();
    releasePreviewCanvases();
    if (state.docModel && Array.isArray(state.docModel.fields)) {
      state.docModel.fields.forEach(f => { f.value = ''; f.signatureDataUrl = ''; f.userEdited = false; });
    }
    zeroSensitiveMemoryBuffers();

    state.docModel = null;
    state.focusIndex = 0;
    state.reviewFilter = 'filled';
    state.showReading = true;
    state.previewFitWidth = false;
    state.lastSectionJumpIndex = -1;
    state.lastFocusedFieldId = '';
    state.lastSignatureText = '';
    state.lastSignatureDataUrl = '';
    if (els.downloadSuccessBanner) {
      els.downloadSuccessBanner.textContent = '';
      els.downloadSuccessBanner.classList.add('hidden');
    }
    if (els.xfaNotice) els.xfaNotice.classList.add('hidden');
    if (els.toggleReading) els.toggleReading.checked = true;
    if (els.formOptionsDrawer) els.formOptionsDrawer.classList.add('hidden');
    if (els.toggleFormOptionsBtn) els.toggleFormOptionsBtn.setAttribute('aria-expanded', 'false');
    const previewDetails = $('visual-preview-details');
    if (previewDetails) previewDetails.open = true;
    if (els.previewPagesHost) els.previewPagesHost.classList.remove('preview-fit-width');
    if (els.previewFitBtn) {
      els.previewFitBtn.setAttribute('aria-pressed', 'false');
      els.previewFitBtn.textContent = 'Fit Width';
    }

    els.fileInput.value = '';
    els.uploadStatus.textContent = '';
    els.uploadStatus.classList.add('hidden');
    els.uploadError.textContent = '';
    els.uploadError.classList.add('hidden');
    clearFormError();
    if (els.encryptedNotice) els.encryptedNotice.classList.add('hidden');
    if (els.xfaNotice) els.xfaNotice.classList.add('hidden');
    if (els.signedPdfNotice) els.signedPdfNotice.classList.add('hidden');
    if (els.scannedNotice) els.scannedNotice.classList.add('hidden');
    if (els.hybridScannedNotice) els.hybridScannedNotice.classList.add('hidden');
    if (els.ocrCompleteNotice) els.ocrCompleteNotice.classList.add('hidden');
    if (els.ocrProgressWrap) els.ocrProgressWrap.classList.add('hidden');
    if (els.cancelOcrBtn) els.cancelOcrBtn.classList.add('hidden');
    if (els.runOcrBtn) els.runOcrBtn.disabled = false;
    if (els.runOcrFirst5Btn) els.runOcrFirst5Btn.disabled = false;
    if (els.runHybridOcrBtn) els.runHybridOcrBtn.disabled = false;
    if (els.writeWarningBanner) {
      els.writeWarningBanner.textContent = '';
      els.writeWarningBanner.classList.add('hidden');
    }
    state.ocrToken += 1;
    state.isRunningOcr = false;
    state.ocrCachePages = {};
    state.ocrCacheLines = {};
    if (window.ReadAndFillOcr) window.ReadAndFillOcr.terminateWorker();
    if (els.prefilledNotice) els.prefilledNotice.classList.add('hidden');
    if (els.downloadSuccessBanner) {
      els.downloadSuccessBanner.textContent = '';
      els.downloadSuccessBanner.classList.add('hidden');
    }

    els.wholeFormContainer.innerHTML = '';
    els.focusCardHost.innerHTML = '';
    els.previewPagesHost.innerHTML = '';
    if (els.answersReviewList) els.answersReviewList.innerHTML = '';
    if (els.incompleteWarningBox) {
      els.incompleteWarningBox.innerHTML = '';
      els.incompleteWarningBox.classList.add('hidden');
    }
    if (els.unsignedWarningBox) {
      els.unsignedWarningBox.innerHTML = '';
      els.unsignedWarningBox.classList.add('hidden');
    }
    els.keyInfoBody.innerHTML = '';
    els.keyInfoSummary.textContent = 'Key Info, Contacts & Page Jump Map';
    els.keyAlertHost.innerHTML = '';
    els.keyAlertHost.classList.add('hidden');
    els.docTitleHeading.textContent = 'Document';
    els.pdfTypeBadge.textContent = 'PDF Detected';
    els.pdfStatsBadge.textContent = '0 fields';
    setButtonTextWithArrow(els.jumpFirstFieldBtn, 'Start Filling Form', '\u2193');
    els.progressText.textContent = '0 of 0 fields filled';
    els.progressPercent.textContent = '0%';
    els.progressFill.style.width = '0%';
    els.focusCounter.textContent = 'Item 1 of 1';
    els.saveSummaryText.textContent = '';

    setStep(1, fromPopState);
    if (els.chooseFileBtn) els.chooseFileBtn.focus();
    announce('Cleared all document data from memory. Ready for a new PDF.');
  }

  /* ------------------------------------------------------------------------
     Global Keyboard Shortcuts (respects open dialogs & editing controls)
     ------------------------------------------------------------------------ */
  function bindGlobalShortcuts() {
    document.addEventListener('keydown', (e) => {
      const dialogOpen = Boolean(document.querySelector('dialog[open]'));
      const activeTag = (document.activeElement && document.activeElement.tagName || '').toUpperCase();
      const isEditingControl = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

      if (e.key === 'Escape' && state.isLongSpeechActive) {
        e.preventDefault();
        stopSpeaking(true);
        announce('Stopped reading aloud');
        return;
      }

      // Escape closes open Settings or More Options drawers when speech isn't active and no modal is open
      if (e.key === 'Escape' && !dialogOpen) {
        if (els.settingsDrawer && !els.settingsDrawer.classList.contains('hidden')) {
          e.preventDefault();
          els.settingsDrawer.classList.add('hidden');
          els.toggleSettingsBtn.setAttribute('aria-expanded', 'false');
          els.toggleSettingsBtn.focus();
          announce('Display and voice settings collapsed');
          return;
        }
        if (els.formOptionsDrawer && !els.formOptionsDrawer.classList.contains('hidden')) {
          e.preventDefault();
          els.formOptionsDrawer.classList.add('hidden');
          els.toggleFormOptionsBtn.setAttribute('aria-expanded', 'false');
          els.toggleFormOptionsBtn.focus();
          announce('More options collapsed');
          return;
        }
      }

      // Alt+P works anywhere to Pause/Resume Read Aloud without colliding with buttons or text!
      if (state.isLongSpeechActive && e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        togglePauseSpeech();
        return;
      }

      // Audiobook-style Playback Shortcuts when Read Aloud is active & user is not typing in a field or dialog
      if (state.isLongSpeechActive && !dialogOpen && !isEditingControl && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === ' ' && activeTag !== 'BUTTON' && activeTag !== 'A' && activeTag !== 'SUMMARY') {
          e.preventDefault();
          togglePauseSpeech();
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          seekSpeechSeconds(-15);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          seekSpeechSeconds(15);
          return;
        }
      }

      // Never run Step 2 form shortcuts while a modal dialog is open!
      if (dialogOpen) return;

      if (!els.viewForm.classList.contains('hidden')) {
        if (e.altKey && (e.key === 'j' || e.key === 'J')) {
          e.preventDefault();
          jumpToNextFillableField();
          return;
        }
        if (e.altKey && (e.key === 'n' || e.key === 'N')) {
          e.preventDefault();
          jumpToNextFillableSection();
          return;
        }
        const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
        if (state.viewMode === 'focus' && (!isEditingControl || !isMac) && !e.ctrlKey && !e.metaKey) {
          if (e.altKey && e.key === 'ArrowRight') {
            e.preventDefault();
            moveFocus(1);
          } else if (e.altKey && e.key === 'ArrowLeft') {
            e.preventDefault();
            moveFocus(-1);
          }
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Accessible Reader & Conversion Exports (Read Whole PDF / HTML / TXT)
     ------------------------------------------------------------------------ */
  function readWholeDocumentAloud() {
    if (!state.docModel) return;
    const parts = [];
    for (const page of state.docModel.pages) {
      const pageParts = [];
      for (const item of page.items) {
        if (item.kind === 'heading') pageParts.push(item.text + '.');
        else if (item.kind === 'reading') {
          if (item.isList) pageParts.push(...item.bullets.map(b => b + '.'));
          else pageParts.push(...item.paragraphs);
        } else if (item.kind === 'field' && state.viewMode !== 'read-only' && !(state.hideOfficeUse && item.officeUse)) {
          const val = formatSpokenAnswer(item);
          pageParts.push(val ? `${item.label}: ${val}.` : `${item.label}, blank field.`);
        }
      }
      if (pageParts.length) {
        parts.push(`Page ${page.pageNum}.`, ...pageParts);
      }
    }
    const text = parts.join(' ').trim();
    if (!text) {
      announce('No readable text found in this PDF.');
      return;
    }
    speakLong(text);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function downloadAccessibleHtml() {
    if (!state.docModel) return;
    const model = state.docModel;
    const baseName = safeBaseName();
    const activeTheme = Array.from(document.documentElement.classList).find(c => VALID_THEMES.has(c)) || 'theme-yellow-black';
    const activeSizePx = getComputedStyle(document.documentElement).getPropertyValue('--base-font').trim() || '24px';

    let bodyHtml = '';
    for (const page of model.pages) {
      bodyHtml += `<section aria-labelledby="p${page.pageNum}"><h2 id="p${page.pageNum}">Page ${page.pageNum} — ${escapeHtml(page.title)}</h2>`;
      for (const item of page.items) {
        if (item.kind === 'heading') {
          bodyHtml += `<h3>${escapeHtml(item.text)}</h3>`;
        } else if (item.kind === 'reading') {
          if (item.isList) {
            bodyHtml += '<ul>' + item.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('') + '</ul>';
          } else {
            bodyHtml += item.paragraphs.map(p => `<p>${escapeHtml(p)}</p>`).join('');
          }
        } else if (item.kind === 'field' && !(state.hideOfficeUse && item.officeUse)) {
          const ans = formatDisplayAnswer(item) || '(blank)';
          bodyHtml += `<p class="ans"><strong>${escapeHtml(item.label)}:</strong> ${escapeHtml(ans).replace(/\n/g, '<br>')}</p>`;
        }
      }
      bodyHtml += '</section>';
    }

    const dyslexiaClass = state.dyslexiaFriendly ? ' dyslexia-friendly' : '';
    const htmlDoc = `<!DOCTYPE html>
<html lang="en" class="${escapeHtml(activeTheme)}${dyslexiaClass}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; img-src 'none';">
<title>${escapeHtml(baseName)} — Accessible Copy (Read &amp; Fill)</title>
<style>
  :root { --sz: ${escapeHtml(activeSizePx)}; --bg: #000; --fg: #ffe600; --card: #141414; --bd: #ffe600; }
  html.theme-white-black { --bg: #000; --fg: #fff; --card: #121417; --bd: #fff; }
  html.theme-black-white { --bg: #fff; --fg: #000; --card: #f3f4f6; --bd: #000; }
  html.theme-cream { --bg: #faf3e0; --fg: #1a1510; --card: #f2e7cb; --bd: #2a2118; }
  html.dyslexia-friendly body { letter-spacing: 0.05em; word-spacing: 0.14em; line-height: 1.9; font-family: Verdana, Tahoma, "Segoe UI", Arial, sans-serif; }
  body { margin: 0; padding: 24px; background: var(--bg); color: var(--fg); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; font-size: var(--sz); font-weight: 600; line-height: 1.65; overflow-wrap: anywhere; }
  main { max-width: 820px; margin: 0 auto; }
  header { padding-bottom: 18px; margin-bottom: 24px; border-bottom: 3px solid var(--bd); }
  .bar { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
  button { font-family: inherit; font-weight: 800; font-size: 18px; line-height: 1.2; padding: 10px 16px; border: 2px solid var(--bd); border-radius: 10px; background: var(--card); color: var(--fg); cursor: pointer; }
  section { background: var(--card); border: 2px solid var(--bd); border-radius: 12px; padding: 22px; margin-bottom: 24px; }
  h1 { margin: 0 0 8px; font-size: 1.5em; }
  h2 { margin: 0 0 14px; font-size: 1.25em; border-bottom: 2px solid var(--bd); padding-bottom: 8px; }
  h3 { margin: 20px 0 10px; font-size: 1.1em; }
  ul { padding-left: 28px; }
  li { margin-bottom: 8px; }
  .ans { white-space: pre-wrap; }
</style>
</head>
<body>
<main>
  <header>
    <h1>${escapeHtml(baseName)}</h1>
    <p>Converted locally by Read &amp; Fill into an offline, screen-reader-friendly copy.</p>
    <div class="bar" role="region" aria-label="Reading display controls">
      <button type="button" data-t="theme-yellow-black">Yellow / Black</button>
      <button type="button" data-t="theme-white-black">White / Black</button>
      <button type="button" data-t="theme-black-white">Black / White</button>
      <button type="button" data-t="theme-cream">Cream</button>
      <button type="button" data-s="22px">Large</button>
      <button type="button" data-s="30px">Huge</button>
      <button type="button" data-s="40px">Massive</button>
    </div>
  </header>
  ${bodyHtml}
</main>
<script>
  document.querySelectorAll('[data-t]').forEach(function(b){ b.addEventListener('click', function(){ document.documentElement.className = b.getAttribute('data-t'); }); });
  document.querySelectorAll('[data-s]').forEach(function(b){ b.addEventListener('click', function(){ document.documentElement.style.setProperty('--sz', b.getAttribute('data-s')); }); });
</script>
</body>
</html>`;

    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = registerBlobUrl(blob, 15000);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}-accessible.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    announce(`Downloaded accessible copy: ${baseName}-accessible.html`);
  }

  function downloadPlainText() {
    if (!state.docModel) return;
    const model = state.docModel;
    const baseName = safeBaseName();
    const lines = [baseName, '='.repeat(baseName.length), ''];

    for (const page of model.pages) {
      lines.push(`--- Page ${page.pageNum}: ${page.title} ---`, '');
      for (const item of page.items) {
        if (item.kind === 'heading') {
          lines.push(item.text.toUpperCase(), '');
        } else if (item.kind === 'reading') {
          if (item.isList) {
            item.bullets.forEach(b => lines.push('* ' + b));
            lines.push('');
          } else {
            item.paragraphs.forEach(p => lines.push(p, ''));
          }
        } else if (item.kind === 'field' && !(state.hideOfficeUse && item.officeUse)) {
          const ans = (formatDisplayAnswer(item) || '(blank)').replace(/\r?\n/g, '\r\n');
          lines.push(`${item.label}: ${ans}`);
        }
      }
      lines.push('');
    }

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
    const url = registerBlobUrl(blob, 15000);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}-accessible.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    announce(`Downloaded plain text copy: ${baseName}-accessible.txt`);
  }

  function csvSafeCell(val) {
    let s = String(val === null || val === undefined ? '' : val).replace(/\r?\n/g, ' ').trim();
    // Prevent Excel / Sheets formula injection (DDE / CSV injection) from untrusted PDF text
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function downloadAnswersCsv() {
    if (!state.docModel) return;
    const baseName = safeBaseName();
    const visible = getVisibleFields();
    const readOnlyItems = (state.docModel.items || []).filter(it => it.kind === 'reading' && it.isReadOnlyField);
    if (!visible.length && !readOnlyItems.length) {
      announce('No form fields were detected in this PDF to export to CSV.');
      return;
    }

    const rows = [
      ['Page', 'Section', 'Field', 'Answer', 'Status'].map(csvSafeCell).join(',')
    ];

    let filledCount = 0;
    visible.forEach(field => {
      const filled = isFieldFilled(field);
      if (filled) filledCount += 1;
      const answer = filled ? formatDisplayAnswer(field) : '';
      rows.push([
        field.pageNum || 1,
        field.section || '',
        field.label || 'Field',
        answer,
        filled ? 'Filled' : 'Blank'
      ].map(csvSafeCell).join(','));
    });

    readOnlyItems.forEach(ro => {
      filledCount += 1;
      rows.push([
        ro.pageNum || 1,
        ro.section || '',
        ro.readOnlyLabel || 'Read-Only Field',
        ro.readOnlyValue || '',
        'Read-Only'
      ].map(csvSafeCell).join(','));
    });

    const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = registerBlobUrl(blob, 15000);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}-answers.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    const hiddenOfficeCount = state.hideOfficeUse
      ? (state.docModel.fields || []).filter(f => f.officeUse).length
      : 0;
    const officeNote = hiddenOfficeCount > 0
      ? ` (${hiddenOfficeCount} hidden office-use ${hiddenOfficeCount === 1 ? 'field' : 'fields'} excluded; uncheck Hide Office-Use Fields under More Options to include)`
      : '';
    announce(`Exported ${filledCount} of ${visible.length + readOnlyItems.length} fields to ${baseName}-answers.csv for Excel${officeNote}`);
  }

  /* ------------------------------------------------------------------------
     Privacy & Offline Proof Modals, Strict Config Validation & PWA
     ------------------------------------------------------------------------ */
  function isSafeHttpsUrl(str) {
    if (!str || typeof str !== 'string') return false;
    try {
      const u = new URL(str.trim());
      return u.protocol === 'https:' && Boolean(u.hostname);
    } catch (_) {
      return false;
    }
  }

  function updateLiveNetworkAudit() {
    const auditBox = $('live-network-audit');
    if (!auditBox) return;
    let externalHosts = 0;
    try {
      const entries = performance.getEntriesByType('resource') || [];
      const extSet = new Set();
      entries.forEach(e => {
        try {
          const u = new URL(e.name);
          if ((u.protocol === 'http:' || u.protocol === 'https:') && u.origin !== location.origin) {
            extSet.add(u.origin);
          }
        } catch (_) {}
      });
      externalHosts = extSet.size;
    } catch (_) {}

    auditBox.classList.toggle('is-offline', externalHosts === 0);
    auditBox.textContent = externalHosts === 0
      ? `\u2713 Page Network Check: 0 outside websites contacted by this page's resources (note: third-party browser extensions are outside any page's control).`
      : `Heads up: ${externalHosts} external host(s) seen in your browser's resource log (often caused by a browser extension). Read & Fill itself sends zero data online.`;
  }

  function initModalsAndConfig() {
    const cfg = window.READANDFILL_CONFIG || window.CLEARFORM_CONFIG || {};

    if (isSafeHttpsUrl(cfg.githubUrl)) {
      const wrap = $('privacy-github-wrap');
      const link = $('privacy-github-link');
      if (wrap && link) {
        link.href = cfg.githubUrl.trim();
        wrap.classList.remove('hidden');
      }
    }

    if (cfg.contactEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.contactEmail.trim())) {
      const email = cfg.contactEmail.trim();
      const line = $('a11y-contact-line');
      if (line) {
        line.textContent = 'Accessibility feedback or questions: ';
        const a = document.createElement('a');
        a.className = 'inline-link';
        a.href = `mailto:${email}`;
        a.textContent = email;
        line.appendChild(a);
        line.classList.remove('hidden');
      }
      const footerLine = $('footer-contact-line');
      const footerLink = $('footer-contact-link');
      if (footerLine && footerLink) {
        footerLink.href = `mailto:${email}`;
        footerLink.textContent = email;
        footerLine.classList.remove('hidden');
      }
    }

    // Only show Donate controls when a valid HTTPS donateUrl is configured (never expose raw developer setup warnings!)
    if (isSafeHttpsUrl(cfg.donateUrl)) {
      const donateWrap = $('donate-live-wrap');
      const donateLink = $('donate-external-link');
      const footerDonate = $('footer-donate-btn');
      const step3Nudge = $('support-nudge-box');
      if (donateWrap && donateLink) {
        donateLink.href = cfg.donateUrl.trim();
        donateWrap.classList.remove('hidden');
      }
      if (footerDonate) footerDonate.classList.remove('hidden');
      if (step3Nudge) step3Nudge.classList.remove('hidden');
    }

    let dialogReturnFocusEl = null;

    const openDialog = (id) => {
      const dlg = $(id);
      if (!dlg) return;
      dialogReturnFocusEl = document.activeElement;
      if (id === 'modal-privacy') updateLiveNetworkAudit();
      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', 'open');
      // Focus the dialog title (h2) instead of Close button so NVDA announces the dialog title immediately!
      const heading = dlg.querySelector('h2[tabindex="-1"]');
      if (heading) heading.focus();
    };

    const restoreDialogFocus = () => {
      if (dialogReturnFocusEl && dialogReturnFocusEl.isConnected && dialogReturnFocusEl.offsetParent !== null) {
        try { dialogReturnFocusEl.focus({ preventScroll: true }); } catch (_) {}
      }
      dialogReturnFocusEl = null;
    };

    const closeDialog = (id) => {
      const dlg = $(id);
      if (!dlg) return;
      stopSpeaking();
      if (typeof dlg.close === 'function') dlg.close();
      else {
        dlg.removeAttribute('open');
        restoreDialogFocus();
      }
    };

    ['open-privacy-badge-btn', 'open-privacy-from-upload-btn', 'footer-privacy-btn'].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('click', () => openDialog('modal-privacy'));
    });

    ['footer-a11y-btn', 'top-tips-btn'].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('click', () => openDialog('modal-a11y'));
    });

    ['footer-donate-btn', 'open-donate-step3-btn'].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('click', () => openDialog('modal-donate'));
    });

    document.querySelectorAll('[data-close-dialog]').forEach(btn => {
      btn.addEventListener('click', () => closeDialog(btn.dataset.closeDialog));
    });

    document.querySelectorAll('dialog.a11y-dialog').forEach(dlg => {
      dlg.addEventListener('close', () => {
        stopSpeaking();
        restoreDialogFocus();
      });
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg && e.detail > 0) {
          const rect = dlg.getBoundingClientRect();
          const outside = e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
          if (outside) closeDialog(dlg.id);
        }
      });
    });

    // In-modal Read Aloud buttons toggle cleanly between Read Aloud / Stop Reading right inside the <dialog>!
    const bindModalReadBtn = (btnId, dialogId) => {
      const btn = $(btnId);
      if (!btn) return;
      btn.addEventListener('click', () => {
        if (state.isLongSpeechActive && state.speechModalTriggerBtn === btn) {
          stopSpeaking();
          return;
        }
        const body = $(dialogId).querySelector('.dialog-body');
        if (body) {
          speakLong(body.innerText.replace(/\s+/g, ' ').trim(), { modalTriggerBtn: btn, focusControls: false });
        }
      });
    };
    bindModalReadBtn('read-privacy-aloud-btn', 'modal-privacy');
    bindModalReadBtn('read-a11y-aloud-btn', 'modal-a11y');

    const clearPrefsBtn = $('clear-prefs-btn');
    if (clearPrefsBtn) {
      clearPrefsBtn.addEventListener('click', () => {
        try {
          ['readandfill_theme','readandfill_size','readandfill_speed','readandfill_voice','readandfill_hover_speech','readandfill_dyslexia','readandfill_preview_contrast',
           'clearform_theme','clearform_size','clearform_speed','clearform_voice','clearform_hover_speech','clearform_preview_contrast'
          ].forEach(k => localStorage.removeItem(k));
        } catch (_) {}
        applyTheme('theme-yellow-black', false);
        applySize('size-large', false);
        applyVoiceSpeed(1.0, false);
        applyDyslexiaMode(false, false);
        applyPreviewContrast('preview-dark', false);
        state.selectedVoiceURI = '';
        state.hoverSpeechEnabled = false;
        els.toggleHoverSpeech.checked = false;
        if (els.voiceSelect) els.voiceSelect.value = '';
        clearPrefsBtn.textContent = 'Display Settings Reset';
        announce('Display settings reset to High-Contrast Large default');
        setTimeout(() => { clearPrefsBtn.textContent = 'Reset Saved Display Settings'; }, 2500);
      });
    }
  }

  function initOfflineStatusAndPwa() {
    const pillBtn = $('open-privacy-badge-btn');
    const pillText = $('privacy-pill-text');
    const netBox = $('live-network-status');
    let swReady = false;

    const syncOnlineStatus = async () => {
      const isOnline = navigator.onLine;
      const ocrReady = (window.ReadAndFillOcr && typeof window.ReadAndFillOcr.isOcrCachedOffline === 'function')
        ? await window.ReadAndFillOcr.isOcrCachedOffline()
        : false;
      const ocrTag = ocrReady
        ? 'Offline OCR engine: Ready for Airplane Mode.'
        : 'Offline OCR engine: Loads on first scan (then stays cached offline).';
      if (pillBtn) pillBtn.classList.toggle('is-offline', !isOnline);
      if (pillText) {
        pillText.textContent = isOnline
          ? '100% Private \u00B7 Verify Offline'
          : 'Offline Mode Verified \u00B7 100% Private';
      }
      if (netBox) {
        netBox.classList.toggle('is-offline', !isOnline);
        if (!isOnline) {
          netBox.textContent = `\u2713 Offline / Airplane Mode Verified! PDF app: working offline. ${ocrTag}`;
        } else if (swReady) {
          netBox.textContent = `\u2713 PDF app offline cache ready (safe to test Airplane Mode now). ${ocrTag}`;
        } else {
          netBox.textContent = `Current status: Connected to internet. PDF app caches automatically for Airplane Mode. ${ocrTag}`;
        }
      }
    };

    syncOnlineStatus();
    ['open-privacy-badge-btn', 'open-privacy-from-upload-btn', 'footer-privacy-btn'].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('click', syncOnlineStatus);
    });
    window.addEventListener('online', () => { syncOnlineStatus(); announce('Back online.'); });
    window.addEventListener('offline', () => { syncOnlineStatus(); announce('Offline mode verified. Read and Fill still works completely without internet.'); });

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').then(() => {
        return navigator.serviceWorker.ready;
      }).then(() => {
        swReady = true;
        syncOnlineStatus();
      }).catch(() => {});
    }

    let deferredInstallPrompt = null;
    const installUploadBtn = $('install-app-upload-btn');
    const installFooterBtn = $('install-app-footer-btn');
    const installModal = $('modal-install');
    const installActiveNote = $('install-active-form-note');
    const installNativeWrap = $('install-native-prompt-wrap');
    const triggerNativeInstallBtn = $('trigger-native-install-btn');

    let installReturnFocusEl = null;
    const openInstallModal = () => {
      if (!installModal) return;
      installReturnFocusEl = document.activeElement;
      const hasActiveAnswers = Boolean(state.docModel && (state.docModel.fields || []).some(isFieldFilled));
      if (installActiveNote) installActiveNote.classList.toggle('hidden', !hasActiveAnswers);
      if (installNativeWrap) installNativeWrap.classList.toggle('hidden', !deferredInstallPrompt);
      if (typeof installModal.showModal === 'function') installModal.showModal();
      else installModal.setAttribute('open', 'open');
      const heading = installModal.querySelector('h2[tabindex="-1"]');
      if (heading) heading.focus();
    };

    if (installModal) {
      installModal.addEventListener('close', () => {
        if (installReturnFocusEl && installReturnFocusEl.isConnected && installReturnFocusEl.offsetParent !== null) {
          try { installReturnFocusEl.focus({ preventScroll: true }); } catch (_) {}
        }
        installReturnFocusEl = null;
      });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installUploadBtn) installUploadBtn.classList.remove('hidden');
    });

    [installUploadBtn, installFooterBtn].filter(Boolean).forEach(btn => {
      btn.addEventListener('click', openInstallModal);
    });

    if (triggerNativeInstallBtn) {
      triggerNativeInstallBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) {
          if (installNativeWrap) installNativeWrap.classList.add('hidden');
          return;
        }
        const promptEvt = deferredInstallPrompt;
        deferredInstallPrompt = null;
        if (installNativeWrap) installNativeWrap.classList.add('hidden');
        try {
          if (installModal && typeof installModal.close === 'function' && installModal.open) {
            installModal.close();
          }
          await promptEvt.prompt();
          await promptEvt.userChoice;
        } catch (_) {}
      });
    }

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installUploadBtn) installUploadBtn.classList.add('hidden');
      if (installNativeWrap) installNativeWrap.classList.add('hidden');
      announce('Read and Fill installed as an offline app on your device.');
    });

    // Warn before leaving or reloading if the user has entered unsaved form answers (prevents accidental F5/close loss)
    window.addEventListener('beforeunload', (e) => {
      if (state.docModel && !state.hasDownloadedLatest && (state.docModel.fields || []).some(isFieldFilled)) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    });

    // Clear sensitive document state if user leaves page or returns via browser back/forward cache (shared-PC safety)
    window.addEventListener('pagehide', () => {
      if (state.docModel) clearAndReset();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && state.docModel) clearAndReset();
    });

    // OS "Open with -> Read & Fill" support when installed as an offline PWA (Windows/Mac/ChromeOS)
    if ('launchQueue' in window && typeof window.launchQueue.setConsumer === 'function') {
      window.launchQueue.setConsumer(async (launchParams) => {
        if (!launchParams || !launchParams.files || !launchParams.files.length) return;
        try {
          const handle = launchParams.files[0];
          const file = await handle.getFile();
          if (!file) return;
          if (state.docModel) {
            const filledCount = getVisibleFields().filter(isFieldFilled).length;
            if (filledCount > 0) {
              const ok = window.confirm(`Open "${file.name}" and replace your current form (${filledCount} entered ${filledCount === 1 ? 'answer' : 'answers'})?`);
              if (!ok) return;
            }
          }
          loadUploadedFile(file);
        } catch (_) {}
      });
    }
  }

  function truncate(str, max) {
    if (!str) return '';
    return str.length > max ? str.slice(0, max - 1) + '…' : str;
  }

  document.addEventListener('DOMContentLoaded', init);
})();
