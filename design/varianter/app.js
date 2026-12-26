/* Page: menu, search, dark/light, favourites and «Kopier valgene». No modules, works from file://. */
(function () {
  const AREAS = [
    ['workout', 'Aktiv økt'], ['tabs', 'Hjem, Trening, Profil'], ['routines', 'Rutiner'], ['exercises', 'Øvelser'],
    ['history', 'Fullføre og historikk'], ['stats', 'Statistikk, kalender, vekt'], ['settings', 'Innstillinger og import'],
    ['social', 'Venner'], ['auth', 'Innlogging'], ['shared', 'Felles deler'],
  ];
  const $ = (s) => document.querySelector(s);
  const load = () => { try { return JSON.parse(localStorage.getItem('sf-fav') || '{}'); } catch (e) { return {}; } };
  const store = (f) => { try { localStorage.setItem('sf-fav', JSON.stringify(f)); } catch (e) { /* private mode */ } };
  let favs = load();
  let theme = 'dark';
  try { theme = localStorage.getItem('sf-theme') || 'dark'; } catch (e) { /* ignore */ }
  let query = '';

  const phone = (html, cls = '') => `<div class="phone ${cls}">${html}</div>`;
  SF.phone = phone;
  const safe = (fn, id) => { try { return fn(); } catch (e) { console.error(id, e); return `<div class="p16 dg">Feil i ${id}: ${e.message}</div>`; } };
  SF.cell = ({ id, label, name, inner, cls, note, rec, why, view, glass }) =>
    `<div class="cell"><div class="cellhead"><b>${label}</b><span class="f14">${name || ''}</span>${rec ? '<span class="tag rec">Anbefalt</span>' : ''}${glass ? '<span class="tag gl">Liquid Glass</span>' : ''}${view ? `<button class="fav ${favs[view] === id ? 'on' : ''}" data-view="${view}" data-id="${id}">${favs[view] === id ? 'Valgt' : 'Velg'}</button>` : ''}</div>${phone(inner, cls)}<div class="note"><code>${id}</code>${note ? ' · ' + note : ''}</div>${why ? `<div class="note why">Anbefalt fordi: ${why}</div>` : ''}</div>`;

  function viewPage(v) {
    const cells = [SF.cell({ id: v.id + '-na', label: 'Nå', name: 'slik det er i dag', inner: safe(v.now, v.id), note: '', view: v.id })];
    v.variants.forEach((x, i) => {
      const id = `${v.id}-V${i + 1}`;
      cells.push(SF.cell({ id, label: 'V' + (i + 1), name: x.name, inner: safe(x.html, id), cls: x.glass || '', note: x.note, rec: v.rec === i + 1, why: v.rec === i + 1 ? v.why : '', view: v.id, glass: !!x.glass }));
    });
    return `<h2>${v.title}</h2><div class="src">${v.source}${v.info ? ' · ' + v.info : ''} · bla sidelengs →</div><div class="strip">${cells.join('')}</div>`;
  }
  function choicesText() {
    const order = ['stil', ...SF.views.map((v) => v.id)];
    const lines = order.filter((k) => favs[k]).map((k) => favs[k]);
    return lines.length ? 'Mine valg i StormFit:\n' + lines.join('\n') : 'Ingen valg ennå.';
  }
  function favPage() {
    return `<h2>Mine valg</h2><div class="src">Trykk «Velg» på en variant. Valgene lagres i denne nettleseren.</div>
    <textarea id="copybox" readonly>${choicesText()}</textarea><div class="tools" style="margin-top:8px"><button data-act="copy">Kopier valgene</button><button data-act="rec">Velg alle anbefalte som mangler</button><button data-act="clear">Tøm valgene</button></div>`;
  }
  function menu() {
    const q = query.toLowerCase();
    const route = location.hash.slice(1) || 'stil';
    let html = `<a href="#stil" class="${route === 'stil' ? 'on' : ''}"><span>Stilpakker K1–K5</span><i>${favs.stil ? 'valgt' : ''}</i></a><a href="#valg" class="${route === 'valg' ? 'on' : ''}"><span>Mine valg</span><i>${Object.keys(favs).length || ''}</i></a>`;
    for (const [key, label] of AREAS) {
      const list = SF.views.filter((v) => v.area === key && (!q || (v.title + ' ' + v.id + ' ' + v.source + ' ' + label).toLowerCase().includes(q)));
      if (list.length) html += `<h3>${label}</h3>` + list.map((v) => `<a href="#${v.id}" class="${route === v.id ? 'on' : ''}"><span>${v.title}</span><i>${favs[v.id] ? 'valgt' : ''}</i></a>`).join('');
    }
    $('#menu').innerHTML = html;
  }
  function render(keep) {
    document.documentElement.className = theme;
    const route = location.hash.slice(1) || 'stil';
    const main = $('#main');
    const x = keep ? [...main.querySelectorAll('.strip')].map((s) => s.scrollLeft) : [];
    const y = window.scrollY;
    const v = SF.views.find((view) => view.id === route);
    main.innerHTML = route === 'valg' ? favPage() : v ? viewPage(v) : SF.kitPage ? SF.kitPage() : '<h2>Stilpakker mangler</h2>';
    // Glass is only visible when something scrolls under it.
    main.querySelectorAll('.phone.glass .body').forEach((b) => { b.scrollTop = 34; });
    main.querySelectorAll('.strip').forEach((s, i) => { s.scrollLeft = x[i] || 0; });
    window.scrollTo(0, keep ? y : 0);
    menu();
  }
  function copy() {
    const box = $('#copybox');
    const done = () => { $('[data-act="copy"]').textContent = 'Kopiert'; };
    const fallback = () => { box.select(); document.execCommand('copy'); done(); };
    if (navigator.clipboard) navigator.clipboard.writeText(box.value).then(done, fallback); else fallback();
  }
  document.addEventListener('click', (e) => {
    const fav = e.target.closest('.fav');
    if (fav) {
      const { view, id } = fav.dataset;
      if (favs[view] === id) delete favs[view]; else favs[view] = id;
      store(favs); render(true); return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'theme') { theme = theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('sf-theme', theme); } catch (err) { /* ignore */ } render(true); }
    if (act.dataset.act === 'copy') copy();
    if (act.dataset.act === 'clear') { favs = {}; store(favs); render(true); }
    if (act.dataset.act === 'rec') {
      if (!favs.stil) favs.stil = 'stil-K1';
      SF.views.forEach((v) => { if (!favs[v.id]) favs[v.id] = `${v.id}-V${v.rec}`; });
      store(favs); render(true);
    }
  });
  window.addEventListener('hashchange', () => render(false));
  $('#q').addEventListener('input', (e) => { query = e.target.value; menu(); });
  render(false);
})();
