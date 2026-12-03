/* Read & Fill — Lightweight saved display preference sync for guide pages */
(function () {
  'use strict';
  var VALID_THEMES = { 'theme-yellow-black': 1, 'theme-white-black': 1, 'theme-black-white': 1, 'theme-cream': 1 };
  var VALID_SIZES = { 'size-standard': 1, 'size-large': 1, 'size-xlarge': 1, 'size-huge': 1, 'size-massive': 1 };
  try {
    var html = document.documentElement;
    var theme = localStorage.getItem('readandfill_theme');
    var size = localStorage.getItem('readandfill_size');
    var dys = localStorage.getItem('readandfill_dyslexia');
    if (theme && VALID_THEMES[theme]) {
      Object.keys(VALID_THEMES).forEach(function (c) { html.classList.remove(c); });
      html.classList.add(theme);
    }
    if (size && VALID_SIZES[size]) {
      Object.keys(VALID_SIZES).forEach(function (c) { html.classList.remove(c); });
      html.classList.add(size);
    }
    if (dys === 'true') html.classList.add('dyslexia-friendly');
  } catch (_) {}
})();
