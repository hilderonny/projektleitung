// Kleine Helfer ohne Inline-Skripte (CSP). htmx wird separat geladen.
(function () {
  'use strict';

  // CSRF-Token an alle htmx-Anfragen hängen
  var meta = document.querySelector('meta[name="csrf-token"]');
  document.addEventListener('htmx:configRequest', function (e) {
    if (meta) e.detail.headers['X-CSRF-Token'] = meta.content;
  });

  // Fehlerantworten (4xx/5xx) mit Meldungsfragment trotzdem anzeigen (Ziel #htmx-error)
  document.addEventListener('htmx:beforeSwap', function (e) {
    var xhr = e.detail.xhr;
    if (xhr && xhr.status >= 400 && xhr.getResponseHeader('HX-Retarget')) {
      e.detail.shouldSwap = true;
      e.detail.isError = false;
    }
  });

  // Theme-Umschalter: hell -> dunkel -> System
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') || 'system';
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-action]');
    if (!t) return;
    var action = t.getAttribute('data-action');
    if (action === 'toggle-theme') {
      var next = { system: 'dark', dark: 'light', light: 'system' }[currentTheme()];
      try {
        if (next === 'system') localStorage.removeItem('theme');
        else localStorage.setItem('theme', next);
      } catch {
        /* ignorieren */
      }
      if (next === 'system') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', next);
      var label = document.querySelector('[data-theme-label]');
      if (label) label.textContent = { system: 'System', dark: 'Dunkel', light: 'Hell' }[next];
    }
    if (action === 'confirm-open') {
      var dlg = document.getElementById(t.getAttribute('data-target'));
      if (dlg && dlg.showModal) {
        dlg.querySelector('form').setAttribute('action', t.getAttribute('data-url'));
        dlg.querySelector('[data-confirm-text]').textContent = t.getAttribute('data-text') || '';
        dlg.showModal();
      }
    }
    if (action === 'add-row') {
      // Zeile aus <template> in die Tabelle kopieren (Protokoll übernehmen)
      var tpl = document.getElementById(t.getAttribute('data-template'));
      var body = document.getElementById(t.getAttribute('data-target'));
      if (tpl && body) {
        body.appendChild(tpl.content.cloneNode(true));
        var field = body.querySelector('tr:last-child input, tr:last-child select');
        if (field) field.focus();
      }
    }
    if (action === 'print') {
      // Desktop-Anwendung: eigene Druckvorschau (desktop/preload.js), sonst Druckdialog des Browsers
      if (window.plDesktop) window.plDesktop.print();
      else window.print();
    }
    if (action === 'dialog-open') {
      var od = document.getElementById(t.getAttribute('data-target'));
      if (od && od.showModal) od.showModal();
    }
    if (action === 'dialog-close') {
      var d = t.closest('dialog');
      if (d) d.close();
    }
  });

  // Filterformulare: bei Änderung eines Feldes sofort absenden (Filter stehen danach in der URL)
  document.addEventListener('change', function (e) {
    var f = e.target.closest('form[data-autosubmit]');
    if (f && e.target.tagName.toLowerCase() === 'select') f.requestSubmit();
  });

  // Datei-Upload (Projektimport): Datei roh senden, die Antwort nennt die Prüfseite oder den Fehler
  document.addEventListener('submit', function (e) {
    var f = e.target.closest('form[data-upload]');
    if (!f) return;
    e.preventDefault();
    var input = f.querySelector('input[type="file"]');
    var out = f.querySelector('[data-upload-error]');
    var button = f.querySelector('button[type="submit"]');
    function fail(text) {
      if (button) button.disabled = false;
      if (out) {
        out.textContent = text;
        out.hidden = false;
      }
    }
    if (!input || !input.files.length) return fail('Bitte wählen Sie eine Datei aus.');
    if (out) out.hidden = true;
    if (button) button.disabled = true;
    fetch(f.getAttribute('action'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-CSRF-Token': meta ? meta.content : '',
      },
      body: input.files[0],
    })
      .then(function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            if (res.ok && data.location) {
              window.location.href = data.location;
              return;
            }
            fail(
              data.error ||
                (res.status === 413
                  ? 'Die Datei ist zu groß.'
                  : 'Die Datei konnte nicht geprüft werden. Bitte laden Sie die Seite neu und versuchen Sie es erneut.'),
            );
          });
      })
      .catch(function () {
        fail('Die Verbindung zur Anwendung ist fehlgeschlagen.');
      });
  });

  // Abschnitte abhängig von einem Formularfeld ein-/ausblenden:
  // <div data-show-if-field="kind" data-show-if-value="woche"> ist nur sichtbar, solange das Feld
  // name="kind" im selben Formular den Wert "woche" hat. Ohne JavaScript bleibt alles sichtbar.
  function applyShowIf(root) {
    root.querySelectorAll('[data-show-if-field]').forEach(function (el) {
      var form = el.closest('form');
      var input = form && form.elements.namedItem(el.getAttribute('data-show-if-field'));
      if (!input) return;
      el.hidden = input.value !== el.getAttribute('data-show-if-value');
    });
  }
  applyShowIf(document);
  document.addEventListener('change', function (e) {
    var form = e.target.closest('form');
    if (form && e.target.name) applyShowIf(form);
  });

  // Menüs (details) beim Klick außerhalb schließen
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.menu[open]').forEach(function (m) {
      if (!m.contains(e.target)) m.removeAttribute('open');
    });
  });

  // Toasts automatisch ausblenden
  document.querySelectorAll('.toast').forEach(function (el) {
    setTimeout(function () {
      el.remove();
    }, 6000);
  });

  // Tastenkürzel: "/" Suche, "n" Neu-Menü (nicht in Eingabefeldern)
  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].indexOf(tag) >= 0 || e.target.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') {
      var s = document.getElementById('global-search');
      if (s) {
        e.preventDefault();
        s.focus();
      }
    }
    if (e.key === 'n') {
      var m = document.getElementById('quick-create');
      if (m) {
        e.preventDefault();
        m.setAttribute('open', '');
        var first = m.querySelector('a');
        if (first) first.focus();
      }
    }
    if (e.key === 'Escape') {
      document.querySelectorAll('details.menu[open]').forEach(function (m) {
        m.removeAttribute('open');
      });
    }
  });
})();
