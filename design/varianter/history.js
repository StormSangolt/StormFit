/* Fullføre og historikk: uferdige sett, oppsummering, lagret økt, rediger. Sample data is invented. */
(function () {
  const S = SF, I = SF.icon;
  const A = 'history';
  const prev = (kg, reps) => `${kg} × ${reps}`;
  const note = (t) => `<div class="row mu f14">${I('pencil', 16)}<span>${t}</span></div>`;

  /* ---- Uferdige sett ---- */
  const under = () => S.screen({
    header: S.header('48:12', { left: S.ib('down'), right: S.btn('Fullfør', { size: 's' }) }),
    body: S.card(`<div class="row">${S.art()}<b class="grow">Benkpress</b>${S.ib('more', 'mu')}</div>` + S.sets([{ n: '1', prev: '60 × 8', kg: '60', reps: '8', done: true }, { n: '2', prev: '60 × 8', kg: '60', reps: '8' }])),
  });
  const openA = [{ n: '2', prev: prev(60, 8), kg: '60', reps: '8' }, { n: '3', prev: prev(60, 7), kg: '60', reps: '7', ph: true }];
  const openB = [{ n: '3', prev: prev(22, 10), kg: '22', reps: '10', ph: true }];
  const exHead = (name, size = 40) => `<div class="row">${S.art(size)}<b class="grow">${name}</b><span class="ib" style="color:var(--dg)">${I('x', 18)}</span></div>`;
  const exCard = (name, rows) => S.card(exHead(name) + S.sets(rows));
  const incTitle = '<h5>3 sett er ikke ferdige</h5><p class="mu f14">Fullfører du nå, blir de forkastet.</p>';
  const incList = () => exCard('Benkpress', openA) + exCard('Skråbenk manualer', openB);
  const two = () => `<div class="row">${S.btn('Fortsett økten', { kind: 'neutral', style: 'flex:1' })}${S.btn('Fullfør økt', { style: 'flex:1' })}</div>`;
  S.view({
    id: 'uferdige-sett', title: 'Ark: uferdige sett', area: A, source: 'modules/workout/IncompleteSetsSheet.tsx',
    info: 'sveip et sett for å slette det; «Alle sett er ferdige» vises når lista er tom',
    now: () => under() + S.sheet(incTitle + incList() + two()),
    rec: 1, why: 'Alt du kan gjøre i dag er der, og «Huk av alle» sparer flere trykk når du bare glemte å hake av.',
    variants: [
      { name: 'Som i dag + huk av alle', note: 'Samme ark med én tekstknapp som haker av alt. Ulempe: en ny funksjon å bygge, og man kan hake av for mye.',
        html: () => under() + S.sheet(incTitle + S.btn('Huk av alle', { kind: 'text', size: 's', icon: 'check' }) + incList() + two()) },
      { name: 'Ett sett per rad', note: 'Uten kort: navn, verdier, hake og kryss på én linje. Ulempe: feltene blir smale, og «Forrige» vises ikke.',
        html: () => under() + S.sheet(incTitle + [['Benkpress', 'Sett 2', '60', '8'], ['Benkpress', 'Sett 3', '60', '7'], ['Skråbenk manualer', 'Sett 3', '22', '10']].map(([n, s, k, r]) => `<div class="row g6" style="min-height:52px;border-bottom:1px solid var(--bd)"><div class="grow"><div class="m f15 ell">${n}</div><div class="mu f13">${s}</div></div><span style="width:56px">${S.field({ value: k, cls: 'num' })}</span><span style="width:48px">${S.field({ value: r, cls: 'num' })}</span>${S.tick(false)}${S.ib('x', 'mu', 18)}</div>`).join('') + two()) },
      { name: 'Store knapper per sett', note: 'Hvert sett har store «Ferdig» og «Fjern». Ulempe: lang liste, og verdiene må åpnes for å endres.',
        html: () => under() + S.sheet(incTitle + [['Benkpress · sett 2', '60 kg × 8'], ['Benkpress · sett 3', '60 kg × 7'], ['Skråbenk manualer · sett 3', '22 kg × 10']].map(([n, v]) => S.card(`<div class="row between"><div><div class="mu f14">${n}</div><b class="f24 num">${v}</b></div>${S.ib('pencil', 'fill')}</div><div class="row">${S.btn('Fjern', { kind: 'dtext', style: 'flex:1' })}${S.btn('Ferdig', { kind: 'secondary', icon: 'check', style: 'flex:2' })}</div>`)).join('') + two(), { cls: 'full' }) },
      { name: 'Bare spørsmålet', note: 'Lite ark: fullfør, fortsett, eller «Vis settene». Veldig raskt. Ulempe: ett trykk ekstra for å rette et sett.',
        html: () => under() + S.sheet(incTitle + `<div class="mu f14">Benkpress: 2 · Skråbenk manualer: 1</div>` + S.btn('Vis settene', { kind: 'text', icon: 'down' }) + S.btn('Fullfør økt', { block: true, size: 'l' }) + S.btn('Fortsett økten', { kind: 'neutral', block: true })) },
      { name: 'Hel skjerm, kompakt', note: 'Egen skjerm med alt i ett kort og knappene fast nederst. Ulempe: føles mindre som et mellomsteg.',
        html: () => S.screen({ header: S.header('3 sett er ikke ferdige', { left: S.ib('x') }), body: `<p class="mu f14">Fullfører du nå, blir de forkastet.</p>` + S.card(exHead('Benkpress', 32) + S.sets(openA) + '<div class="hr"></div>' + exHead('Skråbenk manualer', 32) + S.sets(openB)), foot: two() }) },
    ],
  });

  S.confirmViews({
    id: 'ingen-sett', title: 'Dialog: ingen fullførte sett', area: A, source: 'modules/workout/confirmFinish.ts', base: under,
    head: 'Ingen fullførte sett', msg: 'Hak av minst ett sett for å lagre økten, eller forkast den.', ok: 'Forkast', danger: true,
  });

  /* ---- Oppsummering ---- */
  const stats = () => `<div class="row">${[['48:12', 'Tid'], ['4 820 kg', 'Volum'], ['14', 'Sett']].map(([v, l]) => S.card(`<b class="f18 num">${v}</b><span class="mu f12">${l}</span>`, 'c', 'flex:1;gap:2px;padding:10px 4px')).join('')}</div>`;
  const cmp = () => `<div class="col g4"><div class="lbl">Mot forrige gang</div><b>Volum: +240 kg (+5 %)</b><div class="f14">Benkpress: ny rekord (vekt, beregnet 1RM)</div><div class="f14">Nedtrekk: fremgang</div></div>`;
  const titleF = () => S.field({ label: 'Tittel', placeholder: 'F.eks. Tung beindag' });
  const notesF = () => S.field({ label: 'Notat', placeholder: 'Hvordan gikk økten?', cls: 'area' });
  const vis = () => `<div><div class="lbl">Hvem kan se økten</div>${S.seg(['Følgere', 'Bare meg'], 0)}</div>`;
  const list = () => `<div class="col g4 mu f14"><div>4 × Benkpress</div><div>3 × Skråbenk manualer</div><div>4 × Nedtrekk</div><div>3 × Sidehev</div></div>`;
  const saveR = () => S.btn('Lagre som rutine', { kind: 'secondary', block: true, size: 's' });
  const updR = () => S.btn('Fullfør og oppdater rutinen', { kind: 'text', block: true, size: 's' });
  const backFin = (o = {}) => `<div class="row">${S.btn('Tilbake', Object.assign({ kind: 'neutral', style: 'flex:1' }, o))}${S.btn('Fullfør', Object.assign({ style: 'flex:2' }, o))}</div>`;
  const h = '<h5>Oppsummering</h5>';
  S.view({
    id: 'oppsummering', title: 'Ark: oppsummering og lagre', area: A, source: 'modules/workout/FinishSummarySheet.tsx',
    info: '«Lagre som rutine» åpner navnefelt i arket, og viser «✓ Lagret som rutine» etterpå',
    now: () => under() + `<div class="backdrop"><div class="sheet full" style="overflow:hidden">${h}${stats()}<div style="flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:10px">${cmp()}${titleF()}${notesF()}${vis()}${list()}</div>${saveR()}${updR()}${backFin()}</div></div>`,
    rec: 5, why: 'Mest innhold synes uten å bla, fordi synlighet, sammenligning og øvelser tar mindre plass.',
    variants: [
      { name: '«Tilbake» øverst', note: 'Én stor «Fullfør» nederst, «Tilbake» og rutinevalg flyttet opp. Ulempe: rutinevalgene ligger inni det du må bla i.',
        html: () => under() + `<div class="backdrop"><div class="sheet full" style="overflow:hidden"><div class="row between">${h}${S.btn('Tilbake', { kind: 'text', size: 's' })}</div>${stats()}<div style="flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:10px">${titleF()}${notesF()}${vis()}${cmp()}${list()}${saveR()}${updR()}</div>${S.btn('Fullfør', { block: true, size: 'l' })}</div></div>` },
      { name: 'Minimal', note: 'Tall, tittel og «Fullfør». Resten ligger bak «Mer». Ulempe: synlighet og notat er ett trykk unna.',
        html: () => under() + S.sheet(h + S.metrics([['48:12', 'Tid'], ['4 820 kg', 'Volum'], ['14', 'Sett']]) + titleF() + S.li({ title: 'Mer', sub: 'Notat · Følgere · mot forrige gang · rutine', chev: true }) + S.btn('Fullfør', { block: true, size: 'l' }) + S.btn('Tilbake', { kind: 'text', block: true })) },
      { name: 'Feiring på hel skjerm', note: 'Egen skjerm med store tall og rekorder først. Ulempe: mer blaing før du får lagret.',
        html: () => S.screen({ header: S.header('Oppsummering', { left: S.ib('back') }), body: `<div class="col c" style="align-items:center"><span class="av" style="width:64px;height:64px">${I('trophy', 32)}</span><b class="f34 num">4 820 kg</b><span class="mu">Volum · 48:12 · 14 sett</span></div>` + S.card(cmp()) + titleF() + notesF() + vis() + list() + saveR() + updR(), foot: S.btn('Fullfør', { block: true, size: 'l' }) }) },
      { name: 'Rader', note: 'Hvert valg er en rad med verdien til høyre. Rolig og forutsigbart. Ulempe: tittel og notat åpnes før du kan skrive.',
        html: () => under() + S.sheet(h + stats() + `<div>${[{ title: 'Tittel', val: 'Legg til', chev: true }, { title: 'Notat', val: 'Legg til', chev: true }, { title: 'Hvem kan se økten', val: 'Følgere', chev: true }, { title: 'Mot forrige gang', sub: 'Volum: +240 kg (+5 %) · 1 rekord', chev: true }, { title: 'Øvelser', sub: '14 sett i 4 øvelser', chev: true }, { title: 'Lagre som rutine', lead: I('plus', 20, 'pr') }, { title: 'Fullfør og oppdater rutinen', lead: I('check', 20, 'pr') }].map(S.li).join('')}</div>` + backFin(), { cls: 'full' }) },
      { name: 'Kompakt', note: 'Tall på én linje, felt uten overskrifter, sammenligning og øvelser i ett kort. Ulempe: tettere å lese.',
        html: () => under() + `<div class="backdrop"><div class="sheet full" style="overflow:hidden">${h}${S.card(S.metrics([['48:12', 'Tid'], ['4 820 kg', 'Volum'], ['14', 'Sett']]), '', 'padding:8px')}<div style="flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:8px">${S.field({ placeholder: 'Tittel, f.eks. Tung beindag' })}${S.field({ placeholder: 'Hvordan gikk økten?' })}${vis()}${S.card(cmp() + '<div class="hr"></div>' + list())}<div class="row">${S.btn('Lagre som rutine', { kind: 'secondary', size: 's', style: 'flex:1' })}</div>${updR()}</div>${backFin()}</div></div>` },
    ],
  });

  /* ---- Lagret økt ---- */
  const DONE = [
    ['Benkpress', 'Pause på brystet', [['O', '40 kg × 10'], ['1', '60 kg × 8'], ['2', '70 kg × 6'], ['3', '65 kg × 7']]],
    ['Skråbenk manualer', '', [['1', '22 kg × 10'], ['2', '22 kg × 9'], ['3', '22 kg × 8']]],
    ['Nedtrekk', '', [['1', '55 kg × 10'], ['2', '55 kg × 10'], ['D', '40 kg × 12']]],
  ];
  const badge = (n) => `<span style="width:28px;height:28px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex:none;background:${/\D/.test(n) ? 'var(--wns)' : 'var(--sfm)'};color:${/\D/.test(n) ? 'var(--wnt)' : 'var(--tx)'}">${n}</span>`;
  const setLine = ([n, v]) => `<div class="row g12">${badge(n)}<span class="num">${v}</span></div>`;
  const exBlock = ([n, nt, sets], size = 40) => S.card(`<div class="row">${S.art(size)}<b class="grow">${n}</b>${I('right', 18, 'mu')}</div>${nt ? `<div class="mu f14">${nt}</div>` : ''}${sets.map(setLine).join('')}`);
  const dHead = () => S.header('Tung brystdag', { left: S.btn('Tilbake', { kind: 'text', size: 's' }), right: S.ib('pencil', 'pr', 20) + `<span class="ib" style="color:var(--dg)">${I('trash', 20)}</span>` });
  const dMetrics = [['48:12', 'Tid'], ['4 820 kg', 'Volum'], ['14', 'Sett']];
  const dInfo = () => S.card(`<b class="f20">Tung brystdag</b><div class="mu f14">Lørdag 19. desember kl. 17:05</div><div class="f14">God dag, mye krefter.</div>${S.metrics(dMetrics)}`);
  const again = (o = {}) => S.btn('Tren denne igjen', Object.assign({ block: true }, o));
  const asR = () => S.btn('Lagre som rutine', { kind: 'secondary', block: true, size: 's' });
  const detail = () => S.screen({ header: dHead(), body: dInfo() + again() + asR() + DONE.map((e) => exBlock(e)).join('') });
  S.view({
    id: 'okt-detalj', title: 'Se en lagret økt', area: A, source: 'modules/workout/WorkoutDetailScreen.tsx',
    now: detail, rec: 2, why: 'Du ser øvelsene med en gang, og «Tren denne igjen» ligger fast ved tommelen.',
    variants: [
      { name: 'Som i dag, tettere', note: 'De to knappene side om side. Ulempe: lange knappetekster blir trange.',
        html: () => S.screen({ header: dHead(), body: dInfo() + `<div class="row">${S.btn('Tren denne igjen', { size: 's', style: 'flex:1' })}${S.btn('Lagre som rutine', { kind: 'secondary', size: 's', style: 'flex:1' })}</div>` + DONE.map((e) => exBlock(e)).join('') }) },
      { name: 'Knapper nederst', note: 'Øvelsene får plassen, handlingene ligger fast i bunnen. Ulempe: bunnfeltet tar høyde hele tiden.',
        html: () => S.screen({ header: dHead(), body: `<div class="mu f14">Lørdag 19. desember kl. 17:05</div><div class="f14">God dag, mye krefter.</div>` + S.metrics(dMetrics) + DONE.map((e) => exBlock(e, 32)).join(''), foot: again() + asR() }) },
      { name: 'Minimal', note: 'Ingen kort, ett sammendrag og sett på én linje per øvelse. Ulempe: oppvarming og dropsett merkes bare med bokstav.',
        html: () => S.screen({ header: dHead(), body: `<div class="mu f14">Lørdag 19. desember kl. 17:05 · 48:12 · 4 820 kg · 14 sett</div><div class="f14">God dag, mye krefter.</div><div style="margin:0 -16px">${DONE.map(([n, nt, sets]) => S.li({ title: n, sub: (nt ? nt + '<br>' : '') + sets.map(([k, v]) => (/\D/.test(k) ? k + ' ' : '') + v.replace(' kg', '')).join(' · '), chev: true })).join('')}</div><div class="row jc">${S.btn('Tren denne igjen', { kind: 'text' })}${S.btn('Lagre som rutine', { kind: 'text' })}</div>` }) },
      { name: 'Store tall', note: 'Volum stort øverst og store settlinjer. Ulempe: mye blaing på lange økter.',
        html: () => S.screen({ header: dHead(), body: `<div class="c"><b class="f48 num">4 820</b><div class="mu">kg volum · 48:12 · 14 sett</div><div class="mu f14">Lørdag 19. desember kl. 17:05</div></div><div class="c">God dag, mye krefter.</div>` + again({ size: 'l' }) + asR() + DONE.map(([n, nt, sets]) => S.card(`<div class="row g12">${S.art(56)}<b class="f18 grow">${n}</b>${I('right', 22, 'mu')}</div>${nt ? `<div class="mu">${nt}</div>` : ''}${sets.map(([k, v]) => `<div class="row g12 f20">${badge(k)}<span class="num b">${v}</span></div>`).join('')}`)).join('') }) },
      { name: 'Ett kort, tabell', note: 'Alle øvelser i ett kort med sett i kolonner. Ulempe: tett, og bildene er borte.',
        html: () => S.screen({ header: dHead(), body: S.card(`<div class="mu f13">Lørdag 19. desember kl. 17:05</div><div class="f13">God dag, mye krefter.</div>${S.metrics(dMetrics)}`) + S.card(DONE.map(([n, nt, sets]) => `<div class="row between"><b class="f15">${n}</b>${I('right', 16, 'mu')}</div>${nt ? `<div class="mu f13">${nt}</div>` : ''}<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;font-size:14px">${sets.map(setLine).join('')}</div>`).join('<div class="hr"></div>')) + `<div class="row">${S.btn('Tren denne igjen', { size: 's', style: 'flex:1' })}${S.btn('Lagre som rutine', { kind: 'secondary', size: 's', style: 'flex:1' })}</div>` }) },
    ],
  });

  /* ---- Rediger økt ---- */
  const HEAD = ['Sett', '', 'kg', 'Reps', I('check', 14)];
  const eRows = [[{ n: 'O', kg: '40', reps: '10' }, { n: '1', kg: '60', reps: '8' }, { n: '2', kg: '70', reps: '6' }], [{ n: '1', kg: '22', reps: '10' }, { n: '2', kg: '22', reps: '9' }]];
  const sets = (i) => S.sets(eRows[i].map((r) => Object.assign({ done: true, prev: '&nbsp;' }, r)), { head: HEAD });
  const addSet = () => S.btn('+ Legg til sett', { kind: 'text', size: 's', block: true });
  const trash = () => `<span class="ib" style="color:var(--dg)">${I('trash', 18)}</span>`;
  const noteF = (v) => S.field({ placeholder: 'Legg til notat for øvelsen…', value: v });
  const addEx = () => S.btn('+ Legg til øvelser', { kind: 'secondary', block: true });
  const eHead = () => S.header('Rediger økt', { left: S.btn('Avbryt', { kind: 'text', size: 's' }), right: S.btn('Lagre', { kind: 'text', size: 's' }) });
  const eCard = (i, n, nv) => S.card(`<div class="row">${S.art(40)}<b class="grow">${n}</b>${trash()}</div>${noteF(nv)}${sets(i)}${addSet()}`);
  const edit = () => S.screen({ header: eHead(), body: vis() + eCard(0, 'Benkpress', 'Pause på brystet') + eCard(1, 'Skråbenk manualer', '') + addEx() });
  S.view({
    id: 'rediger-okt', title: 'Rediger økt', area: A, source: 'modules/workout/WorkoutEditScreen.tsx',
    info: 'sveip et sett for å slette; «Lagre» er grå når ingen sett er haket av',
    now: edit, rec: 1, why: 'Ser ut som øktskjermen du allerede kjenner, så du slipper å lære noe nytt.',
    variants: [
      { name: 'Lik aktiv økt', note: 'Notatlinje med blyant og pil for å skjule sett, som i aktiv økt. Ulempe: pilen er en ny ting å bygge her.',
        html: () => S.screen({ header: S.header('Rediger økt', { left: S.btn('Avbryt', { kind: 'text', size: 's' }), right: S.btn('Lagre', { size: 's' }) }), body: vis() + [[0, 'Benkpress', 'Pause på brystet'], [1, 'Skråbenk manualer', 'Legg til notat for øvelsen…']].map(([i, n, nt]) => S.card(`<div class="row g4">${S.art(40)}<b class="grow" style="margin-left:4px">${n}</b>${trash()}${S.ib('up', 'mu')}</div>${note(nt)}${sets(i)}${addSet()}`)).join('') + addEx() }) },
      { name: '«Lagre» nederst', note: 'Stor «Lagre» ved tommelen, synlighet nederst i lista. Ulempe: tastaturet dekker knappen mens du skriver.',
        html: () => S.screen({ header: S.header('Rediger økt', { left: S.ib('x') }), body: eCard(0, 'Benkpress', 'Pause på brystet') + eCard(1, 'Skråbenk manualer', '') + addEx() + vis(), foot: S.btn('Lagre', { block: true, size: 'l' }) }) },
      { name: 'Minimal', note: 'Ingen kort og ingen bilder, bare navn og sett. Ulempe: mindre tydelig skille mellom øvelsene.',
        html: () => S.screen({ header: eHead(), body: [[0, 'Benkpress', 'Pause på brystet'], [1, 'Skråbenk manualer', 'Legg til notat for øvelsen…']].map(([i, n, nt]) => `<div class="row"><b class="grow">${n}</b>${trash()}</div>${note(nt)}${sets(i)}${addSet()}<div class="hr"></div>`).join('') + S.btn('+ Legg til øvelser', { kind: 'text', block: true }) + vis() }) },
      { name: 'Én øvelse åpen', note: 'De andre øvelsene er lukket til en rad. God oversikt. Ulempe: ett trykk for å bytte øvelse.',
        html: () => S.screen({ header: eHead(), body: vis() + eCard(0, 'Benkpress', 'Pause på brystet') + S.list([{ title: 'Skråbenk manualer', sub: '2 sett', lead: S.art(40), trail: trash() + I('down', 18, 'mu') }, { title: 'Nedtrekk', sub: '3 sett', lead: S.art(40), trail: trash() + I('down', 18, 'mu') }]) + addEx() }) },
      { name: 'Store felt', note: 'Store tallfelt og haker. Ulempe: få sett på skjermen.',
        html: () => S.screen({ header: eHead(), body: vis() + S.card(`<div class="row g12">${S.art(56)}<b class="f18 grow">Benkpress</b>${trash()}</div>${noteF('Pause på brystet')}${eRows[0].map((r) => `<div class="row">${badge(r.n)}<div class="grow">${S.field({ value: r.kg, cls: 'num big', })}</div><span class="mu">kg</span><div class="grow">${S.field({ value: r.reps, cls: 'num big' })}</div><span class="mu">reps</span>${S.tick(true)}</div>`).join('')}${S.btn('+ Legg til sett', { kind: 'secondary', block: true })}`) + addEx() }) },
    ],
  });

  S.confirmViews({
    id: 'slett-okt', title: 'Dialog: slette økten?', area: A, source: 'modules/workout/WorkoutDetailScreen.tsx, WorkoutHistoryCard.tsx', base: detail,
    head: 'Slette økten?', msg: 'Økten fra lørdag 19. desember kl. 17:05 slettes for godt, også fra serveren når den er synket.', ok: 'Slett økt', danger: true, icon: 'trash',
  });
  S.confirmViews({
    id: 'forkast-endringer', title: 'Dialog: forkaste endringene i økten?', area: A, source: 'modules/workout/WorkoutEditScreen.tsx', base: edit,
    head: 'Forkaste endringene?', msg: 'Endringene i økten blir ikke lagret.', ok: 'Forkast', cancel: 'Fortsett å redigere', danger: true,
  });
  S.confirmViews({
    id: 'rett-verdier', title: 'Dialog: rett opp verdiene', area: A, source: 'modules/workout/WorkoutEditScreen.tsx', base: edit,
    head: 'Rett opp verdiene', msg: 'En eller flere verdier er ugyldige og markert i rødt. Rett dem før du lagrer.', ok: 'OK', cancel: null,
  });
})();
