/* Aktiv økt og alt som hører til. All data er oppdiktet. */
(function () {
  const S = SF, I = SF.icon;
  const css = document.createElement('style');
  css.textContent = `
  .wk-row{display:grid;grid-template-columns:38px 56px 1fr 1fr 36px;gap:5px;align-items:center;padding:4px 2px;border-radius:8px;text-align:center}
  .wk-row .fld{min-height:40px;border-radius:10px;font-size:15px;font-weight:500}
  .wk-row.done{background:var(--oks)}.wk-row.done .fld{background:transparent;font-weight:700}
  .wk-head{font-size:11px;font-weight:700;color:var(--mu);text-transform:uppercase;padding-bottom:0}
  .wk-idx{display:flex;align-items:center;justify-content:center;min-height:30px;border-radius:8px;background:var(--nt);color:var(--ntx);font-weight:700;position:relative}
  .wk-idx.w{background:var(--wns);color:var(--wnt)}
  .wk-idx em{position:absolute;top:-6px;right:-8px;font-style:normal;font-size:9px;font-weight:800;background:var(--pr);color:var(--onpr);border-radius:5px;padding:0 3px}
  .wk-prev{font-size:11px;color:var(--mu);white-space:nowrap}
  .wk-chk{width:36px;height:36px;border-radius:11px;background:var(--nt);color:var(--ntx);display:flex;align-items:center;justify-content:center}
  .wk-chk.on{background:var(--ok);color:var(--tickfg)}
  .wk-note{display:flex;gap:7px;align-items:center;color:var(--mu);font-size:14px;min-height:34px}
  .wk-ic{width:40px;height:44px;display:inline-flex;align-items:center;justify-content:center;color:var(--ntx);flex:none}
  .wk-rest{margin:0 12px 8px;padding:10px;border-radius:14px;background:var(--pr);color:var(--onpr);display:flex;align-items:center;gap:8px;position:relative;overflow:hidden;font-weight:700;flex:none}
  .wk-rest>i{position:absolute;left:0;top:0;bottom:0;background:rgba(255,255,255,.18)}
  .wk-rest>*:not(i){position:relative}
  .wk-rest b{flex:1;text-align:center;font-size:18px}
  .wk-rest span{min-height:44px;min-width:44px;display:flex;align-items:center;justify-content:center;padding:0 10px;border-radius:8px;background:rgba(255,255,255,.18)}
  .wk-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .wk-grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .wk-opt{min-height:48px;border-radius:12px;display:flex;align-items:center;justify-content:center;gap:6px;background:var(--nt);font-weight:600;text-align:center;padding:6px}
  .wk-opt.on{background:var(--prs);color:var(--onprs);box-shadow:inset 0 0 0 1.5px var(--pr)}
  .wk-boxed{border:1px solid var(--bd);background:var(--bg);border-radius:12px;padding:11px 12px}
  .wk-pr{position:absolute;left:20px;right:20px;top:170px;z-index:5;border-radius:20px;background:var(--sf);border:1px solid var(--pr);padding:16px;text-align:center;box-shadow:0 12px 34px rgba(0,0,0,.5);display:flex;flex-direction:column;align-items:center;gap:4px}
  .wk-dot{position:absolute;width:6px;height:10px;border-radius:2px;z-index:5}
  `;
  document.head.appendChild(css);

  /* ---------- pieces ---------- */
  const DATA = [
    { n: '1', idx: 'O', prev: '40 × 10', kg: '40', reps: '10', done: true },
    { n: '2', idx: '1', prev: '60 × 8', kg: '62,5', reps: '8', done: true, pr: true },
    { n: '3', idx: '2', prev: '60 × 8', kg: '62,5', reps: '8', done: false },
    { n: '4', idx: '3', prev: '60 × 7', kg: '60', reps: '7', done: false },
  ];
  const head = () => `<div class="wk-row wk-head"><span>Sett</span><span>Forrige</span><span>kg</span><span>Reps</span><span>✓</span></div>`;
  const row = (r, o = {}) =>
    `<div class="wk-row ${r.done ? 'done' : ''}" style="${o.style || ''}"><span class="wk-idx ${r.idx === 'O' ? 'w' : ''}">${r.idx}${r.pr ? '<em>PR</em>' : ''}</span><span class="wk-prev">${r.prev}</span><span class="fld num ${o.focus === 'kg' ? 'focus' : ''}">${r.kg}</span><span class="fld num ${o.focus === 'reps' ? 'focus' : ''}">${r.reps}</span><span class="wk-chk ${r.done ? 'on' : ''}">${I('check', 18)}</span></div>`;
  const table = (rows = DATA, o = {}) => `<div class="col g2">${head()}${rows.map((r, i) => row(r, o.focusRow === i ? { focus: 'kg' } : {})).join('')}</div>`;
  const note = (t) => `<div class="wk-note">${I('pencil', 14)}<span class="ell">${t || 'Legg til notat for øvelsen…'}</span></div>`;
  const bottomRow = (rest = '2:00') => `<div class="row between">${S.btn('+ Legg til sett', { kind: 'text', size: 's' })}<span class="row g6 mu f14 b" style="min-height:44px;padding:0 6px">${I('timer', 16)}${rest}</span></div>`;
  const cardTop = (name, o = {}) => `<div class="row g12">${o.noArt ? '' : S.art(o.art || 44)}<b class="grow">${name}</b><span class="wk-ic">${I(o.closed ? 'down' : 'up', 20)}</span><span class="wk-ic" style="margin-left:-10px">${I('more', 22)}</span></div>`;
  const exCard = (o = {}) => S.card(cardTop('Benkpress (stang)') + note(o.note) + table(o.rows || DATA, o) + bottomRow(), '', 'gap:4px');
  const card2 = () => S.card(cardTop('Skråbenk med manualer') + note() + table([{ idx: '1', prev: '22 × 10', kg: '22', reps: '10' }, { idx: '2', prev: '22 × 9', kg: '22', reps: '9' }]) + bottomRow('1:30'), '', 'gap:4px');
  const header = (o = {}) => `<div class="hdr"><div class="side">${S.btn('Lukk', { kind: 'text', size: 's' })}</div><div class="c"><h4 class="num">24:18</h4><div class="f12 mu num">${o.stats || '1 240 kg · 3 sett'}</div></div><div class="side r">${S.btn('Fullfør', { size: 's', style: 'min-height:38px' })}</div></div>`;
  const footer = () => `${S.btn('+ Legg til øvelser', { kind: 'secondary', block: true, size: 's' })}<div class="c">${S.btn('Forkast økt', { kind: 'dtext', size: 's' })}</div>`;
  const nowRest = () => `<div class="wk-rest"><i style="width:62%"></i><span>−15</span><b class="num">Hvile 1:24</b><span>+15</span><span>Hopp over</span></div>`;
  const nowScreen = (o = {}) => S.screen({ header: header(), body: exCard(o) + card2() + footer(), bar: o.bar || '' });
  const base = () => nowScreen();

  /* ---------- aktiv økt ---------- */
  const v1 = () => S.screen({
    header: `<div class="hdr"><div class="side">${S.ib('down')}</div><div class="c"><h4 class="num f20">24:18</h4><div class="f12 mu num">1 240 kg · 3 sett</div></div><div class="side r">${S.btn('Fullfør', { size: 's' })}</div></div>`,
    body: S.card(`<div class="row g12">${S.art()}<b class="grow">Benkpress (stang)</b><span class="wk-ic">${I('up', 20)}</span><span class="wk-ic" style="margin-left:-10px">${I('more', 22)}</span></div>${note('Smalt grep i dag')}${table()}${bottomRow()}`, '', 'gap:4px') + card2() + footer(),
    bar: `<div style="background:var(--sf);border-top:1px solid var(--bd)"><div class="prog" style="border-radius:0;height:3px"><i style="width:62%"></i></div><div class="row px16 py8">${S.btn('−15', { kind: 'neutral', size: 's' })}<div class="grow c"><div class="f12 mu">Hvile</div><b class="num f24">1:24</b></div>${S.btn('+15', { kind: 'neutral', size: 's' })}${S.btn('Hopp over', { kind: 'text', size: 's' })}</div></div>`,
  });
  const v2 = () => {
    const line = (r) => `<div class="row" style="min-height:48px;border-radius:10px;padding:0 4px;${r.done ? 'background:var(--oks)' : ''}"><span class="b mu" style="width:26px">${r.idx}</span><span class="grow mu f14">${r.prev}${r.pr ? ' · <b class="pr">PR</b>' : ''}</span><b class="num f20" style="width:64px;text-align:right">${r.kg}</b><span class="mu">×</span><b class="num f20" style="width:30px">${r.reps}</b>${S.tick(r.done)}</div>`;
    const ex = (name, rows, n, rest) => `<div class="col g4"><div class="row"><b class="grow f18">${name}</b><span class="wk-ic">${I('up', 20)}</span><span class="wk-ic">${I('more', 22)}</span></div>${note(n)}${rows.map(line).join('')}<div class="row between">${S.btn('+ Sett', { kind: 'text', size: 's' })}<span class="row g6 mu f14" style="min-height:44px">${I('timer', 16)}${rest}</span></div></div>`;
    return S.screen({
      header: `<div class="hdr plain"><div class="side">${S.ib('down')}</div><div class="c"><h4 class="num">24:18</h4><div class="f12 mu num">1 240 kg · 3 sett</div></div><div class="side r">${S.btn('Fullfør', { kind: 'text', size: 's', style: 'font-weight:700' })}</div></div>`,
      body: ex('Benkpress (stang)', DATA, 'Smalt grep i dag', '2:00') + '<div class="hr"></div>' + ex('Skråbenk med manualer', [{ idx: '1', prev: '22 × 10', kg: '22', reps: '10' }, { idx: '2', prev: '22 × 9', kg: '22', reps: '9' }], '', '1:30') + `<div class="row between">${S.btn('+ Legg til øvelser', { kind: 'text', size: 's' })}${S.btn('Forkast økt', { kind: 'dtext', size: 's' })}</div>`,
      bar: `<div class="row px16" style="border-top:1px solid var(--bd);min-height:60px"><b class="num f24 grow">1:24 <span class="f13 mu m">hvile</span></b>${S.btn('−15', { kind: 'text', size: 's' })}${S.btn('+15', { kind: 'text', size: 's' })}${S.btn('Hopp over', { kind: 'text', size: 's' })}</div>`,
    });
  };
  const v3 = () => {
    const done = (r) => `<div class="row" style="min-height:48px;background:var(--oks);border-radius:12px;padding:0 6px 0 12px"><span class="b" style="width:30px">${r.idx}</span><span class="mu f13 grow">forrige ${r.prev}</span><b class="num f18">${r.kg} × ${r.reps}</b>${S.tick(true)}</div>`;
    return S.screen({
      header: `<div class="hdr"><div class="side">${S.ib('down', 'big')}</div><div class="c"><h4 class="num f24">24:18</h4><div class="f12 mu num">1 240 kg · 3 sett</div></div><div class="side r">${S.btn('Fullfør', {})}</div></div>`,
      body: `<div class="row g12" style="margin-top:8px">${S.art(52)}<b class="grow f20">Benkpress (stang)</b>${S.ib('up', 'fill')}${S.ib('more', 'fill')}</div>${note('Smalt grep i dag')}${done(DATA[0])}${done(DATA[1])}
        ${S.card(`<div class="row between"><b class="f18">Sett 2</b><span class="chip">Forrige 60 × 8</span></div><div class="row g12"><div class="grow c"><div class="lbl">kg</div><div class="fld num big" style="min-height:64px;font-size:30px">62,5</div></div><div class="grow c"><div class="lbl">Reps</div><div class="fld num big" style="min-height:64px;font-size:30px">8</div></div></div>${S.btn(I('check', 22) + ' Sett ferdig', { block: true, size: 'l' })}`, 'sel')}
        <div class="row" style="min-height:48px;padding:0 6px 0 12px"><span class="b" style="width:30px">3</span><span class="mu f13 grow">forrige 60 × 7</span><b class="num f18">60 × 7</b>${S.tick(false)}</div>
        <div class="row">${S.btn('+ Legg til sett', { kind: 'neutral', style: 'flex:1' })}${S.btn('2:00', { kind: 'neutral', icon: 'timer' })}</div>
        ${S.list([{ title: 'Skråbenk med manualer', sub: '0 av 2 sett', lead: S.art(), chev: true }])}${footer()}`,
      bar: `<div class="wk-rest" style="min-height:76px"><i style="width:62%"></i><span style="min-height:56px;min-width:56px">−15</span><b class="num" style="font-size:30px">1:24</b><span style="min-height:56px;min-width:56px">+15</span><span style="min-height:56px">Hopp over</span></div>`,
    });
  };
  const v4 = () => {
    const crow = (r) => `<div class="wk-row ${r.done ? 'done' : ''}" style="padding:0 2px;min-height:44px"><span class="wk-idx ${r.idx === 'O' ? 'w' : ''}">${r.idx}${r.pr ? '<em>PR</em>' : ''}</span><span class="wk-prev">${r.prev}</span><span class="fld num" style="min-height:36px">${r.kg}</span><span class="fld num" style="min-height:36px">${r.reps}</span><span class="wk-chk ${r.done ? 'on' : ''}">${I('check', 18)}</span></div>`;
    const ex = (name, rows, o = {}) => S.card(`<div class="row">${S.art(32)}<b class="grow f15 ell">${name}</b><span class="row g4 mu f13">${I('timer', 14)}${o.rest || '2:00'}</span><span class="wk-ic">${I(o.closed ? 'down' : 'up', 18)}</span><span class="wk-ic" style="margin-left:-10px">${I('more', 20)}</span></div>${o.closed ? '' : `<div class="wk-note" style="min-height:28px;font-size:13px">${I('pencil', 13)}<span>${o.note || 'Legg til notat for øvelsen…'}</span></div>${rows.map(crow).join('')}<div class="c">${S.btn('+ Legg til sett', { kind: 'text', size: 's' })}</div>`}`, '', 'padding:8px 10px;gap:2px');
    return S.screen({
      header: `<div class="hdr" style="min-height:48px"><div class="side">${S.ib('down')}</div><div class="row c g12"><h4 class="num">24:18</h4><span class="f12 mu num">1 240 kg · 3 sett</span></div><div class="side r">${S.btn('Fullfør', { size: 's' })}</div></div>`,
      body: head() + ex('Benkpress (stang)', DATA, { note: 'Smalt grep i dag' }) + ex('Skråbenk med manualer', [{ idx: '1', prev: '22 × 10', kg: '22', reps: '10' }, { idx: '2', prev: '22 × 9', kg: '22', reps: '9' }], { rest: '1:30' }) + ex('Kabelflyes', [], { closed: true, rest: '1:00' }) + `<div class="row">${S.btn('+ Legg til øvelser', { kind: 'secondary', size: 's', style: 'flex:1' })}${S.btn('Forkast økt', { kind: 'dtext', size: 's' })}</div>`,
      bar: nowRest(),
    });
  };
  const v5 = () => S.screen({
    header: `<div class="hdr"><div class="side">${S.ib('down')}</div><div class="c"><h4 class="num">24:18</h4><div class="f12 mu num">1 240 kg · 3 sett</div></div><div class="side r">${S.btn('Fullfør', { size: 's' })}</div></div>`,
    body: exCard({ note: 'Smalt grep i dag' }) + card2() + footer(),
    bar: S.restbar('1:24', 0.62),
  });

  S.view({
    id: 'aktiv-okt', title: 'Aktiv økt', area: 'workout', source: 'modules/workout/ActiveWorkoutScreen.tsx',
    info: '«Nå» er den rolige skjermen fra PR #383. Sveip et sett for å slette, trykk på settnummeret for settype, trykk på «Forrige» for å kopiere, hold på navnet for å flytte',
    now: () => nowScreen({ note: 'Smalt grep i dag', bar: nowRest() }),
    rec: 1, why: 'Den beholder kortene du liker, og gjør bare klokka tydeligere og hvilelinjen roligere.',
    variants: [
      { name: 'Rolig kort, finpusset', note: 'Som nå, med pil i stedet for «Lukk», større klokke og mørk hvilelinje med blå strek. Ulempe: hvilen synes mindre enn i dag.', html: v1 },
      { name: 'Veldig minimal', note: 'Ingen kort, bilder eller kolonnetitler; vekt × reps som store tall (trykk for å endre, navnet åpner øvelsen). Ulempe: mindre tydelig at tallene kan trykkes.', html: v2 },
      { name: 'Ett sett i fokus', note: 'Neste sett får store felt og en stor «Sett ferdig»-knapp. Ulempe: du ser færre øvelser, og må bla mer.', html: v3 },
      { name: 'Kompakt', note: 'Små bilder, felles kolonnetitler og hviletid i tittellinjen; tre øvelser synlig. Ulempe: trangere og tyngre å treffe (feltene er 36 px høye).', html: v4 },
      { name: 'Glass', note: 'Overskrift og hviletimer flyter i glass, kortene er uendret. Ulempe: ekte glass bare på iPhone (iOS 26+); Android får en vanlig flate.', html: v5, glass: 'glass' },
    ],
  });

  /* ---------- tom økt ---------- */
  const emptyHdr = () => header({ stats: '0 kg · 0 sett' });
  const addBtn = (o = {}) => S.btn('+ Legg til øvelser', Object.assign({ kind: 'secondary', block: true, size: 's' }, o));
  const drop = () => `<div class="c">${S.btn('Forkast økt', { kind: 'dtext', size: 's' })}</div>`;
  S.view({
    id: 'aktiv-okt-tom', title: 'Aktiv økt uten øvelser', area: 'workout', source: 'modules/workout/ActiveWorkoutScreen.tsx',
    now: () => S.screen({ header: emptyHdr(), body: `<p class="mu c" style="padding:32px 0 8px">Ingen øvelser ennå.</p>${addBtn()}${drop()}` }),
    rec: 1, why: 'Ett tydelig neste steg midt på skjermen, uten noe nytt å lære.',
    variants: [
      { name: 'Kort midt på', note: 'Ikon, tekst og fylt knapp i ett kort. Ulempe: ser annerledes ut enn når økten har øvelser.', html: () => S.screen({ header: emptyHdr(), body: S.empty('dumbbell', 'Ingen øvelser ennå.', '', '+ Legg til øvelser') + drop() }) },
      { name: 'Bare tekst', note: 'Kun én tekstlenke midt på, forkast nederst. Ulempe: veldig tomt, knappen kan virke svak.', html: () => S.screen({ header: emptyHdr(), body: `<div class="sp"></div><p class="mu c">Ingen øvelser ennå.</p><div class="c">${S.btn('+ Legg til øvelser', { kind: 'text' })}</div><div class="sp"></div>${drop()}` }) },
      { name: 'Stor knapp nederst', note: 'Stor knapp der tommelen er. Ulempe: stor flate for noe du gjør én gang.', html: () => S.screen({ header: emptyHdr(), body: `<div class="sp"></div><p class="mu c">Ingen øvelser ennå.</p><div class="sp"></div>`, foot: addBtn({ kind: 'primary', size: 'l' }) + drop() }) },
      { name: 'Kompakt', note: 'Alt øverst som én rad. Ulempe: mye tom skjerm under.', html: () => S.screen({ header: emptyHdr(), body: S.card(`<div class="row"><span class="mu grow">Ingen øvelser ennå.</span>${S.btn('+ Legg til øvelser', { kind: 'secondary', size: 's' })}</div>`) + drop() }) },
      { name: 'Hurtigvalg', note: 'Nylig brukte øvelser kan legges til med ett trykk. Ulempe: ny funksjon som må lages.', html: () => S.screen({ header: emptyHdr(), body: `<div class="sec">Nylig brukt</div>${S.list(['Benkpress (stang)', 'Knebøy (stang)', 'Nedtrekk'].map((t) => ({ title: t, lead: S.art(), trail: S.ib('plus', 'soft') })))}${addBtn()}${drop()}` }) },
    ],
  });

  /* ---------- tastatur ---------- */
  const kbBase = (body) => S.screen({ header: header(), body: body || exCard({ focusRow: 2 }), bar: S.keypad() });
  const key = (k, cls = '', st = '') => `<span class="${cls}" style="${st}">${k}</span>`;
  const bk = () => I('bksp', 22);
  S.view({
    id: 'tastatur', title: 'Talltastatur', area: 'workout', source: 'modules/workout/NumberKeypad.tsx',
    info: 'iPhone har i tillegg en liten «Ferdig»-stripe over tastene',
    now: () => kbBase(),
    rec: 1, why: 'Samme plassering av tastene som i dag, med steg og «Neste» lette å finne.',
    variants: [
      { name: 'Som i dag, roligere', note: 'Samme plassering; bare «Neste» er fylt blå, og steg-tastene er lyseblå så de er lettere å se. Ulempe: «Ferdig» synes mindre.', html: () => S.screen({ header: header(), body: exCard({ focusRow: 2 }), bar: `<div class="keys">${['1', '2', '3', '−2,5', '4', '5', '6', '+2,5', '7', '8', '9', 'Neste', ',', '0', bk(), 'Ferdig'].map((k) => key(k, k === 'Neste' ? 'act' : '', /2,5/.test(k) ? 'background:var(--prs);color:var(--onprs);font-size:16px' : k === 'Ferdig' ? 'background:transparent;color:var(--pr);font-size:16px' : '')).join('')}</div>` }) },
      { name: 'Bare tall', note: 'Tall uten ruter; kun «Neste» er farget. Ulempe: mindre tydelige treffflater.', html: () => S.screen({ header: header(), body: exCard({ focusRow: 2 }), bar: `<div class="keys" style="background:var(--bg)">${['1', '2', '3', '−2,5', '4', '5', '6', '+2,5', '7', '8', '9', bk(), ',', '0', 'Ferdig', 'Neste'].map((k) => key(k, k === 'Neste' ? 'act' : '', k === 'Neste' ? '' : 'background:transparent')).join('')}</div>` }) },
      { name: 'Store taster med verdi', note: 'Verdien vises stort over tastene, og tastene er 60 px. Ulempe: dekker mer av listen.', html: () => S.screen({ header: header(), body: exCard({ focusRow: 2 }), bar: `<div class="row px16" style="background:var(--sf);border-top:1px solid var(--bd);min-height:64px"><span class="mu grow">Sett 2 · kg</span>${S.btn('−2,5', { kind: 'neutral' })}<b class="num f28">62,5</b>${S.btn('+2,5', { kind: 'neutral' })}</div><div class="keys" style="grid-template-columns:repeat(3,1fr)">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', bk()].map((k) => key(k, '', 'min-height:60px;font-size:26px')).join('')}${key('Ferdig', '', 'min-height:56px;font-size:16px')}${key('Neste', 'act', 'grid-column:span 2;min-height:56px;font-size:18px')}</div>` }) },
      { name: 'Kompakt', note: 'Fem kolonner og tre rader, så du ser mer av listen. Ulempe: annen tallplassering å venne seg til.', html: () => S.screen({ header: header(), body: exCard({ focusRow: 2 }) + card2(), bar: `<div class="keys" style="grid-template-columns:repeat(5,1fr);gap:4px;padding:6px">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', ',', bk(), '−2,5', '+2,5'].map((k) => key(k, '', 'min-height:44px;font-size:18px')).join('')}${key('Neste', 'act', 'min-height:44px')}${key('Ferdig', 'fn', 'min-height:44px;grid-column:span 5;color:var(--pr)')}</div>` }) },
      { name: 'Steg øverst', note: 'Egen rad med steg og «Ferdig»; «Neste» er en høy tast til høyre. Ulempe: steg-tastene flyttes fra siden.', html: () => S.screen({ header: header(), body: exCard({ focusRow: 2 }), bar: `<div class="keys" style="grid-template-columns:repeat(4,1fr)">${key('−2,5')}${key('+2,5')}${key('Ferdig', 'fn', 'grid-column:span 2')}${key('1')}${key('2')}${key('3')}${key(bk())}${key('4')}${key('5')}${key('6')}${key('Neste', 'act', 'grid-row:span 3')}${key('7')}${key('8')}${key('9')}${key(',')}${key('0', '', 'grid-column:span 2')}</div>` }) },
    ],
  });

  /* ---------- hvilelinje ---------- */
  const withBar = (bar) => nowScreen({ bar });
  S.view({
    id: 'hvilelinje', title: 'Hvilelinje', area: 'workout', source: 'modules/workout/RestTimerBar.tsx',
    now: () => withBar(nowRest()),
    rec: 1, why: 'Stor tid og store knapper uten en stor blå flate som stjeler oppmerksomhet.',
    variants: [
      { name: 'Mørk med blå strek', note: 'Rolig flate, tydelig nedtelling. Ulempe: synes mindre på avstand.', html: () => withBar(S.restbar('1:24', 0.62)) },
      { name: 'Én tynn linje', note: 'Bare tid og strek; trykk på linjen viser −15, +15 og «Hopp over». Ulempe: justering blir to trykk.', html: () => withBar(`<div style="background:var(--sf);border-top:1px solid var(--bd)"><div class="prog" style="border-radius:0"><i style="width:62%"></i></div><div class="row px16" style="min-height:44px"><span class="mu grow">Hvile</span><b class="num f18">1:24</b>${S.ib('up', 'mu')}</div></div>`) },
      { name: 'Stort panel', note: 'Svært stor tid og 60 px knapper. Ulempe: tar nesten en femdel av skjermen.', html: () => withBar(`<div class="col c" style="background:var(--sf);border-top:1px solid var(--bd);padding:10px 16px 14px"><div class="mu f13">Hvile · Benkpress</div><b class="num" style="font-size:52px;line-height:1">1:24</b><div class="prog"><i style="width:62%"></i></div><div class="wk-grid3">${S.btn('−15', { kind: 'neutral', size: 'l' })}${S.btn('Hopp over', { kind: 'secondary', size: 'l' })}${S.btn('+15', { kind: 'neutral', size: 'l' })}</div></div>`) },
      { name: 'Kompakt kapsel', note: 'Liten flytende kapsel over listen. Ulempe: dekker litt av innholdet.', html: () => nowScreen() + `<div style="position:absolute;left:24px;right:24px;bottom:18px;z-index:4"><div class="row" style="background:var(--sfm);border:1px solid var(--bd);border-radius:99px;padding:4px 8px;box-shadow:0 6px 18px rgba(0,0,0,.4)">${S.btn('−15', { kind: 'text', size: 's' })}<b class="num f20 grow c">${I('timer', 16)} 1:24</b>${S.btn('+15', { kind: 'text', size: 's' })}${S.btn('Hopp over', { kind: 'text', size: 's' })}</div></div>` },
      { name: 'Øverst under klokka', note: 'Hvilen ligger ved øktklokka og dekkes aldri av tastaturet. Ulempe: lenger unna tommelen, og listen flytter seg litt med mindre plassen holdes av.', html: () => S.screen({ header: header() + `<div class="row px16" style="background:var(--sf);border-bottom:1px solid var(--bd);min-height:52px">${S.btn('−15', { kind: 'neutral', size: 's' })}<div class="grow col g4 c"><b class="num f18">1:24</b><div class="prog"><i style="width:62%"></i></div></div>${S.btn('+15', { kind: 'neutral', size: 's' })}${S.btn('Hopp over', { kind: 'text', size: 's' })}</div>`, body: exCard() + card2() + footer() }) },
    ],
  });

  /* ---------- hvilevelger ---------- */
  const CH = ['Av', '0:30', '1:00', '1:30', '2:00', '3:00', '5:00'];
  const title = (t, sub) => `<div><h5>${t}</h5>${sub ? `<div class="mu f13">${sub}</div>` : ''}</div>`;
  const stepper = (size) => `<div class="row between">${S.btn('−15 s', { kind: 'neutral', size })}<b class="num f28">2:00</b>${S.btn('+15 s', { kind: 'neutral', size })}</div>`;
  const rp = (html, cls) => base() + S.sheet(title('Hviletimer', 'Benkpress (stang)') + html, { cls });
  S.view({
    id: 'hvilevelger', title: 'Velg hviletid', area: 'workout', source: 'modules/workout/RestPicker.tsx',
    info: 'Trykk utenfor arket lagrer valget, som i dag',
    now: () => rp(`<div class="row wrap">${CH.map((c) => `<span class="wk-boxed row g4 jc b" style="min-width:68px;padding:9px 10px;${c === '2:00' ? 'border-color:var(--pr);background:var(--prs);color:var(--onprs)' : ''}"><span style="${c === '2:00' ? '' : 'visibility:hidden'}">✓</span>${c}</span>`).join('')}</div>${stepper('s')}${S.btn('Bruk 2:00', { block: true })}`),
    rec: 1, why: 'Alle valg like store i et fast rutenett, så ingenting flytter seg.',
    variants: [
      { name: 'Fast rutenett', note: 'Fire like kolonner, «Av» sist, samme steg og knapp som i dag. Ulempe: samme antall trykk som nå.', html: () => rp(`<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">${['0:30', '1:00', '1:30', '2:00', '3:00', '5:00', 'Av'].map((c) => `<span class="wk-opt ${c === '2:00' ? 'on' : ''} num">${c}</span>`).join('')}</div>${stepper('s')}${S.btn('Bruk 2:00', { block: true })}`) },
      { name: 'Bare stepper', note: 'Stor tid med minus og pluss og en bryter for av/på. Ulempe: flere trykk for å hoppe fra 1:00 til 3:00.', html: () => rp(`<div class="row between" style="min-height:44px"><span>Timer på</span>${S.sw(true)}</div><div class="row between" style="padding:12px 0">${S.ib('minus', 'fill big')}<b class="num" style="font-size:48px">2:00</b>${S.ib('plus', 'fill big')}</div>${S.btn('Bruk 2:00', { block: true })}`) },
      { name: 'Store knapper, ett trykk', note: 'Trykk på en tid lagrer og lukker med en gang; finjustering under. Ulempe: lett å velge feil uten å bekrefte.', html: () => rp(`<div class="wk-grid2">${['0:30', '1:00', '1:30', '2:00', '3:00', '5:00'].map((c) => `<span class="wk-opt num f24 ${c === '2:00' ? 'on' : ''}" style="min-height:68px">${c}</span>`).join('')}</div>${stepper()}<div class="wk-grid2">${S.btn('Slå av timer', { kind: 'neutral' })}${S.btn('Bruk 2:00', {})}</div>`) },
      { name: 'Kompakt liste', note: 'Lite ark med en vannrett rad av tider. Ulempe: de lengste tidene må dras fram.', html: () => rp(`${S.seg(['Av', '0:30', '1:00', '1:30', '2:00', '3:00', '5:00'], 4)}<div class="row">${S.btn('−15 s', { kind: 'text', size: 's' })}<b class="num grow c f20">2:00</b>${S.btn('+15 s', { kind: 'text', size: 's' })}${S.btn('Bruk 2:00', { size: 's' })}</div>`, 'float') },
      { name: 'Liste', note: 'Loddrett liste med hake, lett å lese. Ulempe: høyt ark.', html: () => rp(`<div>${CH.map((c) => S.li({ title: c, cls: 'tight' + (c === '2:00' ? ' sel' : ''), trail: c === '2:00' ? I('check', 20, 'pr') : '' })).join('')}</div>${stepper('s')}${S.btn('Bruk 2:00', { block: true })}`) },
    ],
  });

  /* ---------- øvelsesmeny ---------- */
  const M = [['Opptatt', 'Ta neste øvelse først', 'swap'], ['Erstatt øvelsen', '', 'undo'], ['Slett øvelse', '', 'trash']];
  const em = (html, cls) => base() + S.sheet('<h5>Benkpress (stang)</h5>' + html, { cls });
  S.view({
    id: 'ovelsesmeny', title: 'Meny for en øvelse', area: 'workout', source: 'modules/workout/ExerciseMenu.tsx',
    info: '«Avbryt» er trykk utenfor eller dra ned',
    now: () => em(M.map(([t, h], i) => `<div class="wk-boxed"><b class="f15 ${i === 2 ? 'dg' : ''}">${t}</b>${h ? `<div class="mu f13">${h}</div>` : ''}</div>`).join('')),
    rec: 1, why: 'Rolige rader med ikon og store mål, i samme stil som resten.',
    variants: [
      { name: 'Rader med ikon', note: 'Ingen rammer, bare rader med skillelinje. Ulempe: ser mindre ut som knapper.', html: () => em(`<div>${M.map(([t, h, ic], i) => `<div class="li ${i === 2 ? 'dg' : ''}" style="padding:8px 0">${I(ic, 22)}<div><div class="t">${t}</div>${h ? `<div class="s">${h}</div>` : ''}</div></div>`).join('')}</div>`) },
      { name: 'Liten meny ved ⋯', note: 'Menyen åpner rett ved knappen, uten ark. Ulempe: høyt oppe og vanskeligere med én hånd.', html: () => base() + S.menu([{ title: 'Opptatt', sub: 'Ta neste øvelse først', icon: 'swap' }, { title: 'Erstatt øvelsen', icon: 'undo' }, { title: 'Slett øvelse', icon: 'trash', danger: true }], 'right:28px;top:140px') },
      { name: 'Store knapper', note: 'Tre 60 px knapper og egen «Avbryt». Ulempe: tar mest plass.', html: () => em(`<div class="mu f13" style="margin-top:-6px">Opptatt: Ta neste øvelse først</div>${S.btn('Opptatt', { kind: 'secondary', size: 'l', block: true, icon: 'swap' })}${S.btn('Erstatt øvelsen', { kind: 'neutral', size: 'l', block: true })}${S.btn('Slett øvelse', { kind: 'neutral', size: 'l', block: true, style: 'color:var(--dg)' })}${S.btn('Avbryt', { kind: 'text', block: true })}`) },
      { name: 'Tre i rad', note: 'Lavt flytende ark med ikonknapper side om side. Ulempe: korte navn uten forklaring på «Opptatt».', html: () => em(`<div class="wk-grid3">${[['swap', 'Opptatt'], ['undo', 'Erstatt'], ['trash', 'Slett']].map(([ic, t], i) => `<span class="wk-opt ${i === 2 ? 'dg' : ''}" style="flex-direction:column;min-height:72px">${I(ic, 24)}${t}</span>`).join('')}</div>`, 'float') },
      { name: 'Åpner inne i kortet', note: 'Valgene vises som en rad nederst i kortet. Ulempe: innholdet under flytter seg når den åpnes, noe du ikke ønsker ellers.', html: () => S.screen({ header: header(), body: S.card(cardTop('Benkpress (stang)') + `<div class="wk-grid3">${['Opptatt', 'Erstatt', 'Slett'].map((t, i) => `<span class="wk-opt ${i === 2 ? 'dg' : ''}">${t}</span>`).join('')}</div>` + note() + table() + bottomRow(), '', 'gap:6px') + card2() }) },
    ],
  });

  /* ---------- settype ---------- */
  const K = [['1', 'Normalt sett', 'background:var(--nt)'], ['O', 'Oppvarming', 'background:var(--wns);color:var(--wnt)'], ['D', 'Dropsett', 'background:var(--prs);color:var(--onprs)'], ['F', 'Failure', 'background:var(--dgs);color:var(--dg)']];
  const badge = ([k, , st], size = 28) => `<span class="b" style="display:inline-flex;align-items:center;justify-content:center;flex:none;width:${size}px;height:${size}px;border-radius:10px;${st}">${k}</span>`;
  const sk = (html, cls) => base() + S.sheet('<h5>Velg settype</h5>' + html, { cls });
  S.view({
    id: 'settype', title: 'Velg settype', area: 'workout', source: 'modules/workout/SetKindPicker.tsx',
    now: () => sk(K.map((k, i) => `<div class="wk-boxed row g12" style="${i === 0 ? 'border-color:var(--pr);background:var(--prs)' : ''}">${badge(k)}<b class="grow f15">${k[1]}</b>${i === 0 ? I('check', 18, 'pr') : ''}</div>`).join('')),
    rec: 1, why: 'Rask å lese og lik de andre listene i appen.',
    variants: [
      { name: 'Rolig liste', note: 'Rader med merke og hake, uten rammer. Ulempe: ingen store endringer fra i dag.', html: () => sk(`<div>${K.map((k, i) => S.li({ title: k[1], lead: badge(k), trail: i === 0 ? I('check', 20, 'pr') : '' })).join('')}</div>`) },
      { name: 'Liten meny ved tallet', note: 'Menyen åpner rett ved settnummeret. Ulempe: smal meny høyt på skjermen.', html: () => base() + `<div class="backdrop clear"></div><div class="pop menu" style="left:52px;top:252px">${K.map((k) => `<div class="li tight">${badge(k)}<span>${k[1]}</span></div>`).join('')}</div>` },
      { name: 'Fire store fliser', note: 'To og to, lette å treffe under trening. Ulempe: høyere ark enn nødvendig.', html: () => sk(`<div class="wk-grid2">${K.map((k, i) => `<span class="wk-opt ${i === 0 ? 'on' : ''}" style="flex-direction:column;min-height:96px">${badge(k, 40)}${k[1]}</span>`).join('')}</div>`) },
      { name: 'Én rad', note: 'Lavt flytende ark med fire valg i rad. Ulempe: liten skrift under merkene.', html: () => sk(`<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">${K.map((k, i) => `<span class="wk-opt f12 ${i === 0 ? 'on' : ''}" style="flex-direction:column;min-height:68px">${badge(k)}${['Normalt', 'Oppvarm.', 'Dropsett', 'Failure'][i]}</span>`).join('')}</div>`, 'float') },
      { name: 'Med forklaring', note: 'Hver type får en kort forklaring for nye brukere. Ulempe: ny tekst som må skrives, og mer å lese.', html: () => sk(`<div>${K.map((k, i) => S.li({ title: k[1], sub: ['Teller i volum og rekorder', 'Teller ikke som arbeidssett', 'Lavere vekt rett etter', 'Kjørt til du ikke klarte mer'][i], lead: badge(k, 36), cls: i === 0 ? 'sel' : '' })).join('')}</div>`) },
    ],
  });

  /* ---------- flytt øvelse ---------- */
  const names = ['Benkpress (stang)', 'Skråbenk med manualer', 'Kabelflyes', 'Triceps pushdown'];
  const dragList = (rowFn) => S.screen({ header: header(), body: `<div class="col" style="margin-top:8px">${names.map(rowFn).join('')}</div>` });
  const liftStyle = 'transform:scale(1.04) translateX(4px);box-shadow:0 10px 24px rgba(0,0,0,.55);border-color:var(--pr)';
  S.view({
    id: 'flytt-ovelse', title: 'Flytte en øvelse (dra)', area: 'workout', source: 'modules/workout/ExerciseDrag.tsx',
    info: 'Hold på navnet eller bildet; skjermlesere har «Flytt opp/ned»',
    now: () => dragList((n, i) => i === 1 ? `<div style="height:20px"></div>` + S.card(`<div class="row g12">${S.art()}<b class="grow">${n}</b></div>`, '', liftStyle) : S.card(`<div class="row g12">${S.art()}<b class="grow">${n}</b></div>`)),
    rec: 1, why: 'Samme gest som i dag, men en synlig linje viser hvor øvelsen havner.',
    variants: [
      { name: 'Kort med slippelinje', note: 'Kortene klappes sammen og en blå linje viser målet. Ulempe: ingen synlig håndtak.', html: () => dragList((n, i) => { const c = (st) => S.card(`<div class="row g12">${S.art()}<b class="grow">${n}</b><span class="mu f13">${[4, 2, 3, 3][i]} sett</span></div>`, '', st); return i === 2 ? `<div style="height:3px;border-radius:2px;background:var(--pr)"></div>` + c(liftStyle) : c(''); }) },
      { name: 'Smale linjer', note: 'Bare navn i tynne rader mens du drar. Ulempe: ingen bilder å kjenne igjen øvelsen på.', html: () => dragList((n, i) => `<div class="row" style="min-height:48px;padding:0 12px;border-radius:12px;border:1px solid ${i === 1 ? 'var(--pr)' : 'var(--bd)'};${i === 1 ? liftStyle + ';background:var(--sfm)' : ''}">${n}</div>`) },
      { name: 'Egen «Flytt»-visning', note: 'Store opp- og ned-knapper og «Ferdig». Ulempe: et ekstra steg, og du går ut av økten et øyeblikk.', html: () => S.screen({ header: S.header('Flytt øvelser', { right: S.btn('Ferdig', { kind: 'text', size: 's' }) }), body: names.map((n) => S.card(`<div class="row"><b class="grow">${n}</b>${S.ib('up', 'fill')}${S.ib('down', 'fill')}</div>`)).join('') }) },
      { name: 'Med håndtak', note: 'Et håndtak ≡ vises til høyre mens du drar. Ulempe: ett ikon mer.', html: () => dragList((n, i) => S.card(`<div class="row g12">${S.art(32)}<b class="grow">${n}</b>${S.ib('drag', i === 1 ? 'pr' : 'mu')}</div>`, '', 'padding:6px 10px;' + (i === 1 ? liftStyle : ''))) },
      { name: 'Tomt felt som mål', note: 'Et stiplet felt holder av plassen der øvelsen havner. Ulempe: litt mer bevegelse i listen.', html: () => dragList((n, i) => i === 1 ? `<div style="height:74px;border:2px dashed var(--pr);border-radius:16px"></div>` : S.card(`<div class="row g12">${S.art()}<b class="grow">${n}</b></div>`)) + `<div style="position:absolute;left:30px;right:2px;top:380px;z-index:4">${S.card(`<div class="row g12">${S.art()}<b>Skråbenk med manualer</b></div>`, '', liftStyle)}</div>` },
    ],
  });

  /* ---------- angre ---------- */
  const undoBar = (msg) => `<div class="row" style="margin:0 12px 8px;padding:10px 14px;border-radius:12px;background:var(--sf);border:1px solid var(--bd);min-height:56px;flex:none"><span class="grow f15">${msg}</span>${S.btn('Angre', { kind: 'secondary', size: 's' })}</div>`;
  S.view({
    id: 'angre-linje', title: '«Sett slettet · Angre»', area: 'workout', source: 'modules/workout/UndoBar.tsx',
    info: 'Brukes også for «… flyttet ned» etter «Opptatt»',
    now: () => nowScreen({ bar: undoBar('Sett 2 slettet') }),
    rec: 1, why: 'Tydelig og nær tommelen uten å dekke innhold.',
    variants: [
      { name: 'Linje med tekstknapp', note: 'Lav, rolig linje nederst. Ulempe: kan overses.', html: () => nowScreen({ bar: `<div style="padding:0 12px 8px">${S.snack('Sett 2 slettet')}</div>` }) },
      { name: 'Liten kapsel', note: 'Smal kapsel midt nederst. Ulempe: lite mål for «Angre».', html: () => nowScreen() + `<div class="toast low" style="bottom:20px"><span style="pointer-events:auto">Sett 2 slettet <b class="pr" style="min-width:56px">Angre</b></span></div>` },
      { name: 'Stor angreknapp', note: 'Hele linjen er en stor knapp. Ulempe: kan trykkes ved et uhell.', html: () => nowScreen({ bar: `<div style="padding:0 12px 10px">${S.btn('Sett 2 slettet · Angre', { kind: 'secondary', size: 'l', block: true, icon: 'undo' })}</div>` }) },
      { name: 'Med nedtelling', note: 'Strek viser hvor lenge du kan angre. Ulempe: bevegelse som drar blikket.', html: () => nowScreen({ bar: `<div style="padding:0 12px 8px"><div style="background:var(--sfm);border-radius:12px;overflow:hidden"><div class="row px16" style="min-height:52px"><span class="grow">Sett 2 slettet</span>${S.btn('Angre', { kind: 'text', size: 's' })}</div><div class="prog" style="height:3px"><i style="width:45%"></i></div></div></div>` }) },
      { name: 'Der settet lå', note: 'Angreraden står på samme plass som settet, så ingenting hopper. Ulempe: kan være utenfor skjermen hvis du blar videre.', html: () => S.screen({ header: header(), body: S.card(cardTop('Benkpress (stang)') + note() + head() + row(DATA[0]) + `<div class="row" style="min-height:48px;border:1px dashed var(--bd);border-radius:8px;padding:0 4px 0 12px"><span class="mu grow f14">Sett 2 slettet</span>${S.btn('Angre', { kind: 'text', size: 's' })}</div>` + row(DATA[2]) + bottomRow(), '', 'gap:4px') + card2() }) },
    ],
  });

  /* ---------- rekord ---------- */
  const dots = () => [[60, 190, '#FCD34D'], [320, 180, '#4C9DFF'], [90, 320, '#4ADE80'], [300, 330, '#FCD34D'], [200, 150, '#F87171']].map(([x, y, c], i) => `<span class="wk-dot" style="left:${x}px;top:${y}px;background:${c};transform:rotate(${i * 37}deg)"></span>`).join('');
  const prBody = () => `<span class="pr">${I('trophy', 36)}</span><div class="row g6 jc">${S.pill('PR', 'pr')}<span class="kicker">Ny tyngste vekt</span></div><b class="f18">Benkpress (stang)</b><b class="num f28">62,5 kg × 8</b>`;
  S.view({
    id: 'rekord', title: 'Ny personlig rekord', area: 'workout', source: 'modules/workout/PrNotice.tsx',
    info: 'Vises kort og forsvinner av seg selv; konfetti er av med «reduser bevegelse»',
    now: () => base() + `<div class="wk-pr">${prBody()}</div>` + dots(),
    rec: 3, why: 'Den feirer uten å dekke settene du skal trykke på.',
    variants: [
      { name: 'Kort midt på', note: 'Som i dag med roligere kant og uten konfetti. Ulempe: dekker settene i noen sekunder.', html: () => base() + `<div class="wk-pr" style="border-color:var(--bd)">${prBody()}</div>` },
      { name: 'Kapsel øverst', note: 'Én linje øverst. Ulempe: lite festlig.', html: () => base() + S.toast('PR · Ny tyngste vekt: 62,5 kg × 8', { icon: 'trophy' }) },
      { name: 'Banner under klokka', note: 'Grønt banner i fast høyde over listen. Ulempe: dekker toppen av første kort.', html: () => base() + `<div style="position:absolute;left:12px;right:12px;top:90px;z-index:5;background:var(--sfm);border:1px solid var(--ok);border-radius:14px;padding:10px 14px" class="row g12"><span class="ok">${I('trophy', 28)}</span><div class="grow"><b>Ny tyngste vekt</b><div class="mu f13">Benkpress (stang) · 62,5 kg × 8</div></div></div>` },
      { name: 'Stor feiring', note: 'Hele skjermen feirer rekorden. Ulempe: stopper deg midt i økten.', html: () => base() + `<div class="backdrop mid" style="background:rgba(0,0,0,.86)"><div class="col c" style="color:#fff;align-items:center;gap:12px"><span style="color:#FCD34D">${I('trophy', 96)}</span><span class="f20">Ny tyngste vekt</span><b class="num" style="font-size:44px">62,5 kg × 8</b><span>Benkpress (stang)</span></div></div>` + dots() },
      { name: 'Bare i settraden', note: 'Raden får gullkant og merke, ingen popup. Ulempe: lett å gå glipp av.', html: () => S.screen({ header: header(), body: S.card(cardTop('Benkpress (stang)') + note() + head() + row(DATA[0]) + row(DATA[1], { style: 'box-shadow:inset 0 0 0 2px var(--wnb)' }) + `<div class="row g6 f13 wn" style="padding:0 8px">${I('trophy', 16)}Ny tyngste vekt</div>` + row(DATA[2]) + bottomRow(), '', 'gap:4px') + card2() }) },
    ],
  });

  /* ---------- boble ---------- */
  const home = (extra, pad) => S.screen({ header: S.header('Hjem', { big: true, right: S.btn('Finn folk', { kind: 'text', size: 's', icon: 'search' }) }), body: ['Kari Testesen', 'Ola Prøve'].map((n) => S.card(`<div class="row">${S.av(n[0])}<div><b>${n}</b><div class="mu f13">i går</div></div></div><b>Push</b><div class="mu f14">48 min · 14 sett</div>`)).join(''), bar: extra, tab: 'home' }) + (pad || '');
  const nowBubble = () => `<div class="row g0" style="margin:0 12px 8px;border-radius:14px;background:var(--pr);color:var(--onpr);flex:none"><div class="row grow between" style="padding:0 12px 0 16px;min-height:48px"><span class="row g12"><b class="f15">Fortsett økt</b><span class="num f14">24:18</span></span>${I('up', 24)}</div><span class="ib" style="color:inherit;border-left:1px solid rgba(255,255,255,.4);border-radius:0;width:52px;height:48px">${I('trash', 22)}</span></div>`;
  S.view({
    id: 'okt-boble', title: 'Boble for pågående økt', area: 'workout', source: 'modules/workout/ResumeBubble.tsx',
    info: 'Trykk eller dra opp for å åpne; viser «Hvile m:ss» mens du hviler',
    now: () => home(nowBubble()),
    rec: 1, why: 'Rolig linje som fortsatt er lett å se og trykke, med søpla tydelig adskilt.',
    variants: [
      { name: 'Mørk linje med blå kant', note: 'Samme innhold, roligere flate. Ulempe: mindre påtrengende, lettere å glemme.', html: () => home(`<div class="row" style="margin:0 12px 8px;border-radius:14px;background:var(--sfm);border:1px solid var(--pr);padding:4px 4px 4px 14px;flex:none"><span class="pr">${I('play', 18)}</span><b class="grow">Fortsett økt <span class="mu num m">24:18</span></b>${S.ib('up', 'pr')}${S.ib('trash', 'mu')}</div>`) },
      { name: 'Del av fanelinjen', note: 'Tynn stripe rett over fanene. Ulempe: søpla er flyttet inn i økten (to trykk).', html: () => home(`<div class="row px16" style="background:var(--prs);min-height:44px;flex:none"><b class="pr grow">● Økt pågår · <span class="num">24:18</span></b><span class="pr b">Fortsett ›</span></div>`) },
      { name: 'Stort kort', note: 'Klokke, neste øvelse og to store knapper. Ulempe: tar plass fra hver fane.', html: () => home(`<div style="margin:0 12px 8px;flex:none">${S.card(`<div class="row between"><div><b>Økt pågår</b><div class="mu f13">Benkpress · sett 2 av 3</div></div><b class="num f28">24:18</b></div><div class="row">${S.btn('Fortsett økt', { style: 'flex:1' })}${S.btn('', { kind: 'neutral', icon: 'trash' })}</div>`, 'sel')}</div>`) },
      { name: 'Rund flytende knapp', note: 'Liten rund knapp med klokke. Ulempe: søpla må holdes inne eller finnes inne i økten.', html: () => home('', `<div class="fab" style="border-radius:50%;width:72px;height:72px;flex-direction:column;font-weight:700">${I('play', 20)}<span class="num f12">24:18</span></div>`) },
      { name: 'Blå kapsel', note: 'Flytende kapsel med søppelbøtte. Ulempe: dekker litt av innholdet.', html: () => home('', `<div style="position:absolute;left:0;right:0;bottom:78px;z-index:4">${S.bubble()}</div>`) },
    ],
  });

  /* ---------- dialoger ---------- */
  S.confirmViews({ id: 'slett-ovelse', title: 'Dialog: slette øvelsen?', area: 'workout', source: 'modules/workout/ActiveWorkoutScreen.tsx', base, head: 'Slette øvelsen?', msg: '«Benkpress (stang)» og settene fjernes fra økta.', ok: 'Slett', danger: true, icon: 'trash' });
  S.confirmViews({ id: 'forkast-okt', title: 'Dialog: forkaste økten?', area: 'workout', source: 'modules/workout/confirmDiscard.ts', base, head: 'Forkaste økten?', msg: 'Økten og alle settene slettes. Det kan ikke angres.', ok: 'Forkast', danger: true, icon: 'trash' });
  S.confirmViews({ id: 'erstatt-dialog', title: 'Dialog: erstatte øvelsen?', area: 'workout', source: 'modules/workout/ReplaceLosesSetsDialog.tsx', base, head: 'Erstatte øvelsen?', msg: '2 avhukede sett slettes fordi den nye øvelsen logger andre felter.', ok: 'Erstatt', danger: true });

  /* ---------- uvanlig tung vekt (et varsel i settlisten, ikke en dialog) ---------- */
  const heavyRows = (under, over) => S.screen({ header: header(), body: S.card(cardTop('Benkpress (stang)') + note() + head() + row(DATA[0]) + (over || '') + row({ idx: '1', prev: '60 × 8', kg: '625', reps: '8' }) + (under || '') + row(DATA[2]) + bottomRow(), '', 'gap:4px') + card2() });
  const heavyTxt = 'Er du sikker på at det er 625 kg?';
  S.view({
    id: 'tung-vekt', title: 'Varsel: uvanlig tung vekt', area: 'workout', source: 'modules/workout/SetRow.tsx',
    info: 'Ikke en dialog i appen: et gult varsel under settet. Et «!» i feltet åpner det igjen',
    now: () => heavyRows(`<div class="row wrap between" style="background:var(--wns);border-radius:8px;padding:2px 10px"><span class="wn f12 b">${heavyTxt}</span><span class="row g4">${S.btn('Rett vekt', { kind: 'text', size: 's', style: 'color:var(--mu);font-size:12px' })}${S.btn('Ja, lagre', { kind: 'neutral', size: 's', style: 'color:var(--wnt);font-size:12px' })}</span></div>`),
    rec: 1, why: 'Varselet står rett ved tallet det gjelder, med store nok knapper.',
    variants: [
      { name: 'Varsel med to knapper', note: 'Samme plass, 44 px knapper. Ulempe: listen under flytter seg litt når det vises.', html: () => heavyRows(`<div class="card warn" style="padding:10px"><b class="f14">${heavyTxt}</b><div class="wk-grid2">${S.btn('Rett vekt', { kind: 'neutral', size: 's' })}${S.btn('Ja, lagre', { size: 's', style: 'background:var(--wnt);color:var(--sf)' })}</div></div>`) },
      { name: 'Bare gul ramme', note: 'Feltet får gul ramme og «!»; trykk på den for spørsmålet. Ulempe: settet er ikke lagret før du svarer, og det er lett å overse.', html: () => S.screen({ header: header(), body: S.card(cardTop('Benkpress (stang)') + note() + head() + row(DATA[0]) + row({ idx: '1', prev: '60 × 8', kg: '<span style="color:var(--wnt)">625 !</span>', reps: '8' }, { style: 'box-shadow:inset 0 0 0 2px var(--wnb)' }) + row(DATA[2]) + bottomRow(), '', 'gap:4px') + card2() }) },
      { name: 'Ark med stort tall', note: 'Stort tall og store knapper. Ulempe: stopper flyten mer enn i dag.', html: () => heavyRows() + S.sheet(`<div class="c col"><b class="num wn" style="font-size:48px">625 kg</b><p class="mu">${heavyTxt}</p></div>${S.btn('Rett vekt', { block: true, size: 'l' })}${S.btn('Ja, lagre', { kind: 'neutral', block: true })}`) },
      { name: 'Linje nederst', note: 'Spørsmålet ligger over tastaturområdet og listen står helt stille. Ulempe: lenger fra feltet.', html: () => heavyRows() + `<div style="position:absolute;left:12px;right:12px;bottom:14px;z-index:5;background:linear-gradient(var(--wns),var(--wns)),var(--sf)" class="card warn"><b class="f14">${heavyTxt}</b><div class="row end">${S.btn('Rett vekt', { kind: 'text', size: 's' })}${S.btn('Ja, lagre', { kind: 'neutral', size: 's' })}</div></div>` },
      { name: 'Dialog midt på', note: 'Kan ikke overses. Ulempe: en dialog mer å trykke vekk.', html: () => heavyRows() + S.dialog(heavyTxt, 'Forrige gang: 60 kg.', S.btn('Rett vekt', { block: true }) + S.btn('Ja, lagre', { kind: 'neutral', block: true })) },
    ],
  });

  S.confirmViews({ id: 'okt-pagar', title: 'Dialog: en økt pågår allerede', area: 'workout', source: 'modules/workout/askStartOverActive.ts', base: () => S.screen({ header: S.header('Øktene dine', { big: true }), body: S.card(`<b>Vil du starte nå?</b>${S.btn('Start tom økt', { block: true })}`) + S.card(`<div class="row"><b class="grow">Push</b>${S.btn('▶ Start', { kind: 'secondary', size: 's' })}</div>`), tab: 'workout' }), head: 'En økt pågår allerede', msg: 'Fortsett den, eller start «Push». «Start ny økt» forkaster den pågående økten og alle settene i den.', ok: 'Start ny økt', third: 'Fortsett pågående økt', danger: true });
})();
