// Minimaler, sicherer Markdown-Renderer für das Benutzerhandbuch (app/benutzerhandbuch.md).
// Unterstützt Überschriften, Absätze, Listen (auch verschachtelt), Tabellen, Zitate, Codeblöcke,
// Trennlinien sowie **fett**, *kursiv*, `code` und [Links]. Alles wird zuerst escaped; Roh-HTML
// aus der Quelle erscheint als Text. Links sind nur relativ (/…, #…) oder https:// erlaubt.
const escapeHtml = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export const slug = (s) =>
  String(s)
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const safeUrl = (u) => /^(\/(?!\/)|#|https:\/\/)/.test(u);

function inline(raw) {
  const codes = [];
  // Code zuerst herauslösen, damit darin nichts ersetzt wird
  let s = String(raw).replace(/`([^`]+)`/g, (_, c) => {
    codes.push(`<code>${escapeHtml(c)}</code>`);
    return `\uE000${codes.length - 1}\uE001`;
  });
  s = escapeHtml(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text, url) => {
    const u = url.replace(/&amp;/g, '&');
    if (!safeUrl(u)) return text;
    // Seiten der App liegen im Hash-Router; externe Links in neuem Tab
    if (u.startsWith('/')) return `<a href="#${escapeHtml(u)}">${text}</a>`;
    if (u.startsWith('https://'))
      return `<a href="${escapeHtml(u)}" target="_blank" rel="noopener">${text}</a>`;
    return `<a href="${escapeHtml(u)}" data-anchor>${text}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*(?!\*)/g, '$1<em>$2</em>');
  return s.replace(/\uE000(\d+)\uE001/g, (_, i) => codes[Number(i)]);
}

const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l) =>
  l
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
const listMatch = (l) => /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(l);

function renderList(lines, start) {
  const first = listMatch(lines[start]);
  const base = first[1].length;
  const ordered = /\d/.test(first[2]);
  const tag = ordered ? 'ol' : 'ul';
  let html = `<${tag}>`;
  let i = start;
  while (i < lines.length) {
    const m = listMatch(lines[i]);
    if (!m || m[1].length < base) break;
    if (m[1].length > base) {
      // Unterliste gehört zum vorherigen Eintrag
      const sub = renderList(lines, i);
      html = html.replace(/<\/li>$/, `${sub.html}</li>`);
      i = sub.next;
      continue;
    }
    let text = m[3];
    i++;
    // Fortsetzungszeilen (eingerückt, keine neue Liste)
    while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !listMatch(lines[i])) {
      text += ` ${lines[i].trim()}`;
      i++;
    }
    html += `<li>${inline(text)}</li>`;
  }
  return { html: `${html}</${tag}>`, next: i };
}

/** Rendert Markdown → { html, toc: [{level, id, text}] } */
export function renderMarkdown(source) {
  const lines = String(source).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const toc = [];
  const used = new Map();
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = /^```(.*)$/.exec(line);
    if (fence) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,4})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      const level = h[1].length;
      const text = h[2].replace(/`/g, '');
      let id = slug(text) || 'abschnitt';
      const n = used.get(id) || 0;
      used.set(id, n + 1);
      if (n) id = `${id}-${n + 1}`;
      if (level >= 2 && level <= 3) toc.push({ level, id, text });
      out.push(`<h${level} id="${id}">${inline(h[2])}</h${level}>`);
      i++;
      continue;
    }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${renderMarkdown(buf.join('\n')).html}</blockquote>`);
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim())
        rows.push(cells(lines[i++]));
      out.push(
        `<div class="table-wrap"><table class="table"><thead><tr>${head
          .map((c) => `<th>${inline(c)}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`,
      );
      continue;
    }
    if (listMatch(line)) {
      const r = renderList(lines, i);
      out.push(r.html);
      i = r.next;
      continue;
    }
    const buf = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s|```|>\s?|\s*(---+|\*\*\*+)\s*$)/.test(lines[i]) &&
      !listMatch(lines[i])
    ) {
      buf.push(lines[i++].trim());
    }
    out.push(`<p>${inline(buf.join(' '))}</p>`);
  }
  return { html: out.join('\n'), toc };
}
