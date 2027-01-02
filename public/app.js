// Small helpers shared by the pages.
export const $ = (sel, el = document) => el.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clock = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Just enough Markdown for the materials: paragraphs, line breaks, bold, and tables.
export function md(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const blocks = String(text ?? '').replace(/\r/g, '').split(/\n{2,}/);
  return blocks.map((block) => {
    const lines = block.split('\n');
    const start = lines.findIndex((l, i) => /^\s*\|/.test(l) && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1] || ''));
    if (start < 0) return `<p>${lines.map(inline).join('<br>')}</p>`;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const rows = lines.slice(start).filter((l) => /^\s*\|/.test(l));
    const after = lines.slice(start + rows.length);
    const head = cells(rows[0]), body = rows.slice(2).map(cells);
    return `${start ? `<p>${lines.slice(0, start).map(inline).join('<br>')}</p>` : ''}<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>${after.length ? `<p>${after.map(inline).join('<br>')}</p>` : ''}`;
  }).join('');
}

export const tone = (n) => (n == null ? '' : n >= 60 ? '' : n >= 40 ? 'mid' : 'lo');

// Pages can be shown inside the desk's panel (?embed=1). Then they drop their own navigation and ask
// the desk to open things, instead of leaving the panel.
export const embedded = new URLSearchParams(location.search).has('embed') && window.parent !== window;
if (embedded) document.documentElement.classList.add('embed');
export function open(kind, id, label, url) {
  if (embedded) window.parent.postMessage({ open: { kind, id, label } }, location.origin);
  else location.href = url;
}

// Language: every page that loads app.js follows the switch.
import { translate, lang, setLang } from '/i18n.js';
export { lang, setLang };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', translate); else translate();
// Pages on their own get a small switch in the corner; inside the desk, the desk has it.
if (!embedded && !document.querySelector('[data-own-lang]')) {
  const b = document.createElement('button');
  b.textContent = lang() === 'zh' ? 'English' : '中文'; b.className = 'sm'; b.setAttribute('data-keep', '');
  // bottom left: the top right corner belongs to each page's own buttons (it used to sit on top of "Hand in")
  b.style.cssText = 'position:fixed;bottom:12px;left:14px;z-index:30;background:rgba(255,253,248,.92)';
  b.onclick = () => setLang(lang() === 'zh' ? 'en' : 'zh');
  addEventListener('DOMContentLoaded', () => document.body.appendChild(b));
  if (document.readyState !== 'loading') document.body.appendChild(b);
}
