/* Statistics, calendar and body weight. All sample data is invented. */
(function () {
  const S = SF, I = SF.icon;
  const V = (o) => S.view(Object.assign({ area: 'stats' }, o));
  const back = () => S.btn('Tilbake', { kind: 'text', size: 's' });
  const h = (t, right) => S.header(t, { left: back(), right });
  const hi = (t, right) => S.header(t, { left: 'back', right });
  const scr = (header, body, o = {}) => S.screen(Object.assign({ header, body, bodyClass: 'py8' }, o));
  const title = (t, extra = '') => `<div class="row between"><b>${t}</b>${extra}</div>`;

  /* ---------- Statistics ---------- */
  const EX = [
    ['Benkpress', '82,5 kg × 5', '1RM ≈ 96 kg', 'Bryst', [70, 72, 75, 75, 80, 82]],
    ['Knebøy', '110 kg × 5', '1RM ≈ 128 kg', 'Lår', [95, 100, 100, 105, 107, 110]],
    ['Markebløft', '130 kg × 3', '1RM ≈ 143 kg', 'Rygg', [110, 115, 120, 125, 125, 130]],
    ['Nedtrekk', '65 kg × 10', '1RM ≈ 87 kg', 'Lats', [55, 57, 60, 60, 62, 65]],
    ['Skulderpress', '26 kg × 8', '1RM ≈ 33 kg', 'Skuldre', [20, 22, 22, 24, 24, 26]],
  ];
  const exList = (n = 5) => S.list(EX.slice(0, n).map((e) => ({ title: e[0], sub: `Tyngste ${e[1]} · ${e[2]}`, trail: S.spark(e[4]), chev: true })));
  const period = (l = '3 mnd ▾') => `<div class="row">${S.btn(l, { kind: 'outline', size: 's' })}</div>`;
  const VOL = [8200, 9100, 7600, 9800, 10400, 9600, 11200, 10800], WK = ['39', '41', '43', '45', '47', '49', '50', '51'];
  const metricSeg = () => S.seg(['Volum', 'Sett', 'Tid', 'Økter'], 0);
  const trend = () => S.card(title('Utvikling') + metricSeg() + S.barchart(VOL, WK));
  const radar = (s = 220) => {
    const lab = ['Bryst', 'Rygg', 'Bein', 'Kjerne', 'Armer', 'Skuldre'];
    const pt = (i, r) => { const a = (Math.PI / 3) * i - Math.PI / 2; return [130 + Math.cos(a) * r, 100 + Math.sin(a) * r]; };
    const poly = (v, st, fill) => `<polygon points="${v.map((r, i) => pt(i, r).join(',')).join(' ')}" stroke="${st}" fill="${fill}" stroke-width="2"/>`;
    return `<svg width="${s}" viewBox="0 0 260 200" style="align-self:center">${[25, 50, 75].map((r) => poly(Array(6).fill(r), 'var(--bd)', 'none')).join('')}${poly([55, 45, 60, 25, 35, 40], 'var(--mu)', 'none')}${poly([65, 70, 50, 30, 45, 40], 'var(--pr)', 'var(--prs)')}${lab.map((l, i) => { const [x, y] = pt(i, 90); return `<text x="${x}" y="${y + 3}" font-size="11" fill="var(--mu)" text-anchor="middle">${l}</text>`; }).join('')}</svg>`;
  };
  const ratios = () => S.metrics([['54 %', 'Overkropp'], ['46 %', 'Underkropp'], ['52 %', 'Press'], ['48 %', 'Trekk']]);
  const balance = () => S.card(title('Muskelbalanse') + radar() + `<div class="row jc g16 f12 mu"><span class="pr">● Valgt periode</span><span>● Forrige periode</span></div>` + ratios());
  const heatSeg = () => S.seg(['7 dager', '30 dager', '3 mnd'], 1);
  const heat = (w = 220) => title('Muskel-heatmap') + heatSeg() + S.muscles({ chest: 5, back: 4, shoulders: 3, quads: 4, biceps: 2, triceps: 3, glutes: 2, abs: 1 }, w) + `<div class="f13 mu">Mest trent: Bryst, Rygg, Lår<br>Lite trent: Legger, Mage<br>Primær = 1 · Sekundær = 0,5 sett (uten oppvarming)</div>`;
  const records = () => `<div class="sec">Siste rekorder</div><div class="row" style="overflow-x:auto;scrollbar-width:none">${[['Benkpress', '82,5 kg × 5', 'Tyngste'], ['Knebøy', '128 kg', 'Est. 1RM'], ['Nedtrekk', '10 reps', 'Flest reps']].map((r) => S.card(`<div class="f12 mu">${r[2]}</div><b class="f15">${r[1]}</b><div class="f13 ell">${r[0]}</div>`, 'grow', 'padding:10px;gap:2px;min-width:120px')).join('')}</div>`;
  const sortChips = () => `<div class="row" style="overflow-x:auto;scrollbar-width:none">${['Sist trent', 'Flest økter', 'Høyest 1RM', 'A–Å'].map((t, i) => S.chip(t, { on: i === 0 })).join('')}</div>`;
  const muscleChips = () => `<div class="row" style="overflow-x:auto;scrollbar-width:none">${['Alle muskler', 'Bryst', 'Lats', 'Lår', 'Skuldre'].map((t, i) => S.chip(t, { on: i === 0 })).join('')}</div>`;
  const controls = () => S.search('Søk i øvelser') + sortChips() + muscleChips();
  const summary = () => S.card(S.metrics([['34', 'Økter', true], ['412 t', 'Volum, tonn'], ['31 t', 'Tid']]));
  V({
    id: 'statistikk', title: 'Statistikk', source: 'modules/stats/StatsScreen.tsx',
    now: () => scr(h('Statistikk'), period() + trend() + balance() + S.card(heat()) + '<b>Øvelser</b>' + records() + controls() + exList()),
    rec: 2, why: 'Øvelseslisten, som du oftest skal bruke, er ett trykk unna, og ingen graf er fjernet.',
    variants: [
      { name: 'Samlet periode', note: 'Som i dag, men periode og nøkkeltall står øverst. Ulempe: fortsatt lang side før øvelsene.',
        html: () => scr(hi('Statistikk'), S.seg(['1 mnd', '3 mnd', '6 mnd', '1 år', 'Mer ▾'], 1) + summary() + trend() + balance() + S.card(heat()) + '<b>Øvelser</b>' + records() + controls() + exList()) },
      { name: 'To faner', note: '«Oversikt» har grafene, «Øvelser» har listen. Ulempe: ett ekstra trykk for å se grafene.',
        html: () => scr(hi('Statistikk'), S.tabs(['Øvelser', 'Oversikt'], 0) + records() + S.search('Søk i øvelser') + `<div class="row">${S.chip('Sist trent', { down: true })}${S.chip('Alle muskler', { down: true })}</div>` + exList()) },
      { name: 'Svært enkel', note: 'Tre store tall, én graf og inngang til resten. Ulempe: balanse og heatmap ligger ett trykk inn.',
        html: () => scr(hi('Statistikk', S.btn('3 mnd ▾', { kind: 'text', size: 's' })), S.metrics([['34', 'Økter'], ['412 t', 'Volum'], ['187', 'Sett i uka']]) + S.barchart(VOL, WK) + metricSeg() + S.list([{ title: 'Øvelser', sub: '23 øvelser med rekorder', chev: true }, { title: 'Muskelbalanse', sub: 'Press 52 % · Trekk 48 %', chev: true }, { title: 'Muskel-heatmap', sub: 'Mest trent: Bryst', chev: true }])) },
      { name: 'Glass', glass: 'glass', note: 'Som i dag med flytende glass-overskrift og periodeknapp. Ulempe: ekte glass bare på iPhone, og tall under glasset blir utydelige.',
        html: () => scr(hi('Statistikk', S.btn('3 mnd ▾', { kind: 'text', size: 's' })), trend() + records() + controls() + exList() + balance() + S.card(heat())) },
      { name: 'Kompakt', note: 'Heatmap og balanse side om side, tette rader. Ulempe: liten skrift og små figurer.',
        html: () => scr(hi('Statistikk'), `<div class="row between">${period()}<span class="f13 mu">34 økter · 412 tonn</span></div>` + S.card(metricSeg() + S.barchart(VOL, WK, 326, 90), '', 'padding:8px') + `<div class="row top">${S.card('<b class="f13">Balanse</b>' + radar(150) + '<div class="f12 mu c">Press 52 · Trekk 48</div>', 'grow', 'padding:6px;min-height:200px')}${S.card('<b class="f13">Heatmap · 30 d</b>' + S.muscles({ chest: 5, back: 4, quads: 4, shoulders: 3, abs: 1 }, 140), 'grow', 'padding:6px;min-height:200px')}</div>` + S.search('Søk i øvelser') + `<div class="row">${S.chip('Sist trent', { down: true })}${S.chip('Alle muskler', { down: true })}</div>` + S.list(EX.map((e) => ({ title: e[0], val: e[1], cls: 'tight', chev: true })))) },
    ],
  });

  /* ---------- Empty ---------- */
  const emptyMsg = 'Når du fullfører økter, dukker øvelsene og rekordene opp her.';
  V({
    id: 'statistikk-tom', title: 'Statistikk uten øvelser', source: 'modules/stats/StatsScreen.tsx',
    now: () => scr(h('Statistikk'), period() + S.card(title('Utvikling') + metricSeg() + '<div class="mu f14">Grafen trenger minst to punkter.</div>') + S.empty('chart', 'Ingen øvelser ennå', emptyMsg, 'Start din første økt')),
    rec: 2, why: 'Tomme grafer gir ingen informasjon, så bare forklaringen og veien videre vises.',
    variants: [
      { name: 'Midtstilt', note: 'Kort midt på siden. Ulempe: periodevalget er borte til det finnes data.',
        html: () => scr(hi('Statistikk'), S.empty('chart', 'Ingen øvelser ennå', emptyMsg, 'Start din første økt'), { bodyClass: 'center py8' }) },
      { name: 'Knapp nederst', note: 'Ren tekst, stor knapp ved tommelen. Ulempe: ser litt tomt ut.',
        html: () => scr(hi('Statistikk'), `<div class="col c" style="align-items:center">${I('chart', 40, 'mu')}<b class="f18">Ingen øvelser ennå</b><p class="mu lh">${emptyMsg}</p></div>`, { bodyClass: 'center py8', foot: S.btn('Start din første økt', { block: true, size: 'l' }) }) },
      { name: 'Forhåndsvisning', note: 'Viser hva som kommer, med grå graf. Ulempe: kan forveksles med ekte tall.',
        html: () => scr(hi('Statistikk'), S.card(title('Utvikling', S.pill('Eksempel')) + `<div style="opacity:.3">${S.barchart(VOL, WK)}</div>`) + `<p class="mu lh c">${emptyMsg}</p>` + S.btn('Start din første økt', { block: true })) },
      { name: 'Import også', note: 'Tilbyr å hente gamle økter fra Hevy. Ulempe: en ny snarvei som ikke finnes her i dag.',
        html: () => scr(hi('Statistikk'), S.empty('chart', 'Ingen øvelser ennå', emptyMsg, 'Start din første økt') + S.list([{ title: 'Importer økter fra Hevy', lead: I('upload', 20), chev: true }])) },
      { name: 'Kompakt', note: 'Én linje og en liten knapp. Ulempe: lett å overse.',
        html: () => scr(hi('Statistikk'), S.card(`<div class="row"><div class="grow"><b>Ingen øvelser ennå</b><div class="mu f13">${emptyMsg}</div></div></div>${S.btn('Start din første økt', { kind: 'text', size: 's' })}`)) },
    ],
  });

  /* ---------- One exercise ---------- */
  const PTS = [86, 88, 87, 90, 92, 91, 94, 96];
  const tiles = () => `<div class="row">${[['82,5 kg × 5', 'Tyngste løft'], ['96 kg', 'Beste est. 1RM'], ['28', 'Økter']].map(([v, l]) => S.card(`<b class="f16">${v}</b><div class="f12 mu">${l}</div>`, 'grow c', 'padding:10px 4px;gap:2px;min-height:78px;justify-content:center')).join('')}</div>`;
  const metric2 = () => S.seg(['Estimert 1RM', 'Tyngste vekt'], 0), per = () => S.seg(['3 mnd', '1 år', 'Alt'], 0);
  const callout = () => `<div class="row between"><span>${S.pill('96 kg · 21. des.', 'pr')}</span><span class="f12 mu">Trykk på grafen for å se verdi</span></div>`;
  const chartCard = (ht = 170) => S.card(metric2() + callout() + S.line(PTS, 326, ht) + per());
  V({
    id: 'ovelse-statistikk', title: 'Statistikk for en øvelse', source: 'modules/stats/ExerciseStatsScreen.tsx',
    info: 'kroppsvektøvelser har i tillegg en linje som forklarer 1RM',
    now: () => scr(h('Benkpress'), tiles() + chartCard()),
    rec: 3, why: 'Grafen er det du kommer for, og får størst plass uten at noe forsvinner.',
    variants: [
      { name: 'Som i dag, ryddet', note: 'Ett felles kort for tallene. Ulempe: nesten ingen endring.',
        html: () => scr(hi('Benkpress'), S.card(S.metrics([['82,5 × 5', 'Tyngste løft'], ['96 kg', 'Beste est. 1RM'], ['28', 'Økter']])) + chartCard()) },
      { name: 'Bare grafen', note: 'Ett stort tall og grafen uten kort. Ulempe: tyngste løft og antall økter står i liten skrift.',
        html: () => scr(hi('Benkpress'), `<div><div class="f48 b num">96 kg</div><div class="mu">Beste est. 1RM · tyngste 82,5 kg × 5 · 28 økter</div></div>` + S.line(PTS, 358, 230) + callout() + metric2() + per()) },
      { name: 'Graf først', note: 'Stor graf øverst, tallene som liste under. Ulempe: du må se ned for rekordene.',
        html: () => scr(hi('Benkpress'), chartCard(220) + S.list([{ title: 'Tyngste løft', val: '82,5 kg × 5' }, { title: 'Beste est. 1RM', val: '96 kg' }, { title: 'Økter', val: '28' }])) },
      { name: 'Store flater', note: 'Store valgknapper nederst, i tommelhøyde. Ulempe: grafen blir lavere.',
        html: () => scr(hi('Benkpress'), tiles() + callout() + S.line(PTS, 358, 200), { foot: `<div class="row">${S.btn('Estimert 1RM', { kind: 'secondary', size: 'l', style: 'flex:1' })}${S.btn('Tyngste vekt', { kind: 'neutral', size: 'l', style: 'flex:1' })}</div><div class="row">${['3 mnd', '1 år', 'Alt'].map((t, i) => S.btn(t, { kind: i ? 'neutral' : 'secondary', style: 'flex:1' })).join('')}</div>` }) },
      { name: 'Kompakt med logg', note: 'Lav graf og de siste øktene under. Ulempe: øktlisten er ny på denne siden.',
        html: () => scr(hi('Benkpress'), S.metrics([['82,5 × 5', 'Tyngste løft'], ['96 kg', 'Beste est. 1RM'], ['28', 'Økter']]) + chartCard(120) + '<div class="sec">Siste økter</div>' + S.list([['21. des.', '80 × 6'], ['18. des.', '82,5 × 5'], ['14. des.', '77,5 × 8'], ['11. des.', '80 × 5']].map(([a, b]) => ({ title: a, val: b + ' kg', cls: 'tight', chev: true })))) },
    ],
  });

  /* ---------- Period picker ---------- */
  const under = () => scr(h('Statistikk'), period() + trend() + balance());
  const OPT = ['1 mnd', '3 mnd', '6 mnd', '1 år', 'Livstid', 'Egendefinert'];
  const dates = () => `<div class="row">${S.field({ label: 'Fra', value: '1. okt. 2026', cls: '' }).replace('<div>', '<div class="grow">')}${S.field({ label: 'Til', value: '26. des. 2026' }).replace('<div>', '<div class="grow">')}</div>`;
  const grid = (cols, size) => `<div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:8px">${OPT.map((o, i) => S.btn((i === 1 ? '✓ ' : '') + o, { kind: i === 1 ? 'secondary' : 'neutral', size: size || 's' })).join('')}</div>`;
  V({
    id: 'periodevelger', title: 'Velg periode', source: 'modules/stats/PeriodPicker.tsx',
    now: () => under() + S.sheet('<h5>Velg periode</h5>' + grid(2) + dates() + S.btn('Bruk periode', { block: true })),
    rec: 3, why: 'Ferdige perioder velges med ett trykk, og datofeltene vises bare når du trenger dem.',
    variants: [
      { name: 'Tre i bredden', note: 'Lavere ark, ellers som i dag. Ulempe: smalere knapper.',
        html: () => under() + S.sheet('<h5>Velg periode</h5>' + grid(3) + dates() + S.btn('Bruk periode', { block: true })) },
      { name: 'Enkel liste', note: 'Ett valg per rad. Ulempe: høyt ark.',
        html: () => under() + S.sheet('<h5>Velg periode</h5><div>' + OPT.map((o, i) => S.li({ title: o, cls: 'tight', trail: i === 1 ? I('check', 20, 'pr') : '', chev: i === 5 })).join('') + '</div>') },
      { name: 'Liten meny', note: 'Meny rett under knappen; «Egendefinert» åpner datoer. Ulempe: menyen ligger høyt for tommelen.',
        html: () => under() + S.menu(OPT.map((o, i) => ({ title: o, icon: i === 1 ? 'check' : i === 5 ? 'calendar' : 'minus' })), 'left:16px;top:130px') },
      { name: 'Store knapper', note: 'Store mål og stor hovedknapp. Ulempe: dekker det meste av skjermen.',
        html: () => under() + S.sheet('<h5>Velg periode</h5>' + grid(2, 'l') + dates() + S.btn('Bruk periode', { block: true, size: 'l' })) },
      { name: 'Kompakt rad', note: 'Periodene i én segmentrad på selve siden, uten ark. Ulempe: korte navn og lite plass.',
        html: () => scr(h('Statistikk'), S.seg(['1 mnd', '3 mnd', '6 mnd', '1 år', 'Alt', I('calendar', 16)], 5) + S.card(dates() + S.btn('Bruk periode', { kind: 'secondary', size: 's', block: true })) + trend()) },
    ],
  });

  /* ---------- Day calendar ---------- */
  const DAYS = [2, 4, 7, 9, 11, 14, 16, 18, 21, 23];
  const calHead = (t = 'Desember 2026 ▾') => `<div class="row between">${S.ib('back')}<b>${t}</b>${S.ib('right')}</div>`;
  const dayTitle = () => `<div class="row">${S.btn('‹ Tilbake', { kind: 'text', size: 's' })}<b class="grow c" style="padding-right:70px">Velg fra-dato</b></div>`;
  const dots = () => S.month(DAYS, 26, 1).replace(/<span class="t ([^"]*)">(\d+)<\/span>/g, '<span class="$1">$2<i style="position:absolute;bottom:5px;width:5px;height:5px;border-radius:50%;background:var(--pr)"></i></span>');
  const months = () => `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">${['Jan', 'Feb', 'Mar', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Des'].map((m, i) => S.card(`<b class="f14">${m}</b><div class="f12 mu">${i > 5 ? 8 + (i % 4) + ' økter' : '–'}</div>`, i === 11 ? 'sel c' : 'c', 'padding:8px;gap:2px')).join('')}</div>`;
  const inSheet = (html) => under() + S.sheet(html);
  V({
    id: 'dagkalender', title: 'Velg dato', source: 'modules/stats/DayCalendar.tsx', info: 'vist fra periodevelgeren; brukes også på kroppsvekt',
    now: () => inSheet(dayTitle() + calHead() + dots()),
    rec: 3, why: '«I dag» og forrige uke dekker det meste, uten å miste hele kalenderen.',
    variants: [
      { name: 'Fylte treningsdager', note: 'Treningsdager er fylt i stedet for prikk. Ulempe: valgt dag må skilles med ring.',
        html: () => inSheet(dayTitle() + calHead() + S.month(DAYS, 26)) },
      { name: 'Måned og år først', note: 'Trykk tittelen for månedsrutenett med antall økter (finnes i dag). Vist åpent her. Ulempe: ett steg til før dagen.',
        html: () => inSheet(dayTitle() + calHead('2026 ▴') + months()) },
      { name: 'Snarveier', note: 'Kalender med «I dag», «I går» og «For en uke siden». Ulempe: tre nye knapper.',
        html: () => inSheet(dayTitle() + `<div class="row">${S.chip('I dag', { on: true })}${S.chip('I går')}${S.chip('For en uke siden')}</div>` + calHead() + dots()) },
      { name: 'Store dager', note: 'Høyere dagruter og store piler. Ulempe: arket fyller nesten hele skjermen.',
        html: () => inSheet(dayTitle() + `<div class="row between">${S.ib('back', 'fill big')}<b class="f18">Desember 2026 ▾</b>${S.ib('right', 'fill big')}</div>` + dots().replace('class="cal"', 'class="cal" style="grid-auto-rows:56px"')) },
      { name: 'Liten boks', note: 'Kalenderen i en boks midt på skjermen. Ulempe: smalere ruter enn i arket.',
        html: () => under() + `<div class="backdrop mid"><div class="dlg" style="max-width:356px;padding:10px"><b class="c">Velg fra-dato</b>${calHead()}${dots()}${S.btn('Tilbake', { kind: 'text', size: 's' })}</div></div>` },
    ],
  });

  /* ---------- Calendar screen ---------- */
  const zoom = (i) => S.seg(['Måned', 'År', 'Flere'], i);
  const calTop = () => S.header('Kalender', { left: 'back' });
  const nav = (t, sub) => `<div class="row between">${S.ib('back')}<div class="c"><b class="f18">${t}</b><div class="f13 mu">${sub}</div></div>${S.ib('right')}</div>`;
  const tiles4 = (items) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${items.map(([v, l, a]) => S.card(`<b class="f20 ${a ? 'pr' : ''}">${v}</b><div class="f12 mu">${l}</div>`, '', 'padding:10px;gap:2px')).join('')}</div>`;
  const MST = [['10', 'Økter denne mnd', true], ['9t 40m', 'Total tid'], ['98 t', 'Volum'], ['58 min', 'Snitt per økt']];
  const YST = [['118', 'Økter i 2026', true], ['112t', 'Total tid'], ['2,3 / uke', 'Snitt per uke'], ['14 uker', 'Beste serie']];
  const AST = [['203', 'Økter totalt', true], ['2025', 'Mest aktive år'], ['6 uker', 'Nåværende serie'], ['14 uker', 'Beste serie']];
  const work = () => S.card(`<div class="row"><div class="grow"><b>Push</b><div class="f13 mu">onsdag 23. desember · 58 min · 9 840 kg · 16 sett</div></div>${S.ib('trash', 'mu')}</div><div class="f14">4 × Benkpress<br>3 × Skulderpress<br>3 × Kabelflyes</div>`);
  const monthCal = () => S.month(DAYS, 23).replace(/class="(t [^"]*|[^"t]*today)"/g, 'class="$1" style="border-radius:50%;width:40px;height:40px;justify-self:center"');
  V({
    id: 'kalender-maned', title: 'Kalender, måned', source: 'modules/profile/CalendarScreen.tsx', info: 'en dag er trykket, så økten vises under',
    now: () => scr(calTop(), zoom(0) + nav('Desember 2026', '10 økter · 9t 40m') + monthCal() + work() + S.btn('Vis nøkkeltall', { kind: 'text', size: 's' }) + tiles4(MST)),
    rec: 1, why: 'Kalenderen står stille og økten legger seg under, så ingenting hopper.',
    variants: [
      { name: 'Tall i én rad', note: 'Nøkkeltallene står fast over kalenderen. Ulempe: små etiketter.',
        html: () => scr(calTop(), zoom(0) + S.card(S.metrics([['10', 'Økter', true], ['9t 40m', 'Total tid'], ['98 t', 'Volum'], ['58 min', 'Snitt']])) + nav('Desember 2026', '10 økter · 9t 40m') + monthCal() + work()) },
      { name: 'Bare kalender', note: 'Kalenderen alene; økt og tall kommer i bunnark når du trykker. Ulempe: tallene er skjult.',
        html: () => scr(calTop(), nav('Desember 2026', '10 økter · 9t 40m') + monthCal() + '<div class="sp"></div>', { foot: zoom(0) + S.btn('Vis nøkkeltall', { kind: 'text', size: 's' }) }) },
      { name: 'Økt i bunnark', note: 'Valgt dag åpner arket over kalenderen. Ulempe: må lukkes før neste dag.',
        html: () => scr(calTop(), zoom(0) + nav('Desember 2026', '10 økter · 9t 40m') + monthCal() + tiles4(MST)) + S.sheet('<h5>Onsdag 23. desember</h5>' + work()) },
      { name: 'Store dager', note: 'Høye dagruter og stor zoomvelger nederst. Ulempe: tallene må blas til.',
        html: () => scr(calTop(), nav('Desember 2026', '10 økter · 9t 40m') + monthCal().replace('class="cal"', 'class="cal" style="grid-auto-rows:60px;align-items:center"') + work() + tiles4(MST), { foot: zoom(0) }) },
      { name: 'Kompakt', note: 'Alt på én skjerm med korte rader. Ulempe: tett.',
        html: () => scr(S.header('Kalender', { left: 'back', right: '' }), zoom(0) + nav('Desember 2026', '10 økter · 9t 40m') + monthCal() + S.list([{ title: 'Push', sub: '23. des. · 58 min · 16 sett', chev: true, trail: S.ib('trash', 'mu') }]) + S.card(S.metrics([['10', 'Økter', true], ['9t 40m', 'Tid'], ['98 t', 'Volum'], ['58 min', 'Snitt']]), '', 'padding:8px')) },
    ],
  });
  // Mini month of dots; seed gives a stable invented pattern.
  const mini = (seed, size = 9) => `<div style="display:grid;grid-template-columns:repeat(7,${size}px);gap:3px">${Array.from({ length: 35 }, (_, i) => `<i style="width:${size}px;height:${size}px;border-radius:50%;background:${(i * 7 + seed * 3) % 9 < 3 ? 'var(--pr)' : 'var(--map)'};opacity:${(i * 7 + seed * 3) % 9 < 3 ? 1 : 0.45}"></i>`).join('')}</div>`;
  const MN = ['Januar', 'Februar', 'Mars', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Desember'];
  const yearGrid = (cols, size, count) => `<div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:${cols > 3 ? 6 : 8}px">${MN.map((m, i) => S.card(`<b class="f12">${count ? m.slice(0, 3) + ' · ' + (8 + (i % 4)) : m}</b>${mini(i, size)}`, '', 'padding:6px;gap:4px;align-items:center')).join('')}</div>`;
  const yn = () => nav('2026', 'Trykk på en måned for å zoome inn');
  const yBars = () => S.barchart([8, 9, 10, 11, 8, 9, 10, 11, 8, 9, 10, 11], MN.map((m) => m[0]));
  V({
    id: 'kalender-ar', title: 'Kalender, år', source: 'modules/profile/CalendarYearView.tsx',
    now: () => scr(calTop(), zoom(1) + yn() + yearGrid(3, 9) + tiles4(YST)),
    rec: 2, why: 'Antall økter per måned gir svaret uten at du må telle prikker.',
    variants: [
      { name: 'Tall øverst', note: 'Nøkkeltallene står før månedene. Ulempe: månedene flyttes litt ned.',
        html: () => scr(calTop(), zoom(1) + S.card(S.metrics([['118', 'Økter', true], ['112t', 'Tid'], ['2,3', 'Per uke'], ['14 u', 'Beste serie']])) + yn() + yearGrid(3, 9)) },
      { name: 'Med antall', note: 'Hver måned viser antall økter. Ulempe: korte månedsnavn.',
        html: () => scr(calTop(), zoom(1) + yn() + yearGrid(3, 9, true) + tiles4(YST)) },
      { name: 'Søyler', note: 'Én søyle per måned, trykk for å zoome. Ulempe: du ser ikke hvilke dager.',
        html: () => scr(calTop(), zoom(1) + yn() + S.card(yBars()) + tiles4(YST)) },
      { name: 'Store måneder', note: 'To i bredden, lette å treffe. Ulempe: mye blaing.',
        html: () => scr(calTop(), yn() + yearGrid(2, 14) + tiles4(YST), { foot: zoom(1) }) },
      { name: 'Hele året synlig', note: 'Fire i bredden; alt på én skjerm. Ulempe: bitte små prikker.',
        html: () => scr(calTop(), zoom(1) + yn() + yearGrid(4, 8, true) + S.card(S.metrics([['118', 'Økter', true], ['112t', 'Tid'], ['2,3', 'Per uke'], ['14 u', 'Beste']]))) },
    ],
  });
  const weeks = (seed, cols = 53, size = 4.6) => `<svg width="100%" viewBox="0 0 ${cols * 6} 42">${Array.from({ length: cols * 7 }, (_, i) => { const on = (i * 13 + seed * 5) % 11 < 3; return `<circle cx="${Math.floor(i / 7) * 6 + 3}" cy="${(i % 7) * 6 + 3}" r="${size / 2}" fill="${on ? 'var(--pr)' : 'var(--map)'}" opacity="${on ? 1 : 0.4}"/>`; }).join('')}</svg>`;
  const YEARS = [[2026, 118], [2025, 61], [2024, 24]];
  const yblock = ([y, n], i) => S.card(`<div class="row between"><b>${y}</b><span class="f13 mu">${n} økter</span></div><div class="row between f12 mu">${'JFMAMJJASOND'.split('').map((c) => `<span>${c}</span>`).join('')}</div>${weeks(i)}`);
  V({
    id: 'kalender-flere', title: 'Kalender, flere år', source: 'modules/profile/CalendarMultiYearView.tsx',
    now: () => scr(calTop(), zoom(2) + YEARS.map(yblock).join('') + tiles4(AST)),
    rec: 1, why: 'Prikkene er det fine her, og tallene øverst gir sammenhengen med en gang.',
    variants: [
      { name: 'Tall øverst', note: 'Som i dag, med nøkkeltall først. Ulempe: ett år mindre synlig.',
        html: () => scr(calTop(), zoom(2) + S.card(S.metrics([['203', 'Økter', true], ['2025', 'Beste år'], ['6 u', 'Serie'], ['14 u', 'Beste serie']])) + YEARS.map(yblock).join('')) },
      { name: 'Bare årslinjer', note: 'Ett tall per år med søyle. Ulempe: dagprikkene forsvinner herfra (finnes i År).',
        html: () => scr(calTop(), zoom(2) + S.list(YEARS.map(([y, n]) => ({ title: String(y), sub: `<div class="prog" style="width:200px"><i style="width:${n / 1.3}%"></i></div>`, val: n + ' økter', chev: true }))) + tiles4(AST)) },
      { name: 'Søyler per år', note: 'Sammenligner år med søyler over prikkene. Ulempe: gjentar samme informasjon.',
        html: () => scr(calTop(), zoom(2) + S.card(S.barchart([24, 61, 118], ['2024', '2025', '2026'])) + YEARS.map(yblock).join('') + tiles4(AST)) },
      { name: 'Store årskort', note: 'Halvår i hver linje gir dobbelt så store prikker. Ulempe: mye blaing.',
        html: () => scr(calTop(), YEARS.map(([y, n], i) => S.card(`<div class="row between"><b class="f18">${y}</b><span class="mu">${n} økter</span></div>${weeks(i, 27)}${weeks(i + 3, 26)}`)).join('') + tiles4(AST), { foot: zoom(2) }) },
      { name: 'Tett', note: 'Uten kort, alt på én skjerm. Ulempe: svakere skille mellom årene.',
        html: () => scr(calTop(), zoom(2) + YEARS.map(([y, n], i) => `<div class="col g4"><div class="row between f13"><b>${y}</b><span class="mu">${n} økter</span></div>${weeks(i)}</div>`).join('<div class="hr"></div>') + tiles4(AST)) },
    ],
  });

  /* ---------- Body weight ---------- */
  const KG = [84.2, 83.9, 84.1, 83.4, 83.0, 83.2, 82.6, 82.4];
  const inputRow = () => `<div class="row" style="align-items:flex-end">${S.field({ label: 'Vekt (kg)', placeholder: '82,4', cls: 'num' }).replace('<div>', '<div style="width:96px">')}${S.field({ label: 'Dato', value: '26. des. 2026' }).replace('<div>', '<div class="grow">')}${S.btn('Lagre', { size: 's' })}</div>`;
  const m1 = () => S.metrics([['82,4 kg', 'Siste', true], ['−1,8 kg', 'Endring'], ['24', 'Målinger']]);
  const m2 = () => S.metrics([['82,7 kg', '7-dagers snitt'], ['−0,3 kg', 'Per uke, siste 4 uker']]);
  const wchart = (ht = 130) => `<b>Utvikling</b><div class="row g12 f12 mu"><span class="pr">● Målt</span><span>● 7-dagers snitt</span></div>${S.line(KG, 326, ht)}`;
  const WE = [['26. des. 2026', '82,4'], ['23. des. 2026', '82,6'], ['20. des. 2026', '83,2'], ['16. des. 2026', '83,0'], ['12. des. 2026', '83,4']];
  const entries = (n = 5) => S.list(WE.slice(0, n).map(([d, v]) => ({ title: v + ' kg', sub: d, trail: S.ib('trash', 'dg', 18) })));
  const other = () => S.card(`<div class="f14 mu">Du har importert fettprosent eller kroppsmål for 34 dager.</div>${S.btn('Slett fettprosent og kroppsmål', { kind: 'dtext', size: 's' })}`);
  const bwh = () => S.header('Kroppsvekt', { left: 'back' });
  const bwNow = () => scr(bwh(), inputRow() + S.card(m1()) + S.card(m2()) + S.card(wchart()) + '<b>Målinger</b>' + entries() + other());
  V({
    id: 'kroppsvekt', title: 'Kroppsvekt', source: 'modules/profile/BodyWeightScreen.tsx',
    now: bwNow,
    rec: 4, why: 'Å logge vekten er det du gjør oftest, og her er felt og knapp store og nær tommelen.',
    variants: [
      { name: 'Ett tallkort', note: 'Alle fem tallene i ett kort. Ulempe: tett med tall.',
        html: () => scr(bwh(), S.card(inputRow()) + S.card(m1() + '<div class="hr"></div>' + m2()) + S.card(wchart()) + '<b>Målinger</b>' + entries() + other()) },
      { name: 'Svært enkel', note: 'Stort tall, graf, «Logg vekt». Ulempe: logging krever ett trykk ekstra.',
        html: () => scr(bwh(), `<div class="c"><div class="f48 b">82,4 kg</div><div class="mu">snitt 82,7 · −0,3 kg per uke · endring −1,8 kg</div></div>` + S.line(KG, 358, 200) + S.list([{ title: 'Målinger', val: '24', chev: true }, { title: 'Fettprosent og kroppsmål', sub: '34 dager importert', chev: true }]), { foot: S.btn('Logg vekt', { block: true, icon: 'plus' }) }) },
      { name: 'Graf først', note: 'Grafen øverst, feltene festet nederst. Ulempe: tastaturet dekker grafen mens du skriver.',
        html: () => scr(bwh(), S.card(wchart(180)) + S.card(m1()) + S.card(m2()) + '<b>Målinger</b>' + entries() + other(), { foot: inputRow() }) },
      { name: 'Stor logging', note: 'Stort tallfelt med −0,1/+0,1 og stor lagreknapp nederst. Ulempe: lite av historikken synes.',
        html: () => scr(bwh(), S.card(m1()) + S.card(wchart(110)) + S.card(m2()) + '<b>Målinger</b>' + entries() + other(), { foot: `<div class="row">${S.btn('−0,1', { kind: 'neutral', size: 'l' })}<div class="fld big num grow">82,4 kg</div>${S.btn('+0,1', { kind: 'neutral', size: 'l' })}</div><div class="row">${S.btn('26. des.', { kind: 'outline', size: 'l', icon: 'calendar' })}${S.btn('Lagre', { size: 'l', style: 'flex:1' })}</div>` }) },
      { name: 'Kompakt', note: 'Lav graf og tette rader. Ulempe: liten skrift.',
        html: () => scr(bwh(), inputRow() + `<div class="card" style="padding:8px">${S.metrics([['82,4', 'Siste', true], ['−1,8', 'Endring'], ['82,7', 'Snitt 7 d'], ['−0,3', 'Per uke']])}</div>` + S.card(wchart(90), '', 'padding:8px') + '<b>Målinger · 24</b>' + S.list(WE.map(([d, v]) => ({ title: d, val: v + ' kg', cls: 'tight', trail: S.ib('trash', 'mu', 18) }))) + other()) },
    ],
  });
  const bwBase = () => bwNow();
  S.confirmViews({ id: 'slett-maling', area: 'stats', title: 'Slette måling?', source: 'modules/profile/BodyWeightScreen.tsx', base: bwBase, head: 'Slette måling?', msg: 'Målingen fra 23. des. 2026 slettes.', ok: 'Slett', danger: true, icon: 'trash' });
  S.confirmViews({ id: 'slett-kroppsmal', area: 'stats', title: 'Slette fettprosent og kroppsmål?', source: 'modules/profile/BodyWeightScreen.tsx', base: bwBase, head: 'Slette fettprosent og kroppsmål?', msg: 'Alt slettes fra telefonen og kontoen. Kroppsvekten blir stående. Importerer du samme fil igjen, kommer tallene tilbake.', ok: 'Slett', danger: true });
})();
