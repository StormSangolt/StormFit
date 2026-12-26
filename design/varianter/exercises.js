/* Øvelser: velger, filter, ny øvelse, øvelsesside. Sample data is invented. */
(function () {
  const S = SF, I = SF.icon;
  const A = 'exercises';
  const EX = [
    ['Benkpress', 'Bryst · Stang'], ['Skråbenk manualer', 'Bryst · Manualer'], ['Nedtrekk', 'Lats · Kabel'],
    ['Knebøy', 'Lår (forside) · Stang'], ['Sidehev', 'Skuldre · Manualer'], ['Rumensk markløft', 'Lår (bakside) · Stang'],
    ['Bicepscurl', 'Biceps · Manualer'], ['Triceps nedpress', 'Triceps · Kabel'], ['Planke', 'Mage · Kroppsvekt'],
  ];
  const check = (n) => `<span style="width:26px;height:26px;border-radius:8px;flex:none;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;${n ? 'background:var(--pr);color:var(--onpr)' : 'border:2px solid var(--bd)'}">${n || ''}</span>`;
  const info = () => S.ib('info', 'mu');
  const exli = (i, o = {}) => S.li({
    title: EX[i][0], sub: o.nosub ? '' : EX[i][1], lead: o.noart ? '' : S.art(o.art || 44),
    val: o.inw ? '<span class="mu f13">I økten</span>' : '', trail: (o.inw || o.nocheck ? '' : check(o.n)) + (o.noinfo ? '' : info()),
    cls: (o.n ? 'sel ' : '') + (o.inw ? 'dim ' : '') + (o.cls || ''),
  });
  const rows = (list, o = {}) => `<div style="margin:0 -16px">${list.map(([i, x]) => exli(i, Object.assign({}, o, x))).join('')}</div>`;
  const pickList = [[0, { n: 1 }], [1, { n: 2 }], [2, {}], [3, { inw: true }]];
  const allList = [[4, {}], [5, {}], [6, {}], [7, {}], [8, {}]];
  const chips = (m, e) => `<div class="row wrap">${S.chip(m || 'Muskel', { on: !!m, x: !!m, down: !m })}${S.chip(e || 'Utstyr', { on: !!e, x: !!e, down: !e })}</div>`;
  const pickHead = () => S.header('Velg øvelser', { left: S.btn('Avbryt', { kind: 'text', size: 's' }), right: S.btn('Ny', { kind: 'text', size: 's', icon: 'plus' }) });
  const addBtn = (o) => S.btn('Legg til 2 øvelser', Object.assign({ block: true }, o));

  const pickNow = () => S.screen({
    header: pickHead(),
    body: S.search('Søk etter øvelse') + chips() + `<div class="sec">Nylig brukt</div>` + rows(pickList) + `<div class="sec">Alle øvelser</div>` + rows(allList),
    foot: addBtn(),
  });

  S.view({
    id: 'velg-ovelser', title: 'Velg øvelser', area: A, source: 'modules/exercises/ExercisePickerScreen.tsx',
    now: pickNow, rec: 1,
    why: 'Alt er der du er vant til, men de valgte vises nederst så du ser hva du legger til uten å bla.',
    variants: [
      { name: 'Valgte nederst', note: 'Som i dag, med de valgte som brikker over knappen (kryss fjerner). Raden er der hele tiden, så ingenting hopper. Ulempe: litt mindre plass til lista.',
        html: () => S.screen({ header: pickHead(), body: S.search('Søk etter øvelse') + chips() + `<div class="sec">Nylig brukt</div>` + rows(pickList) + `<div class="sec">Alle øvelser</div>` + rows(allList),
          foot: `<div class="row" style="overflow:hidden;min-height:44px">${S.chip('Benkpress', { on: true, x: true })}${S.chip('Skråbenk manualer', { on: true, x: true })}</div>` + addBtn() }) },
      { name: 'Helt enkel', note: 'Bare navn og avhuking, søk nederst ved tommelen, ett filterikon. Ulempe: ingen bilder, og filtrene ligger ett trykk unna.',
        html: () => S.screen({ header: pickHead(), body: rows(pickList.concat(allList), { noart: true, nosub: true }),
          foot: `<div class="row"><div class="grow">${S.search('Søk etter øvelse')}</div>${S.ib('filter', 'fill')}</div>` + addBtn() }) },
      { name: 'Store rader', note: 'Store bilder, høye rader og stor avhuking til bruk midt i økta. Ulempe: bare 5–6 øvelser synes om gangen.',
        html: () => S.screen({ header: pickHead(), body: S.field({ icon: 'search', placeholder: 'Søk etter øvelse', cls: 'big' }) + `<div class="row">${S.chip('Muskel', { down: true })}<span class="grow"></span>${S.chip('Utstyr', { down: true })}</div>` +
          [0, 1, 2, 3, 4].map((i) => S.card(`<div class="row g12">${S.art(68)}<div class="grow"><b class="f18">${EX[i][0]}</b><div class="mu f14">${i === 3 ? 'I økten' : EX[i][1]}</div></div>${info()}${i === 3 ? '' : check(i < 2 ? i + 1 : 0)}</div>`, i < 2 ? 'sel' : '')).join(''),
          foot: addBtn({ size: 'l' }) }) },
      { name: 'Kompakt med muskelbrikker', note: 'Muskelfilter som en rad man blar i, utstyr bak ett ikon, lave rader. Ulempe: liten skrift og mye på en gang.',
        html: () => S.screen({ header: pickHead(), body: `<div class="row"><div class="grow">${S.search('Søk etter øvelse')}</div>${S.ib('dumbbell', 'fill')}</div><div class="row" style="overflow:hidden">${S.chip('Alle muskler', { on: true })}${S.chip('Bryst')}${S.chip('Skuldre')}${S.chip('Lats')}</div>` + rows(pickList.concat(allList), { art: 32, cls: 'tight' }), foot: addBtn({ size: 's' }) }) },
      { name: 'Legg til øverst', note: '«Legg til (2)» står i toppen og lista går helt ned. Ulempe: knappen er langt fra tommelen.',
        html: () => S.screen({ header: S.header('Velg øvelser', { left: S.ib('x'), right: S.btn('Legg til (2)', { size: 's' }) }), body: S.search('Søk etter øvelse') + `<div class="row">${S.chip('Muskel', { down: true })}${S.chip('Utstyr', { down: true })}<span class="grow"></span>${S.btn('Ny', { kind: 'text', size: 's', icon: 'plus' })}</div>` + `<div class="sec">Nylig brukt</div>` + S.card(pickList.map(([i, x]) => exli(i, Object.assign({ art: 40 }, x))).join(''), 'flushc') + `<div class="sec">Alle øvelser</div>` + S.card(allList.map(([i]) => exli(i, { art: 40 })).join(''), 'flushc') }) },
    ],
  });

  /* Erstatt øvelse */
  const repHead = () => S.header('Erstatt øvelse: Benkpress', { left: S.btn('Avbryt', { kind: 'text', size: 's' }), right: S.btn('Ny', { kind: 'text', size: 's', icon: 'plus' }) });
  const sim = [[1, {}], [0, {}]];
  const other = [[2, {}], [3, { inw: true }], [4, {}], [5, {}], [6, {}]];
  S.view({
    id: 'erstatt-ovelse', title: 'Erstatt øvelse', area: A, source: 'modules/exercises/ExercisePickerScreen.tsx',
    now: () => S.screen({ header: repHead(), body: S.search('Søk etter øvelse') + chips() + `<div class="sec">Lignende øvelser</div>` + rows([[1, {}]], { nocheck: true }) + `<div class="sec">Andre øvelser</div>` + rows(other, { nocheck: true }) }),
    rec: 2, why: 'Det du bytter fra står tydelig øverst, og lange navn kuttes ikke i toppen.',
    variants: [
      { name: 'Som i dag, kort tittel', note: 'Tittelen er bare «Erstatt øvelse», og navnet står under. Ulempe: én linje ekstra.',
        html: () => S.screen({ header: S.header('Erstatt øvelse', { left: S.btn('Avbryt', { kind: 'text', size: 's' }), right: S.btn('Ny', { kind: 'text', size: 's', icon: 'plus' }) }), body: `<div class="mu f14 c">Benkpress</div>` + S.search('Søk etter øvelse') + chips() + `<div class="sec">Lignende øvelser</div>` + rows([[1, {}]], { nocheck: true }) + `<div class="sec">Andre øvelser</div>` + rows(other, { nocheck: true }) }) },
      { name: 'Bytt fra-kort', note: 'Kort øverst viser hva som byttes ut, lignende øvelser ligger i egne kort. Ulempe: tar litt høyde.',
        html: () => S.screen({ header: S.header('Erstatt øvelse', { left: S.btn('Avbryt', { kind: 'text', size: 's' }), right: S.btn('Ny', { kind: 'text', size: 's', icon: 'plus' }) }), body: S.card(`<div class="row g12">${S.art(48)}<div class="grow"><div class="kicker">Bytter ut</div><b>Benkpress</b></div>${I('swap', 22, 'pr')}</div>`, 'sel') + S.search('Søk etter øvelse') + chips() + `<div class="sec">Lignende øvelser</div>` + S.card(exli(1, { nocheck: true }), 'flushc') + `<div class="sec">Andre øvelser</div>` + S.card(other.map(([i, x]) => exli(i, Object.assign({ nocheck: true }, x))).join(''), 'flushc') }) },
      { name: 'Store forslag', note: 'Lignende øvelser som store knapper med «Bytt». Ulempe: resten av lista havner langt nede.',
        html: () => S.screen({ header: repHead(), body: `<div class="sec">Lignende øvelser</div>` + [1, 0].map((i) => S.card(`<div class="row g12">${S.art(64)}<div class="grow"><b class="f17">${EX[i][0]}</b><div class="mu f14">${EX[i][1]}</div></div>${info()}</div>${S.btn('Erstatt', { block: true, kind: 'secondary' })}`)).join('') + S.search('Søk etter øvelse') + chips() + `<div class="sec">Andre øvelser</div>` + rows(other, { nocheck: true }) }) },
      { name: 'Minimal', note: 'Bare navn, søket nederst og filter bak et ikon. Ulempe: ingen bilder å kjenne igjen øvelsen på.',
        html: () => S.screen({ header: repHead(), body: `<div class="sec">Lignende øvelser</div>` + rows(sim, { noart: true, nosub: true, nocheck: true }) + `<div class="sec">Andre øvelser</div>` + rows(other, { noart: true, nosub: true, nocheck: true }), foot: `<div class="row"><div class="grow">${S.search('Søk etter øvelse')}</div>${S.ib('filter', 'fill')}</div>` }) },
      { name: 'Kompakt som ark', note: 'Åpnes som et stort ark over økta, så du ser at du fortsatt er i den. Ulempe: mindre plass enn en hel skjerm.',
        html: () => S.screen({ header: S.header('24:18', { left: S.ib('down'), right: S.btn('Fullfør', { size: 's' }) }), body: S.card(`<div class="row">${S.art()}<b>Benkpress</b></div>`) }) + S.sheet(`<div class="row between"><h5>Erstatt Benkpress</h5><span class="row">${S.btn('Ny', { kind: 'text', size: 's', icon: 'plus' })}${S.btn('Avbryt', { kind: 'text', size: 's' })}</span></div>${S.search('Søk etter øvelse')}${chips()}<div class="sec">Lignende øvelser</div>${sim.slice(0, 1).map(([i]) => exli(i, { nocheck: true, art: 36, cls: 'tight' })).join('')}<div class="sec">Andre øvelser</div>${other.map(([i, x]) => exli(i, Object.assign({ nocheck: true, art: 36, cls: 'tight' }, x))).join('')}`, { cls: 'full' }) },
    ],
  });

  /* Ingen treff */
  const nh = 'Fant ikke «hipthrust»';
  const nhHint = 'Kanskje filtrene skjuler den. Du kan også lage den selv.';
  const emptyScreen = (body, foot) => S.screen({ header: pickHead(), body: S.search('Søk etter øvelse', 'hipthrust') + chips('Bryst') + body, foot: foot === undefined ? S.btn('Legg til øvelser', { block: true, off: true }) : foot });
  S.view({
    id: 'velger-tom', title: 'Ingen treff i søket', area: A, source: 'modules/exercises/ExercisePickerScreen.tsx',
    now: () => emptyScreen(`<div class="col c" style="align-items:center;padding-top:32px"><b class="f17">${nh}</b><p class="mu f14 lh">${nhHint}</p>${S.btn('Opprett «hipthrust»', { block: true })}${S.btn('Fjern filtrene', { kind: 'text' })}</div>`),
    rec: 1, why: 'Kort og tydelig, og begge utveiene ligger rett under søket hvor blikket er.',
    variants: [
      { name: 'To rader', note: 'Utveiene som to rader med ikon. Ulempe: ser mindre ut som en oppfordring enn en stor knapp.',
        html: () => emptyScreen(`<b class="f17">${nh}</b><p class="mu f14 lh">${nhHint}</p>` + S.list([{ title: 'Opprett «hipthrust»', lead: I('plus', 22, 'pr'), chev: true }, { title: 'Fjern filtrene', lead: I('x', 22, 'mu'), chev: true }])) },
      { name: 'Bare én linje', note: 'Kun tekst og to tekstknapper. Ulempe: lett å overse.',
        html: () => emptyScreen(`<p class="c" style="padding-top:20px">${nh}</p><div class="row jc">${S.btn('Opprett «hipthrust»', { kind: 'text' })}${S.btn('Fjern filtrene', { kind: 'text' })}</div>`, '') },
      { name: 'Stor knapp nederst', note: '«Opprett» ligger ved tommelen. Ulempe: «Legg til øvelser»-knappen må vike.',
        html: () => emptyScreen(S.empty('search', nh, nhHint), S.btn('Opprett «hipthrust»', { block: true, size: 'l' }) + S.btn('Fjern filtrene', { kind: 'neutral', block: true })) },
      { name: 'Forslag i lista', note: 'Viser treff uten filter med en gang, og «Opprett» som siste rad. Ulempe: mer å bygge, lista kan forvirre.',
        html: () => emptyScreen(`<div class="mu f14">${nh} blant Bryst.</div>${S.btn('Fjern filtrene', { kind: 'secondary', size: 's', block: true })}<div class="sec">Uten filter</div>` + S.card(S.li({ title: 'Hip thrust', sub: 'Sete · Stang', lead: S.art(40), trail: check(0) + info() }), 'flushc') + S.btn('Opprett «hipthrust»', { kind: 'text', icon: 'plus' })) },
      { name: 'Kort med begge', note: 'Ett rolig kort med forklaring og to knapper side om side. Ulempe: lange søkeord gjør knappen bred.',
        html: () => emptyScreen(S.card(`<b>${nh}</b><p class="mu f14 lh">${nhHint}</p><div class="row wrap">${S.btn('Fjern filtrene', { kind: 'neutral', size: 's', style: 'flex:1' })}${S.btn('Opprett «hipthrust»', { size: 's', style: 'flex:1' })}</div>`)) },
    ],
  });

  /* Filterark */
  const M = ['Alle muskler', 'Bryst', 'Skuldre', 'Triceps', 'Biceps', 'Underarmer', 'Lats', 'Øvre rygg', 'Trapezius', 'Korsrygg', 'Mage', 'Lår (forside)', 'Lår (bakside)', 'Sete', 'Legger', 'Abduktorer', 'Adduktorer', 'Nakke', 'Hele kroppen', 'Kondisjon', 'Annet'];
  const sheetHead = `<div class="row between"><h5>Muskel</h5>${S.btn('Avbryt', { kind: 'text', size: 's' })}</div>`;
  const mrow = (t, on, cls) => S.li({ title: t, trail: on ? I('check', 20, 'pr') : '', cls: (on ? 'sel ' : '') + (cls || '') });
  S.view({
    id: 'filter-ark', title: 'Filter: muskel / utstyr', area: A, source: 'modules/exercises/OptionSheet.tsx', info: 'samme ark brukes for utstyr og «Annet» logg-typer',
    now: () => pickNow() + S.sheet(sheetHead + M.slice(0, 11).map((t, i) => mrow(t, i === 1)).join('')),
    rec: 2, why: 'Alle musklene synes uten å bla, og hvert valg er fortsatt minst 44 px høyt.',
    variants: [
      { name: 'Liste med kroppsdeler', note: 'Som i dag, delt med små overskrifter. Ulempe: fortsatt mye blaing.',
        html: () => pickNow() + S.sheet(sheetHead + mrow('Alle muskler') + `<div class="sec">Overkropp foran</div>` + ['Bryst', 'Skuldre', 'Biceps', 'Triceps', 'Underarmer'].map((t, i) => mrow(t, i === 0)).join('') + `<div class="sec">Rygg og mage</div>` + ['Lats', 'Øvre rygg', 'Trapezius'].map((t) => mrow(t)).join(''), { cls: 'full' }) },
      { name: 'Brikker', note: 'Alle valgene som brikker i ett ark. Ulempe: ujevne bredder gjør det litt rotete å skumme.',
        html: () => pickNow() + S.sheet(sheetHead + `<div class="row wrap">${M.map((t, i) => S.chip(t, { on: i === 1 })).join('')}</div>`) },
      { name: 'To kolonner, store', note: 'Store fliser to i bredden, lett å treffe. Ulempe: må bla for de siste.',
        html: () => pickNow() + S.sheet(sheetHead + `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${M.map((t, i) => S.btn(t, { kind: i === 1 ? 'secondary' : 'neutral', block: true, size: 'l', style: 'font-size:16px' })).join('')}</div>`, { cls: 'full' }) },
      { name: 'Trykk på kroppen', note: 'Kroppsfigur øverst, navnene under. Ulempe: utstyr-filteret kan ikke bruke samme oppsett.',
        html: () => pickNow() + S.sheet(sheetHead + S.muscles({ chest: 5 }, 260) + `<div class="row wrap jc">${['Alle muskler', 'Bryst', 'Skuldre', 'Biceps', 'Triceps', 'Lats', 'Mage', 'Sete', 'Legger', 'Annet …'].map((t, i) => S.chip(t, { on: i === 1 })).join('')}</div>`, { cls: 'full' }) },
      { name: 'Liten nedtrekksmeny', note: 'Meny rett under brikken, lista blir synlig bak. Ulempe: smale mål og blaing inne i en liten boks.',
        html: () => pickNow() + S.menu(M.slice(0, 9).map((t, i) => ({ title: t, cls: i === 1 ? 'sel tight' : 'tight' })), 'left:16px;top:188px') },
    ],
  });

  /* Ny øvelse */
  const EQ = ['Stang', 'Manualer', 'Kabel', 'Maskin', 'Kettlebell', 'Kroppsvekt'];
  const TY = ['Kg og reps', 'Bare reps', 'Tid', 'Annet ▾'];
  const tile = (t, on, icon, style = '') => `<span style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:${icon ? 72 : 52}px;border-radius:12px;border:1px solid ${on ? 'var(--pr)' : 'var(--bd)'};background:${on ? 'var(--prs)' : 'var(--sf)'};color:${on ? 'var(--onprs)' : 'var(--tx)'};font-size:14px;font-weight:600;text-align:center;padding:4px;${style}">${icon ? I('dumbbell', 24) : ''}${t}</span>`;
  const grid = (cols, html) => `<div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:8px">${html}</div>`;
  const newHead = () => S.header('Ny øvelse', { left: S.btn('Avbryt', { kind: 'text', size: 's' }), right: S.btn('Opprett', { kind: 'text', size: 's' }) });
  const nameF = () => S.field({ placeholder: 'Navn på øvelsen', cls: 'big' });
  const musc = () => S.list([{ title: 'Hovedmuskel', sub: 'Sete', chev: true }, { title: 'Sekundærmuskler', sub: 'Velg', chev: true }]);
  const muscLbl = '<div class="lbl">Muskler · valgfritt</div>';
  S.view({
    id: 'ny-ovelse', title: 'Ny øvelse', area: A, source: 'modules/exercises/CreateExerciseForm.tsx',
    now: () => S.screen({ header: newHead(), body: nameF() + `<div class="lbl">Utstyr</div>` + grid(3, EQ.concat(['Vektskive', 'Strikk', 'Annet']).map((t, i) => tile(t, i === 0, true)).join('')) + `<div class="lbl">Hva logger du?</div>` + grid(2, TY.map((t, i) => tile(t, i === 0)).join('')) + `<div>${muscLbl}${musc()}</div>` }),
    rec: 5, why: 'Får plass uten å bla, og «Opprett» ligger fortsatt øverst så tastaturet aldri dekker den.',
    variants: [
      { name: 'Nesten som i dag', note: 'Samme fliser, men «Opprett» som fylt knapp i toppen. Ulempe: må fortsatt bla til musklene.',
        html: () => S.screen({ header: S.header('Ny øvelse', { left: S.btn('Avbryt', { kind: 'text', size: 's' }), right: S.btn('Opprett', { size: 's' }) }), body: nameF() + `<div class="lbl">Utstyr</div>` + grid(3, EQ.concat(['Vektskive', 'Strikk', 'Annet']).map((t, i) => tile(t, i === 0, true)).join('')) + `<div class="lbl">Hva logger du?</div>` + grid(2, TY.map((t, i) => tile(t, i === 0)).join('')) + `<div>${muscLbl}${musc()}</div>` }) },
      { name: 'Bare rader', note: 'Navn og fire rader som åpner hvert sitt valg. Veldig rolig. Ulempe: flere trykk for hver ny øvelse.',
        html: () => S.screen({ header: newHead(), body: nameF() + S.list([{ title: 'Utstyr', val: 'Stang', chev: true }, { title: 'Hva logger du?', val: 'Kg og reps', chev: true }, { title: 'Hovedmuskel', sub: 'valgfritt', val: 'Velg', chev: true }, { title: 'Sekundærmuskler', sub: 'valgfritt', val: 'Velg', chev: true }]) }) },
      { name: 'Ett steg om gangen', note: 'Store fliser, ett spørsmål per side med «Neste». Ulempe: tar lengre tid når du vet hva du vil.',
        html: () => S.screen({ header: newHead(), body: `<div class="prog"><i style="width:40%"></i></div><b class="f20">Utstyr</b>` + grid(2, EQ.concat(['Vektskive', 'Strikk', 'Slynger', 'Annet']).map((t, i) => tile(t, i === 0, true, 'min-height:92px;font-size:16px')).join('')), foot: `<div class="row">${S.btn('Tilbake', { kind: 'neutral', size: 'l', style: 'flex:1' })}${S.btn('Neste', { size: 'l', style: 'flex:2' })}</div>` }) },
      { name: '«Opprett» nederst', note: 'Stor knapp ved tommelen, utstyr som brikker. Ulempe: tastaturet må lukkes eller knappen løftes over det.',
        html: () => S.screen({ header: S.header('Ny øvelse', { left: S.ib('x') }), body: nameF() + `<div class="lbl">Utstyr</div><div class="row wrap">${EQ.concat(['Vektskive', 'Strikk', 'Annet']).map((t, i) => S.chip(t, { on: i === 0 })).join('')}</div><div class="lbl">Hva logger du?</div><div class="row wrap">${TY.map((t, i) => S.chip(t, { on: i === 0 })).join('')}</div><div>${muscLbl}${musc()}</div>`, foot: S.btn('Opprett', { block: true, size: 'l' }) }) },
      { name: 'Kompakt', note: 'Brikker for utstyr og type, muskler i to rader, alt på én skjerm. Ulempe: ingen utstyrsikoner.',
        html: () => S.screen({ header: newHead(), body: S.field({ placeholder: 'Navn på øvelsen', cls: 'focus' }) + `<div class="lbl">Utstyr</div><div class="row wrap g6">${EQ.concat(['Vektskive', 'Strikk', 'Slynger', 'Annet']).map((t, i) => S.chip(t, { on: i === 0 })).join('')}</div><div class="lbl">Hva logger du?</div><div class="row wrap g6">${TY.map((t, i) => S.chip(t, { on: i === 0 })).join('')}</div><div>${muscLbl}${musc()}</div>` }) },
    ],
  });

  /* Muskelvalg */
  const mHead = () => S.header('Sekundærmuskler', { right: S.btn('Ferdig', { kind: 'text', size: 's' }) });
  const hot = { glutes: 5, lowback: 3, quads: 3 };
  const names = (list, cols = 2) => grid(cols, list.map(([t, on, off]) => `<span style="min-height:44px;display:flex;align-items:center;justify-content:center;border-radius:12px;font-size:14px;font-weight:600;text-align:center;background:${on ? 'var(--pr)' : 'var(--sfm)'};color:${on ? 'var(--onpr)' : 'var(--tx)'};${off ? 'opacity:.5' : ''}">${t}</span>`).join(''));
  const legs = [['Lår (forside)', 1], ['Lår (bakside)', 1], ['Sete', 0, 1], ['Legger'], ['Abduktorer'], ['Adduktorer']];
  const mtabs = () => S.tabs(['Bryst & armer', 'Rygg & mage', 'Bein', 'Generelt'], 2);
  const picked = '<div class="c">Lår (forside), Lår (bakside)</div><div class="mu f14 c">2 av 3</div>';
  S.view({
    id: 'muskelvalg', title: 'Velg muskler', area: A, source: 'modules/exercises/MusclePickerPage.tsx', info: 'samme side for hovedmuskel og sekundærmuskler',
    now: () => S.screen({ header: mHead(), body: S.muscles(hot, 340) + picked + mtabs() + names(legs) }),
    rec: 1, why: 'Kroppen og navnene blir, men «Ferdig» flyttes ned til tommelen.',
    variants: [
      { name: 'Ferdig nederst', note: 'Som i dag med stor «Ferdig» nederst. Ulempe: figuren blir litt mindre.',
        html: () => S.screen({ header: S.header('Sekundærmuskler'), body: S.muscles(hot, 320) + picked + mtabs() + names(legs), foot: S.btn('Ferdig', { block: true }) }) },
      { name: 'Bare liste', note: 'Ingen figur, bare avhuking gruppert etter kroppsdel. Ulempe: mindre visuelt.',
        html: () => S.screen({ header: mHead(), body: `<div class="mu f14">2 av 3</div><div class="sec">Bein</div>` + S.list(legs.map(([t, on, off]) => ({ title: t, trail: check(on ? '✓' : 0), cls: off ? 'dim tight' : 'tight' }))) + `<div class="sec">Rygg & mage</div>` + S.list(['Lats', 'Øvre rygg', 'Trapezius', 'Korsrygg', 'Mage'].map((t) => ({ title: t, trail: check(0), cls: 'tight' }))) }) },
      { name: 'Stor figur', note: 'Figuren fyller skjermen, valgte vises som brikker under. Ulempe: små muskler er vanskelige å treffe.',
        html: () => S.screen({ header: mHead(), body: S.muscles(hot, 358) + `<div class="row jc wrap">${S.chip('Lår (forside)', { on: true, x: true })}${S.chip('Lår (bakside)', { on: true, x: true })}</div><div class="mu f14 c">2 av 3</div>` + mtabs() + names(legs, 3) }) },
      { name: 'Store knapper', note: 'Store navneknapper, figuren liten på toppen. Ulempe: mer blaing mellom kroppsdelene.',
        html: () => S.screen({ header: mHead(), body: S.muscles(hot, 150) + picked + S.seg(['Armer', 'Rygg', 'Bein', 'Annet'], 2) + legs.map(([t, on, off]) => S.btn(t, { kind: on ? 'primary' : 'neutral', block: true, size: 'l', off })).join('') }) },
      { name: 'Alle brikker', note: 'Ingen faner: alle muskler som brikker under figuren. Ulempe: tett og mye tekst.',
        html: () => S.screen({ header: mHead(), body: S.muscles(hot, 240) + `<div class="mu f14 c">2 av 3</div><div class="row wrap g6">${M.slice(1).map((t) => S.chip(t, { on: t.startsWith('Lår') })).join('')}</div>` }) },
    ],
  });

  /* Øvelsesside */
  const backBtn = () => S.btn('Tilbake', { kind: 'text', size: 's' });
  const exHead = () => S.header('Øvelse', { left: backBtn() });
  const name = '<b class="f24">Benkpress</b>';
  const tabs = (on) => S.seg(['Oversikt', 'Historikk', 'Slik gjør du'], on);
  const mchips = () => `<div class="lbl">Hovedmuskler</div><div class="row wrap">${S.pill('Bryst', 'pr')}</div><div class="lbl">Sekundærmuskler</div><div class="row wrap">${S.pill('Triceps')}${S.pill('Skuldre')}</div>`;
  const muscleCard = () => S.card(`<b>Muskler</b>${S.muscles({ chest: 5, triceps: 3, shoulders: 3 }, 210)}${mchips()}`);
  const chart = () => S.card(`<div class="row between"><b>Utvikling</b><span class="mu f13">Estimert 1RM</span></div>${S.seg(['Estimert 1RM', 'Tyngste vekt'], 0)}${S.line([72, 74, 73, 77, 79, 78, 82])}${S.seg(['3 mnd', '1 år', 'Alt'], 0)}`);
  const REC = [['Beste sett', '70 × 6'], ['Estimert 1RM', '82 kg'], ['Beste sett-volum', '560 kg'], ['Beste øktvolum', '2 140 kg']];
  const records = () => `<div class="sec">Rekorder</div>` + grid(2, REC.map(([l, v]) => S.card(`<div class="mu f13">${l}</div><b class="f20 num">${v}</b>`)).join(''));
  const hero = (size) => `<div class="col" style="align-items:center">${S.art(size)}<div class="row mu f14">${I('dumbbell', 18)}Utstyr: Stang</div></div>`;
  S.view({
    id: 'ovelse-side', title: 'Øvelsesside: Oversikt', area: A, source: 'modules/exercises/ExerciseDetailScreen.tsx',
    now: () => S.screen({ header: exHead(), body: name + tabs(0) + hero(160) + muscleCard() + chart() + records() }),
    rec: 2, why: 'Rekordene og grafen, det du oftest sjekker, synes uten å bla.',
    variants: [
      { name: 'Liten bildelinje', note: 'Som i dag, men bildet er lite og står ved siden av navnet. Ulempe: øvelsesbildet er vanskeligere å se.',
        html: () => S.screen({ header: exHead(), body: `<div class="row g12">${S.art(72)}<div>${name}<div class="mu f14">Utstyr: Stang</div></div></div>` + tabs(0) + muscleCard() + chart() + records() }) },
      { name: 'Tall først', note: 'Fire rekorder og grafen øverst, muskler og bilde nederst. Ulempe: nye øvelser uten historikk ser tomme ut.',
        html: () => S.screen({ header: exHead(), body: name + tabs(0) + records() + chart() + muscleCard() + hero(120) }) },
      { name: 'Minimal', note: 'Rene rader uten kort, muskler som én tekstlinje med figur bak et trykk. Ulempe: muskelkartet er ikke synlig med en gang.',
        html: () => S.screen({ header: exHead(), body: name + S.tabs(['Oversikt', 'Historikk', 'Slik gjør du'], 0) + `<div style="margin:0 -16px">${S.li({ title: 'Utstyr', val: 'Stang' })}${S.li({ title: 'Muskler', sub: 'Hovedmuskler: Bryst · Sekundærmuskler: Triceps, Skuldre', chev: true })}${REC.map(([l, v]) => S.li({ title: l, val: v, cls: 'tight' })).join('')}</div>` + S.line([72, 74, 73, 77, 79, 78, 82]) + S.seg(['3 mnd', '1 år', 'Alt'], 0) + `<div class="row jc">${S.btn('Estimert 1RM', { kind: 'secondary', size: 's' })}${S.btn('Tyngste vekt', { kind: 'text', size: 's' })}</div>` }) },
      { name: 'Faner nederst, stort', note: 'Fanene ligger nede ved tommelen og rekordene er store. Ulempe: uvant plassering for faner.',
        html: () => S.screen({ header: exHead(), body: name + hero(190) + REC.map(([l, v]) => S.card(`<div class="row between"><span class="mu">${l}</span><b class="f24 num">${v}</b></div>`)).join('') + chart() + muscleCard(), foot: tabs(0) }) },
      { name: 'Kompakt', note: 'Bilde og muskelkart side om side, rekordene på én rad. Ulempe: små tall og liten figur.',
        html: () => S.screen({ header: exHead(), body: name + tabs(0) + S.card(`<div class="row">${S.art(96)}<div class="grow col" style="align-items:center">${S.muscles({ chest: 5, triceps: 3, shoulders: 3 }, 150)}</div></div><div class="f13">Utstyr: Stang</div><div class="f13">Hovedmuskler: Bryst</div><div class="f13">Sekundærmuskler: Triceps, Skuldre</div>`) + S.card(`<b class="f14">Rekorder</b>` + S.metrics([['70 × 6', 'Beste sett'], ['82 kg', 'Est. 1RM'], ['560', 'Sett-volum'], ['2 140', 'Øktvolum']])) + chart() }) },
    ],
  });

  const HIST = [['19. des. 2026', [['60 × 8'], ['70 × 6', 1], ['65 × 7']]], ['12. des. 2026', [['60 × 8'], ['67,5 × 6'], ['65 × 6']]], ['5. des. 2026', [['60 × 10'], ['65 × 8'], ['65 × 7']]], ['28. nov. 2026', [['55 × 10'], ['62,5 × 8']]]];
  const pr = () => S.pill('PR', 'ok');
  const histScreen = (body, o = {}) => S.screen({ header: exHead(), body: name + tabs(1) + body, foot: o.foot });
  S.view({
    id: 'ovelse-historikk', title: 'Øvelsesside: Historikk', area: A, source: 'modules/stats/ExerciseHistoryList.tsx',
    now: () => histScreen(HIST.map(([d, s]) => S.card(`<b class="f14">${d}</b>${s.map(([v, p], i) => `<div class="row f15"><span class="mu" style="width:20px">${i + 1}</span><span class="num">${v}</span>${p ? pr() : ''}</div>`).join('')}`)).join('')),
    rec: 3, why: 'Hver økt tar to linjer, så du kan sammenligne mange økter på én gang.',
    variants: [
      { name: 'Kort med pil', note: 'Som i dag, med pil som viser at økta kan åpnes. Ulempe: lang liste.',
        html: () => histScreen(HIST.map(([d, s]) => S.card(`<div class="row between"><b class="f14">${d}</b>${I('right', 18, 'mu')}</div>${s.map(([v, p], i) => `<div class="row f15"><span class="mu" style="width:20px">${i + 1}</span><span class="num">${v}</span>${p ? pr() : ''}</div>`).join('')}`)).join('')) },
      { name: 'Bare beste sett', note: 'Én rad per økt med beste sett. Ulempe: resten av settene ses først når du åpner økta.',
        html: () => histScreen(S.list(HIST.concat(HIST).map(([d, s], i) => ({ title: d, val: (i === 0 ? pr() + ' ' : '') + s[1][0], chev: true })))) },
      { name: 'Sett på rad', note: 'Dato og alle sett bortover på én linje. Ulempe: mange sett brytes til to linjer.',
        html: () => histScreen(S.list(HIST.concat(HIST.slice(1)).map(([d, s]) => ({ title: `<span class="f14">${d}</span>`, sub: `<span class="num">${s.map(([v, p]) => v + (p ? ' ' + pr() : '')).join(' · ')}</span>`, chev: true })))) },
      { name: 'Store kort', note: 'Store tall og stor trykkflate. Ulempe: bare to–tre økter synes.',
        html: () => histScreen(HIST.map(([d, s]) => S.card(`<div class="row between"><b>${d}</b>${I('right', 22, 'mu')}</div>${s.map(([v, p]) => `<div class="row f20 b num">${v}${p ? pr() : ''}</div>`).join('')}`)).join('')) },
      { name: 'Tabell', note: 'Kolonner for sett 1–3, lett å se utviklingen nedover. Ulempe: trangt med flere enn tre sett.',
        html: () => histScreen(S.card(`<div style="display:grid;grid-template-columns:1.4fr 1fr 1fr 1fr;row-gap:0;font-size:13px;text-align:center" class="num"><b class="mu" style="text-align:left">Dato</b><b class="mu">1</b><b class="mu">2</b><b class="mu">3</b>${HIST.map(([d, s]) => `<span style="text-align:left;min-height:44px;display:flex;align-items:center">${d.replace(' 2026', '')}</span>${[0, 1, 2].map((i) => `<span style="min-height:44px;display:flex;align-items:center;justify-content:center;gap:2px;${s[i] && s[i][1] ? 'color:var(--ok);font-weight:700' : ''}">${s[i] ? s[i][0] + (s[i][1] ? '<br>PR' : '') : '–'}</span>`).join('')}`).join('')}</div>`)) },
    ],
  });

  const STEPS = ['Ligg på benken med føttene i gulvet.', 'Grip stanga litt bredere enn skuldrene.', 'Senk stanga rolig til brystet.', 'Press opp til armene er strake.'];
  const howScreen = (body, o = {}) => S.screen({ header: exHead(), body: name + tabs(2) + body, foot: o.foot });
  S.view({
    id: 'ovelse-howto', title: 'Øvelsesside: Slik gjør du', area: A, source: 'modules/exercises/ExerciseDetailScreen.tsx', info: 'uten tekst vises «Ingen instruksjoner for denne øvelsen ennå.»',
    now: () => howScreen(S.card(STEPS.map((s, i) => `<p class="lh">${i + 1}. ${s}</p>`).join(''))),
    rec: 1, why: 'Nummer i egne sirkler gjør det lett å finne igjen steget man var på.',
    variants: [
      { name: 'Nummererte steg', note: 'Kort med tall i sirkel. Ulempe: litt mer pynt enn i dag.',
        html: () => howScreen(S.card(STEPS.map((s, i) => `<div class="row top g12"><span class="av" style="width:28px;height:28px;font-size:13px">${i + 1}</span><p class="grow lh">${s}</p></div>`).join(''))) },
      { name: 'Ren tekst', note: 'Ingen kort, bare avsnitt. Ulempe: stegene flyter mer sammen.',
        html: () => howScreen(STEPS.map((s, i) => `<p class="lh">${i + 1}. ${s}</p>`).join('')) },
      { name: 'Stor skrift', note: 'Ett kort per steg med stor skrift, kan leses fra gulvet. Ulempe: må bla på lange instruksjoner.',
        html: () => howScreen(STEPS.map((s, i) => S.card(`<div class="kicker">Steg ${i + 1}</div><p class="f20 lh">${s}</p>`)).join('')) },
      { name: 'Med bilde', note: 'Bildet av øvelsen vises over stegene. Ulempe: teksten skyves ned.',
        html: () => howScreen(`<div class="row jc">${S.art(180)}</div>` + S.card(STEPS.map((s, i) => `<p class="lh">${i + 1}. ${s}</p>`).join(''))) },
      { name: 'Tett liste', note: 'Rader med skillelinje og liten skrift. Ulempe: tungt å lese midt i økta.',
        html: () => howScreen(S.list(STEPS.map((s, i) => ({ title: `<span class="f14">${i + 1}. ${s}</span>`, cls: 'tight' })))) },
    ],
  });

  S.confirmViews({
    id: 'forkast-ovelse', title: 'Dialog: forkaste øvelsen?', area: A, source: 'modules/exercises/CreateExerciseForm.tsx',
    base: () => S.screen({ header: newHead(), body: S.field({ value: 'Hip thrust med strikk', cls: 'big' }) + `<div class="lbl">Utstyr</div>` + grid(3, EQ.map((t, i) => tile(t, i === 1, true)).join('')) }),
    head: 'Forkaste øvelsen?', msg: 'Det du har fylt inn, blir ikke lagret.', ok: 'Forkast', cancel: 'Fortsett å redigere', danger: true,
  });
})();
