// Wird synchron im <head> geladen, damit kein Aufblitzen beim Theme-Wechsel entsteht.
(function () {
  try {
    var t = localStorage.getItem('theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch {
    /* localStorage nicht verfügbar: Systemvorgabe gilt */
  }
})();
