/* Shared markup helpers. Every function returns an HTML string. All sample data is invented. */
(function () {
  const SF = (window.SF = { views: [], areas: [] });
  const P = {
    back: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', up: 'M5 15l7-7 7 7',
    plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12M18 6L6 18', check: 'M5 13l4 4L19 7',
    more: 'M5 12h.01M12 12h.01M19 12h.01', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
    home: 'M4 11l8-7 8 7M6 10v10h12V10', dumbbell: 'M3 12h18M6 8v8M9 6v12M15 6v12M18 8v8',
    person: 'M12 4a4 4 0 100 8 4 4 0 000-8zM5 20c1-4 4-6 7-6s6 2 7 6',
    gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
    pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', timer: 'M12 7a7 7 0 100 14 7 7 0 000-14zM12 11v3l2 2M9 3h6',
    play: 'M7 5l12 7-12 7z', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', swap: 'M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7',
    drag: 'M5 8h14M5 12h14M5 16h14', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', chart: 'M4 20V4M4 20h16M7 15l4-4 3 3 5-7',
    bars: 'M5 20V10M12 20V4M19 20v-7', scale: 'M4 4h16v16H4zM8 9a5 5 0 018 0M12 8v3', info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7h.01',
    help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 114 2c-1 .7-1.5 1-1.5 2.5M12 17h.01',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1', share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', download: 'M12 4v11M8 11l4 4 4-4M5 20h14',
    upload: 'M12 20V9M8 13l4-4 4 4M5 4h14', filter: 'M4 6h16M7 12h10M10 18h4', sort: 'M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4',
    userplus: 'M10 4a4 4 0 100 8 4 4 0 000-8zM3 20c1-4 4-6 7-6s6 2 7 6M19 7v6M16 10h6', bell: 'M6 17v-6a6 6 0 0112 0v6l2 2H4zM10 22h4',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
    eyeoff: 'M4 4l16 16M9 6c1-.6 2-1 3-1 6 0 10 7 10 7a17 17 0 01-3 4M6 8c-2.5 2-4 4-4 4s4 7 10 7c1.5 0 3-.4 4-1',
    google: 'M20 12h-8M20 12a8 8 0 11-2.5-5.8', mail: 'M3 6h18v12H3zM3 7l9 7 9-7', camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z',
    key: 'M8 14a5 5 0 115-5 5 5 0 01-5 5zM12 12l8 8M17 17l2-2', undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 016 6',
    trophy: 'M8 4h8v6a4 4 0 01-8 0zM8 6H4c0 3 1.5 4 4 4M16 6h4c0 3-1.5 4-4 4M12 14v4M8 20h8',
    kbd: 'M3 5h18v10H3zM7 9h.01M11 9h.01M15 9h.01M8 12h8M9 18l3 3 3-3', bksp: 'M9 5h12v14H9l-6-7zM12 9l6 6M18 9l-6 6',
    globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18-3-3-3-15 0-18', note: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
    fire: 'M12 3c1 4 6 6 6 11a6 6 0 01-12 0c0-3 2-4 2-6 2 1 3 2 3 4 1-2 2-5 1-9z', history: 'M4 12a8 8 0 108-8 8 8 0 00-6 3M4 4v4h4M12 8v5l3 2',
    cloud: 'M7 18a4 4 0 010-8 5 5 0 019.6-1.5A4.8 4.8 0 0117 18z', warn: 'M12 4l9 16H3zM12 10v4M12 17h.01', logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  };
  SF.icon = (n, size = 20, cls = '') =>
    `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${n === 'more' ? 3 : 1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || P.info}"/></svg>`;
  const I = SF.icon;
  /* Neutral stick figure with a bar, instead of real exercise pictures. */
  SF.art = (size = 44) =>
    `<span class="art" style="width:${size}px;height:${size}px"><svg width="${size * 0.8}" height="${size * 0.8}" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="20" cy="11" r="3.5"/><path d="M6 17h28M8 13v8M32 13v8M14 17l6 5 6-5M20 22v6M20 28l-6 8M20 28l6 8"/></svg></span>`;
  SF.status = () =>
    `<div class="status"><span>07:42</span><span><svg width="34" height="11" viewBox="0 0 34 11" fill="currentColor"><path d="M0 11h2V8H0zM4 11h2V6H4zM8 11h2V3H8zM12 11h2V0h-2z"/><rect x="19" y="1" width="13" height="9" rx="2"/></svg></span></div>`;

  /* ---- structure ---- */
  // header('Tittel', {left, right, big, plain})  left/right are html strings; left:'back' gives a back button
  SF.header = (title, o = {}) => {
    const left = o.left === 'back' ? SF.ib('back') : o.left || '';
    if (o.big) return `<div class="hdr plain big">${left ? `<div class="side">${left}</div>` : ''}<h4>${title}</h4><div class="side r">${o.right || ''}</div></div>`;
    return `<div class="hdr ${o.plain ? 'plain' : ''}"><div class="side">${left}</div><h4>${title}</h4><div class="side r">${o.right || ''}</div></div>`;
  };
  SF.body = (html, cls = '') => `<div class="body ${cls}">${html}</div>`;
  SF.foot = (html, cls = '') => `<div class="foot ${cls}">${html}</div>`;
  SF.tabbar = (active) =>
    `<div class="tabbar">${[['home', 'Hjem', 'home'], ['workout', 'Trening', 'dumbbell'], ['profile', 'Profil', 'person']]
      .map(([k, l, i]) => `<div class="${k === active ? 'on' : ''}">${I(i, 24)}<span>${l}</span></div>`).join('')}</div>`;
  // screen({header, body, bodyClass, foot, tab, extra})  extra = overlays / floating things
  SF.screen = (o) =>
    SF.status() + (o.header || '') + SF.body(o.body || '', o.bodyClass || '') + (o.foot ? SF.foot(o.foot) : '') + (o.bar || '') + (o.tab ? SF.tabbar(o.tab) : '') + (o.extra || '');

  /* ---- controls ---- */
  // btn('Lagre', {kind:'primary|secondary|neutral|outline|text|danger|dtext', size:'s|l', icon, block, off, down, style})
  SF.btn = (label, o = {}) =>
    `<button class="btn ${o.kind || 'primary'} ${o.size || ''} ${o.block ? 'block' : ''} ${o.off ? 'off' : ''} ${o.down ? 'down' : ''}" style="${o.style || ''}">${o.icon ? I(o.icon, 18) : ''}${label}</button>`;
  // ib('plus', 'fill|pr|prfill|soft|mu|big|down|off')
  SF.ib = (icon, cls = '', size = 22) => `<span class="ib ${cls}">${I(icon, size)}</span>`;
  SF.chip = (label, o = {}) => `<span class="chip ${o.on ? 'on' : ''}">${o.icon ? I(o.icon, 16) : ''}${label}${o.x ? I('x', 16) : ''}${o.down ? I('down', 16) : ''}</span>`;
  SF.seg = (items, on = 0) => `<div class="seg">${items.map((t, i) => `<span class="${i === on ? 'on' : ''}">${t}</span>`).join('')}</div>`;
  SF.tabs = (items, on = 0) => `<div class="tabsline">${items.map((t, i) => `<span class="${i === on ? 'on' : ''}">${t}</span>`).join('')}</div>`;
  // field({label, value, placeholder, icon, suffix, clear, cls, trail})
  SF.field = (o = {}) =>
    `<div>${o.label ? `<div class="lbl">${o.label}</div>` : ''}<div class="fld ${o.cls || ''}">${o.icon ? I(o.icon, 18, 'mu') : ''}<span class="v ${o.value ? '' : 'ph'}">${o.value || o.placeholder || ''}</span>${o.suffix ? `<span class="mu f14">${o.suffix}</span>` : ''}${o.clear ? I('x', 16, 'mu') : ''}${o.trail || ''}</div></div>`;
  SF.search = (placeholder, value) => SF.field({ icon: 'search', placeholder, value, clear: !!value });
  SF.sw = (on) => `<span class="sw ${on ? 'on' : ''}"></span>`;
  SF.tick = (on) => `<span class="tick ${on ? 'on' : ''}"><i>${I('check', 18)}</i></span>`;
  SF.pill = (t, cls = '') => `<span class="pill ${cls}">${t}</span>`;
  SF.av = (letter, size = 44) => `<span class="av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px">${letter}</span>`;

  /* ---- containers ---- */
  SF.card = (html, cls = '', style = '') => `<div class="card ${cls}" style="${style}">${html}</div>`;
  // li({title, sub, lead, val, trail, chev, cls})
  SF.li = (o) =>
    `<div class="li ${o.cls || ''}">${o.lead || ''}<div class="grow"><div class="t">${o.title}</div>${o.sub ? `<div class="s">${o.sub}</div>` : ''}</div>${o.val ? `<span class="val">${o.val}</span>` : ''}${o.trail || ''}${o.chev ? I('right', 18, 'mu') : ''}</div>`;
  SF.list = (items, cls = '') => `<div class="card flushc ${cls}">${items.map(SF.li).join('')}</div>`;
  // metrics([[value,label,accent]])
  SF.metrics = (items) => `<div class="metrics">${items.map(([v, l, a]) => `<div><b class="${a ? 'pr' : ''} num">${v}</b><small>${l}</small></div>`).join('')}</div>`;
  SF.empty = (icon, title, desc, action) =>
    `<div class="card c" style="align-items:center;padding:24px 16px"><span class="av" style="width:48px;height:48px">${I(icon, 24)}</span><b>${title}</b>${desc ? `<p class="mu f14 lh">${desc}</p>` : ''}${action ? SF.btn(action, { size: 's' }) : ''}</div>`;

  /* ---- overlays (append after screen) ---- */
  // sheet(html, {cls:'float|full', title})
  SF.sheet = (html, o = {}) => `<div class="backdrop"><div class="sheet ${o.cls || ''}">${o.title ? `<h5>${o.title}</h5>` : ''}${html}</div></div>`;
  // dialog(title, message, buttons html, {align:'mid|bottom|top'})
  SF.dialog = (title, msg, buttons, o = {}) => `<div class="backdrop mid"><div class="dlg"><h5>${title}</h5>${msg ? `<p>${msg}</p>` : ''}<div class="col" style="margin-top:6px">${buttons}</div></div></div>`;
  SF.menu = (items, style = 'right:16px;top:150px') =>
    `<div class="backdrop clear"></div><div class="pop menu" style="${style}">${items.map((m) => `<div class="li ${m.cls || ''}">${m.icon ? I(m.icon, 20) : ''}<div class="grow ${m.danger ? 'dg' : ''}"><div class="t">${m.title}</div>${m.sub ? `<div class="s">${m.sub}</div>` : ''}</div></div>`).join('')}</div>`;
  SF.toast = (msg, o = {}) => `<div class="toast ${o.low ? 'low' : ''}"><span>${o.icon ? I(o.icon, 18) : ''}${msg}</span></div>`;
  SF.snack = (msg, action = 'Angre') => `<div class="snack"><span>${msg}</span>${SF.btn(action, { kind: 'text', size: 's' })}</div>`;

  /* ---- workout pieces ---- */
  // sets([{n:'1'|'O', prev:'60 × 8', kg:'60', reps:'8', done:true, focus:'kg'|'reps', ph:true, pr:true}], {head:['Sett','Forrige','kg','Reps','']})
  SF.sets = (rows, o = {}) => {
    const h = o.head || ['Sett', 'Forrige', 'kg', 'Reps', I('check', 14)];
    const cell = (v, r, k) => `<span class="fld num ${r.focus === k ? 'focus' : ''}"><span class="${r.ph ? 'mu' : ''}">${v == null ? '' : v}</span></span>`;
    return `<div class="sets"><div class="set head">${h.map((x) => `<span>${x}</span>`).join('')}</div>${rows
      .map((r) => `<div class="set ${r.done ? 'done' : ''}"><span class="b ${/\D/.test(r.n) ? 'wn' : ''}">${r.n}</span><span class="prev">${r.prev || '–'}${r.pr ? ' ' + SF.pill('PR', 'ok') : ''}</span>${cell(r.kg, r, 'kg')}${cell(r.reps, r, 'reps')}${SF.tick(r.done)}</div>`)
      .join('')}</div>`;
  };
  // keypad(activeLabel)
  SF.keypad = () =>
    `<div class="keys">${['1', '2', '3', '−2,5', '4', '5', '6', '+2,5', '7', '8', '9', 'Neste', ',', '0', 'bk', 'Ferdig']
      .map((k) => `<span class="${k === 'Neste' || k === 'Ferdig' ? 'act' : k.length > 1 && k !== 'bk' ? 'fn' : ''}">${k === 'bk' ? I('bksp', 22) : k}</span>`).join('')}</div>`;
  // restbar(time, fraction)
  SF.restbar = (time = '1:24', f = 0.6) =>
    `<div class="restbar">${SF.btn('−15', { kind: 'neutral', size: 's' })}<div class="grow col g4 c"><span class="clock">${time}</span><div class="prog"><i style="width:${f * 100}%"></i></div></div>${SF.btn('+15', { kind: 'neutral', size: 's' })}${SF.btn('Hopp over', { kind: 'text', size: 's' })}</div>`;
  SF.bubble = () => `<div class="bubble">${I('play', 18)}<div class="grow"><div>Fortsett økt</div><div class="f13 num m">24:18</div></div>${SF.ib('trash')}</div>`;

  /* ---- charts ---- */
  SF.spark = (pts, w = 60, h = 24) => {
    const mn = Math.min(...pts), mx = Math.max(...pts);
    const xy = pts.map((v, i) => [2 + (i * (w - 4)) / (pts.length - 1), h - 2 - ((v - mn) / (mx - mn || 1)) * (h - 4)]);
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" stroke="var(--pr)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M${xy.map((p) => p.join(' ')).join('L')}"/></svg>`;
  };
  SF.line = (pts, w = 326, h = 140) => {
    const mn = Math.min(...pts) - 2, mx = Math.max(...pts) + 2;
    const xy = pts.map((v, i) => [30 + (i * (w - 38)) / (pts.length - 1), h - 18 - ((v - mn) / (mx - mn)) * (h - 28)]);
    const grid = [0, 1, 2, 3].map((i) => { const y = 10 + (i * (h - 28)) / 3; return `<path d="M30 ${y}H${w - 4}" stroke="var(--bd)"/><text x="0" y="${y + 4}" font-size="10" fill="var(--mu)">${Math.round(mx - (i * (mx - mn)) / 3)}</text>`; }).join('');
    return `<svg width="100%" viewBox="0 0 ${w} ${h}" fill="none">${grid}<path d="M${xy.map((p) => p.join(' ')).join('L')}" stroke="var(--pr)" stroke-width="2.5" stroke-linejoin="round"/>${xy.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="var(--pr)"/>`).join('')}<text x="30" y="${h - 3}" font-size="10" fill="var(--mu)">okt.</text><text x="${w - 4}" y="${h - 3}" font-size="10" fill="var(--mu)" text-anchor="end">des.</text></svg>`;
  };
  SF.barchart = (pts, labels = [], w = 326, h = 130) => {
    const mx = Math.max(...pts), bw = (w - 8) / pts.length;
    return `<svg width="100%" viewBox="0 0 ${w} ${h}">${pts.map((v, i) => `<rect x="${4 + i * bw + 3}" y="${h - 16 - (v / mx) * (h - 24)}" width="${bw - 6}" height="${(v / mx) * (h - 24)}" rx="4" fill="var(--pr)"/><text x="${4 + i * bw + bw / 2}" y="${h - 3}" font-size="10" fill="var(--mu)" text-anchor="middle">${labels[i] || ''}</text>`).join('')}</svg>`;
  };
  // Simple front and back figure; hot = {chest:5, ...} 1-5
  SF.muscles = (hot = {}, w = 200) => {
    const f = (k) => (hot[k] ? `var(--heat${hot[k]})` : 'var(--map)');
    const fig = (x, back) => `<g transform="translate(${x} 0)"><circle cx="40" cy="14" r="11" fill="var(--map)"/><rect x="22" y="29" width="36" height="20" rx="8" fill="${f(back ? 'back' : 'chest')}"/><rect x="26" y="51" width="28" height="28" rx="6" fill="${f(back ? 'lowback' : 'abs')}"/><circle cx="17" cy="35" r="8" fill="${f('shoulders')}"/><circle cx="63" cy="35" r="8" fill="${f('shoulders')}"/><rect x="8" y="44" width="11" height="28" rx="5" fill="${f(back ? 'triceps' : 'biceps')}"/><rect x="61" y="44" width="11" height="28" rx="5" fill="${f(back ? 'triceps' : 'biceps')}"/><rect x="25" y="82" width="14" height="36" rx="6" fill="${f(back ? 'glutes' : 'quads')}"/><rect x="41" y="82" width="14" height="36" rx="6" fill="${f(back ? 'glutes' : 'quads')}"/><rect x="27" y="121" width="11" height="28" rx="5" fill="${f('calves')}"/><rect x="42" y="121" width="11" height="28" rx="5" fill="${f('calves')}"/></g>`;
    return `<svg width="${w}" viewBox="0 0 180 154" style="align-self:center">${fig(0, false)}${fig(100, true)}</svg>`;
  };
  // Month grid: trained = [days], today
  SF.month = (trained = [2, 4, 7, 9, 11, 14, 16, 18, 21, 23], today = 26, offset = 1, days = 31) =>
    `<div class="cal">${['ma', 'ti', 'on', 'to', 'fr', 'lø', 'sø'].map((d) => `<span class="h">${d}</span>`).join('')}${'<span></span>'.repeat(offset)}${Array.from({ length: days }, (_, i) => `<span class="${trained.includes(i + 1) ? 't' : ''} ${i + 1 === today ? 'today' : ''}">${i + 1}</span>`).join('')}</div>`;

  /* ---- registration ----
     SF.view({id, title, area, source, info?, now: () => html, rec: 1..5, why: '...', variants: [{name, note, html: () => html, glass?: 'glass'|'glass glass-all'}] }) */
  SF.view = (v) => SF.views.push(v);

  /* Ready-made five variants for confirm dialogs, so every dialog is consistent.
     SF.confirmViews({id,title,area,source, base:()=>screenHtml, head, msg, ok, cancel:'Avbryt', danger:true, third}) */
  SF.confirmViews = (d) => {
    const cancel = d.cancel === undefined ? 'Avbryt' : d.cancel;
    const main = d.danger ? 'danger' : 'primary';
    const c = (o) => (cancel ? SF.btn(cancel, o) : '');
    const t = (o) => (d.third ? SF.btn(d.third, o) : '');
    SF.view({
      id: d.id, title: d.title, area: d.area, source: d.source, info: d.info,
      now: () => d.base() + SF.dialog(d.head, d.msg, SF.btn(d.ok, { kind: main, block: true }) + t({ kind: 'secondary', block: true }) + c({ kind: 'neutral', block: true })),
      rec: d.rec || 2,
      why: d.why || 'Ser ut som resten av appen, men med bare én fylt flate, så valget er lett å lese.',
      variants: [
        { name: 'Midt, knapper i rad', note: 'Lav boks med tekstknapper nede til høyre. Ulempe: små mål og lett å bomme med svette fingre.',
          html: () => d.base() + `<div class="backdrop mid"><div class="dlg"><h5>${d.head}</h5><p>${d.msg || ''}</p><div class="row end wrap g4">${c({ kind: 'text', size: 's' })}${t({ kind: 'text', size: 's' })}${SF.btn(d.ok, { kind: d.danger ? 'dtext' : 'text', size: 's' })}</div></div></div>` },
        { name: 'Midt, rolig', note: 'Fylt hovedvalg, resten som tekst under. Ulempe: litt høyere boks.',
          html: () => d.base() + SF.dialog(d.head, d.msg, SF.btn(d.ok, { kind: main, block: true }) + t({ kind: 'text', block: true }) + c({ kind: 'text', block: true })) },
        { name: 'Bunnark', note: 'Spørsmålet kommer nedenfra, nær tommelen. Ulempe: kan forveksles med en vanlig meny.',
          html: () => d.base() + SF.sheet(`<h5>${d.head}</h5>${d.msg ? `<p class="mu f14 lh">${d.msg}</p>` : ''}${SF.btn(d.ok, { kind: main, block: true, size: 'l' })}${t({ kind: 'secondary', block: true })}${c({ kind: 'neutral', block: true })}`) },
        { name: 'Med ikon', note: 'Ikon og midtstilt tekst viser alvoret med en gang. Ulempe: tar mest plass.',
          html: () => d.base() + `<div class="backdrop mid"><div class="dlg c" style="align-items:center"><span class="av" style="width:56px;height:56px;${d.danger ? 'background:var(--dgs);color:var(--dg)' : ''}">${I(d.icon || (d.danger ? 'warn' : 'help'), 28)}</span><h5>${d.head}</h5><p>${d.msg || ''}</p><div class="col" style="align-self:stretch">${SF.btn(d.ok, { kind: main, block: true })}${t({ kind: 'secondary', block: true })}${c({ kind: 'text', block: true })}</div></div></div>` },
        { name: 'Flytende kort nederst', note: 'Kompakt kort med to like brede knapper. Ulempe: lange knappetekster brytes under hverandre.',
          html: () => d.base() + `<div class="backdrop" style="padding:12px"><div class="dlg" style="max-width:none"><h5 class="f16">${d.head}</h5><p>${d.msg || ''}</p><div class="row wrap">${c({ kind: 'neutral', size: 's', style: 'flex:1' })}${t({ kind: 'neutral', size: 's', style: 'flex:1' })}${SF.btn(d.ok, { kind: main, size: 's', style: 'flex:1' })}</div></div></div>` },
      ],
    });
  };
})();
