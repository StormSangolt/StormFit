/* The five style kits K1-K5: the same component board and sample screen, styled by .kit-kN. */
(function () {
  const S = SF, I = SF.icon;
  const lbl = (t) => `<div class="kicker" style="margin-top:8px">${t}</div>`;
  const board = () => [
    lbl('Overskrift (header)'), S.header('Rutiner', { left: 'back', right: S.ib('plus', 'pr') }),
    lbl('Hovedknapp: vanlig · trykket · av'),
    `<div class="row">${S.btn('Fullfør')}${S.btn('Fullfør', { down: true })}${S.btn('Fullfør', { off: true })}</div>`,
    lbl('Sekundær'), `<div class="row">${S.btn('Del', { kind: 'secondary' })}${S.btn('Del', { kind: 'secondary', down: true })}${S.btn('Del', { kind: 'secondary', off: true })}</div>`,
    lbl('Tekstknapp'), `<div class="row">${S.btn('+ Legg til sett', { kind: 'text', size: 's' })}${S.btn('Avbryt', { kind: 'text', size: 's', down: true })}${S.btn('Avbryt', { kind: 'text', size: 's', off: true })}</div>`,
    lbl('Slettende: fylt · trykket · av · tekst'), `<div class="row wrap">${S.btn('Forkast', { kind: 'danger' })}${S.btn('Slett', { kind: 'danger', down: true, style: 'filter:brightness(.82)' })}${S.btn('Slett', { kind: 'danger', off: true })}${S.btn('Forkast økt', { kind: 'dtext' })}</div>`,
    lbl('Ikonknapper: vanlig · trykket · av'), `<div class="row">${S.ib('pencil')}${S.ib('more', 'down')}${S.ib('trash', 'off')}${S.ib('plus', 'soft')}${S.ib('plus', 'prfill')}</div>`,
    lbl('Valgbrikker (chips)'), `<div class="row wrap">${S.chip('Bryst', { on: true, x: true })}${S.chip('Alt utstyr', { down: true })}${S.chip('3 mnd')}</div>`,
    lbl('Segmentvelger'), S.seg(['System', 'Lys', 'Mørk'], 2),
    lbl('Tekstfelt, tallfelt, søkefelt'),
    S.field({ label: 'Tittel', placeholder: 'F.eks. Tung beindag' }),
    `<div class="row">${S.field({ value: '62,5', cls: 'num' })}${S.field({ value: '8', cls: 'num focus' })}${S.field({ value: '999', cls: 'num err' })}</div>`,
    S.search('Søk etter øvelse', 'benk'),
    lbl('Listerader'), S.list([{ title: 'Benkpress', sub: 'Bryst · Stang', lead: S.art(), chev: true }, { title: 'Vektenhet', val: 'kg', chev: true }, { title: 'Markebløft', sub: 'Valgt', lead: S.art(), cls: 'sel', trail: I('check', 20, 'pr') }]),
    lbl('Kort'), S.card(`<div class="row between"><b>Push</b>${S.pill('Ferdiglaget', 'pr')}</div><div class="mu f14">5 øvelser · 16 sett</div>${S.btn('▶ Start', { kind: 'secondary', size: 's', block: true })}`),
    lbl('Bryter'), `<div class="row between"><span>Hviletimer-varsel</span><span class="row">${S.sw(true)}${S.sw(false)}</span></div>`,
    lbl('Bunnark'), `<div class="backdrop">${'<div class="sheet"><h5>Velg settype</h5>' + ['Normalt sett', 'Oppvarming', 'Dropsett'].map((t, i) => S.li({ title: t, trail: i === 0 ? I('check', 20, 'pr') : '' })).join('') + S.btn('Avbryt', { kind: 'text', block: true }) + '</div>'}</div>`,
    lbl('Dialog'), S.dialog('Forkaste økten?', 'Økten og alle settene slettes. Det kan ikke angres.', S.btn('Forkast', { kind: 'danger', block: true }) + S.btn('Avbryt', { kind: 'neutral', block: true })),
    lbl('Melding (toast) og angre-linje'), S.toast('Økt lagret', { icon: 'check' }), S.snack('Sett 2 slettet'),
    lbl('Tom tilstand'), S.empty('dumbbell', 'Ingen rutiner ennå', 'Lag en rutine for å starte favorittøktene raskere.', 'Lag din første rutine'),
    lbl('Fanelinje'), `<div style="margin:0 -16px">${S.tabbar('workout')}</div>`,
  ].join('');
  const sample = () => S.screen({
    header: S.header('Trening', { big: true, right: S.ib('plus', 'pr') }),
    body: S.card(`<b>Vil du starte nå?</b>${S.btn('Start tom økt', { block: true })}`) +
      S.search('Søk i rutiner') + S.seg(['Mine', 'Ferdiglagde'], 0) +
      ['Push', 'Pull', 'Legs', 'Overkropp'].map((n, i) => S.card(`<div class="row"><div class="grow"><b>${n}</b><div class="mu f14">${5 + (i % 2)} øvelser · ${15 + i} sett</div></div>${S.btn('▶ Start', { kind: 'secondary', size: 's' })}</div>`)).join('') +
      S.card(`<div class="row">${S.art()}<b class="grow">Benkpress</b>${S.ib('more', 'mu')}</div>` + S.sets([{ n: '1', prev: '60 × 8', kg: '60', reps: '8', done: true }, { n: '2', prev: '60 × 8', kg: '60', reps: '8' }]) + S.btn('+ Legg til sett', { kind: 'text', size: 's' })),
    tab: 'workout',
  });
  const spec = (rows) => `<table class="spec"><tr><th>Del</th><th>Høyde</th><th>Radius</th><th>Luft (padding)</th><th>Skrift</th><th>Farger (mørk / lys)</th></tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
  const COL = {
    pri: 'flate #4C9DFF / #0062E6, tekst #00142E / #FFF, trykket #2F87F0 / #004DB8, av: 50 %',
    sec: 'flate rgba(76,157,255,.20) / #E3EFFF, tekst #4C9DFF / #004DB8',
    txt: 'tekst #4C9DFF / #0062E6, trykket flate #1A1C20 / #ECEEF0',
    dan: 'flate #F87171 / #B42318, tekst #0B0C0E / #FFF',
    fld: 'flate #1A1C20 / #ECEEF0, tekst #FFF / #15181C, hint #A0A6B0 / #5A616B',
    card: 'flate #0B0C0E / #FFF, kant #26292E / #DFE2E6, bakgrunn #000 / #F4F5F6',
    nav: 'flate #0B0C0E / #FFF, valgt #4C9DFF / #0062E6, ellers #A0A6B0 / #5A616B',
    chip: 'valgt: flate primærSoft, kant primær; ellers flate surface, kant #26292E / #DFE2E6',
    toast: 'flate #1A1C20 / #15181C, tekst #FFF',
  };
  // One table per kit, from the same list of parts.
  const table = (v) => spec([
    ['Hovedknapp', v.bh, v.br, '8 × 16', v.bf + ' / 700', COL.pri],
    ['Sekundærknapp', v.bh, v.br, '8 × 16', v.bf + ' / 700', v.secCol || COL.sec],
    ['Tekstknapp', v.sh, v.br, '8 × 8', v.sf + ' / 500', COL.txt],
    ['Slettende', v.bh, v.br, '8 × 16', v.bf + ' / 700', COL.dan + '; tekstvariant #F87171 / #B42318'],
    ['Ikonknapp', v.ib, v.br, '–', 'ikon 22, strek 1,9', 'ikon tekstfarge; valgt/primær som hovedknapp'],
    ['Brikke (chip)', v.ch, v.cr, '0 × ' + v.cp, v.cf + ' / 500', COL.chip],
    ['Segmentvelger', v.seg, '12 (valgt 10)', '3', '13 / 600, valgt 700', 'spor #1C1F23 / #E9EBEE, valgt #33373D / #FFF'],
    ['Tekst-, tall- og søkefelt', v.fh, v.fr, '0 × 12 (tall 0 × 4)', v.ff + ' (tall 700)', COL.fld],
    ['Listerad', v.row, v.cardr, '8 × 16', v.bodyf + ' / 500, undertekst 14', 'valgt flate primærSoft'],
    ['Kort', 'etter innhold', v.cardr, v.cardp, v.bodyf, COL.card],
    ['Bunnark', 'maks skjerm − 40', v.shr + ' (topp)', '18 sider, 24 bunn', 'tittel 17 / 700', COL.card + ', bak: rgba(0,0,0,.65) / rgba(21,24,28,.42)'],
    ['Dialog', 'etter innhold', v.dr, '20', 'tittel 18 / 700, tekst 14', COL.card],
    ['Melding (toast)', '44', '999', '11 × 16', '14 / 600', COL.toast],
    ['Fanelinje', v.tab, v.tabr || '0', '6 topp, 10 bunn', '11 / 600, ikon 24', COL.nav],
    ['Overskrift', v.hdr, v.hdrr || '0', '6 × 10', '17 / 700 (fanesider 28 / 700)', COL.nav],
    ['Tom tilstand', 'etter innhold', v.cardr, '24 × 16', 'tittel 16 / 700, tekst 14', 'ikon i sirkel primærSoft'],
    ['Bryter', '30 (trykkflate 44)', '999', 'knott 22', '–', 'på: primær; av: #1C1F23 / #E9EBEE'],
  ]);
  const K = [
    { id: 'K1', name: 'Rolig kort', idea: 'Stilen fra den nye øktskjermen i hele appen: kort med tynn kant, fylte rolige felt, tekstknapper og én fylt knapp per skjerm. Ulempe: kort i kort kan bli mye kanter.',
      v: { bh: '52', sh: '44', br: '12', bf: '16', sf: '15', ib: '44 × 44', ch: '44', cr: '999', cp: '14', cf: '15', seg: '44', fh: '44', fr: '10', ff: '16', row: 'min 56', cardr: '16', cardp: '14', bodyf: '16', shr: '20', dr: '20', tab: '60', hdr: '56' } },
    { id: 'K2', name: 'Flat linje', idea: 'Ingen kort, bare tynne skillelinjer og felt med strek under. Veldig rolig og luftig. Ulempe: vanskeligere å se hvor en del slutter og hva som kan trykkes.',
      v: { bh: '48', sh: '44', br: '8', bf: '16', sf: '15', ib: '44 × 44', ch: '44', cr: '8', cp: '14', cf: '15', seg: '44', fh: '44', fr: '0 (strek 1, fokus 2)', ff: '16', row: 'min 52', cardr: '0 (bare topplinje)', cardp: '12 × 0', bodyf: '16', shr: '14', dr: '12', tab: '60', hdr: '56', secCol: 'ingen flate, kant og tekst primær' } },
    { id: 'K3', name: 'Stor og tydelig', idea: 'Store knapper, felt og rader for bruk med svette hender under trening. Ulempe: færre ting får plass, så du må bla mer.',
      v: { bh: '60', sh: '52', br: '16', bf: '18', sf: '15', ib: '56 × 56', ch: '52', cr: '999', cp: '18', cf: '17', seg: '54', fh: '56', fr: '14', ff: '18', row: 'min 68', cardr: '20', cardp: '18', bodyf: '17', shr: '28', dr: '28', tab: '72', hdr: '68' } },
    { id: 'K4', name: 'Kompakt', idea: 'Lave rader og mindre skrift, mest mulig på skjermen. Trykkflater er fortsatt minst 44. Ulempe: tettere og tyngre å lese i farten.',
      v: { bh: '44', sh: '44', br: '10', bf: '14', sf: '15', ib: '44 × 44', ch: '44', cr: '8', cp: '10', cf: '13', seg: '44', fh: '44', fr: '8', ff: '14', row: 'min 48', cardr: '12', cardp: '10', bodyf: '14', shr: '16', dr: '14', tab: '60', hdr: '48' } },
  ];
  const kitPhone = (cls, inner, mode, tall) => `<div class="cell"><div class="cellhead"><b>${mode === 'dark' ? 'Mørk' : 'Lys'}</b><span class="f14 mu">${tall ? 'alle deler' : 'eksempelskjerm'}</span></div><div class="${mode}"><div class="phone ${cls} ${tall ? 'tall' : ''}">${tall ? S.status() + S.body(inner) : inner}</div></div></div>`;
  const chooser = (id) => {
    let fav; try { fav = JSON.parse(localStorage.getItem('sf-fav') || '{}').stil; } catch (e) { fav = null; }
    return `<button class="fav ${fav === 'stil-' + id ? 'on' : ''}" data-view="stil" data-id="stil-${id}">${fav === 'stil-' + id ? 'Valgt' : 'Velg ' + id}</button>`;
  };
  const section = (k) => `<section class="kitsec" id="kit-${k.id}"><h3>${k.id} · ${k.name} ${k.id === 'K1' ? '<span class="tag rec">Anbefalt</span>' : ''} ${chooser(k.id)}</h3><p>${k.idea}</p><p><code>stil-${k.id}</code></p>
    <div class="kitgrid">${['dark', 'light'].map((m) => kitPhone('kit-' + k.id.toLowerCase(), sample(), m)).join('')}${['dark', 'light'].map((m) => kitPhone('kit-' + k.id.toLowerCase(), board(), m, true)).join('')}</div>${table(k.v)}</section>`;

  const glassCols = [['iPhone (iOS 26+) med glass', ''], ['Android: reserveløsning', 'android'], ['Redusert gjennomsiktighet', 'reduce']];
  const k5Sheet = () => sample() + S.sheet('<h5>Velg settype</h5>' + ['Normalt sett', 'Oppvarming', 'Dropsett'].map((t, i) => S.li({ title: t, trail: i === 0 ? I('check', 20, 'pr') : '' })).join(''));
  const k5Workout = () => S.screen({
    header: S.header('24:18', { left: S.ib('down'), right: S.btn('Fullfør', { size: 's' }) }),
    body: ['Benkpress', 'Skråbenk manualer', 'Kabelflyes'].map((n) => S.card(`<div class="row">${S.art()}<b class="grow">${n}</b>${S.ib('more', 'mu')}</div>` + S.sets([{ n: '1', prev: '60 × 8', kg: '60', reps: '8', done: true }, { n: '2', prev: '60 × 8', kg: '60', reps: '8' }]) + S.btn('+ Legg til sett', { kind: 'text', size: 's' }))).join(''),
    bar: S.restbar(),
  });
  const k5Row = (title, level, mode) => `<h4 style="margin:12px 0 8px">${title} · ${mode === 'dark' ? 'mørk' : 'lys'}</h4><div class="kitgrid">${glassCols.map(([name, c]) =>
    [['eksempel', sample()], ['økt', k5Workout()], ['ark', k5Sheet()]].map(([what, html]) => `<div class="cell"><div class="cellhead"><b>${name}</b><span class="f13 mu">${what}</span></div><div class="${mode}"><div class="phone glass ${level} ${c}">${html}</div></div></div>`).join('')).join('')}</div>`;
  const k5 = () => `<section class="kitsec" id="kit-K5"><h3>K5 · Liquid Glass <span class="tag gl">iOS 26+</span> ${chooser('K5')}</h3>
    <p>Ekte Liquid Glass (<code>expo-glass-effect</code>) finnes bare på iPhone med iOS 26 eller nyere. Android, som er viktigst for deg, får en vanlig flate. Bildene her er en etterligning med CSS, ikke det ekte materialet. Bla sidelengs: glass, Android-reserve og redusert gjennomsiktighet, hver med tre skjermer.</p>
    <p><b>Nivå A (anbefalt hvis du vil ha glass):</b> glass bare på det som flyter: overskrift, fanelinje, hviletimer, bunnark, menyer og flytende knapper. <b>Nivå B:</b> glass på alt, også kort og felt. Nivå B anbefales ikke: på svart bakgrunn er det nesten ingenting å bryte lyset i, så kortene blir bare grå og utydelige, tekst i felt får dårligere kontrast, og mye uskarphet koster batteri.</p>
    ${k5Row('Nivå A: bare det som flyter', '', 'dark')}${k5Row('Nivå B: glass på alt', 'glass-all', 'dark')}${k5Row('Nivå A: bare det som flyter', '', 'light')}${k5Row('Nivå B: glass på alt', 'glass-all', 'light')}
    <div class="kitgrid">${['dark', 'light'].map((m) => kitPhone('glass', board(), m, true)).join('')}</div>
    ${table({ bh: '52', sh: '44', br: '999', bf: '16', sf: '15', ib: '44 × 44', ch: '44', cr: '999', cp: '14', cf: '15', seg: '44', fh: '44', fr: '14', ff: '16', row: 'min 56', cardr: '22', cardp: '14', bodyf: '16', shr: '30 (8 fra kantene)', dr: '28', tab: '62, flytende', tabr: '34', hdr: '54, flytende', hdrr: '28' })}
    <table class="spec"><tr><th>Glassflate</th><th>Mørk</th><th>Lys</th></tr>
    <tr><td>iPhone (CSS-etterligning)</td><td>rgba(30,33,40,.55), uskarphet 22, metning 180 %, kant rgba(255,255,255,.16), lys kant øverst .22</td><td>rgba(255,255,255,.58), kant rgba(255,255,255,.9), skygge 0 8 28 .16</td></tr>
    <tr><td>Android-reserve</td><td>rgba(22,24,29,.94), kant rgba(255,255,255,.14), ingen uskarphet</td><td>rgba(255,255,255,.95), kant #D3D7DD</td></tr>
    <tr><td>Redusert gjennomsiktighet</td><td>#1A1C20, kant #26292E</td><td>#ECEEF0, kant #DFE2E6</td></tr></table></section>`;

  SF.kitPage = () => `<h2>Stilpakker K1–K5</h2><div class="src">Anbefaling: <b>K1 Rolig kort</b>. Den bygger på øktskjermen du allerede liker, virker likt på Android og iPhone, og krever minst ny kode. Glass (K5 nivå A) kan legges på toppen for iPhone senere.</div>
    <div class="tools">${['K1', 'K2', 'K3', 'K4', 'K5'].map((k) => `<button onclick="document.getElementById('kit-${k}').scrollIntoView()">${k}</button>`).join('')}</div>${K.map(section).join('')}${k5()}`;
})();
