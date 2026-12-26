/* Routines: view, editor, menu, ready-made programs and dialogs. Invented sample data only. */
(function () {
  const S = SF, I = SF.icon;
  const v = (name, note, html, glass) => ({ name, note, html, glass });
  const view = (o) => S.view(Object.assign({ area: 'routines' }, o));
  const EX = [['Benkpress', 4], ['Skulderpress manualer', 3], ['Skråbenk manualer', 3], ['Flyes i kabel', 3], ['Triceps pushdown', 3]];
  const badge = () => S.pill('Ferdiglaget', 'pr');
  const link = (t) => S.btn(t, { kind: 'text', size: 's' });

  /* ===== Se en rutine ===== */
  const topNow = () => `<div class="row between">${link('Lukk')}${link('Rediger')}</div>`;
  const titleNow = () => `<div class="row wrap"><span class="f28 b" style="letter-spacing:-.4px">Push</span>${badge()}</div>`;
  const rowNow = ([n, s]) => `<div class="row g12" style="min-height:52px;border-bottom:1px solid var(--bd)">${S.art(36)}<span class="grow m ell">${n}</span><span class="mu f14">${s} sett</span></div>`;
  const listNow = () => `<div>${EX.map(rowNow).join('')}</div>`;
  const under = () => S.screen({ body: topNow() + titleNow() + listNow(), foot: S.btn('Start rutine', { block: true }) });
  view({
    id: 'rutine-vis', title: 'Se en rutine', source: 'modules/routines/RoutinePreviewScreen.tsx', info: 'trykk på en øvelse åpner øvelsessiden',
    now: under,
    rec: 1, why: 'Kort som på øktskjermen, og Lukk og Rediger blir vanlige ikoner som er lette å treffe.',
    variants: [
      v('Kort og ikoner', 'Øvelsene i ett kort, lukk-pil og blyant øverst. Ulempe: «Rediger» står uten tekst.', () => S.screen({ header: S.header('', { plain: true, left: 'back', right: S.ib('pencil', 'pr') }), body: titleNow() + `<div class="mu f14">5 øvelser · 16 sett</div>` + S.list(EX.map(([n, s]) => ({ title: n, lead: S.art(40), val: `${s} sett`, chev: true }))), foot: S.btn('Start rutine', { block: true }) })),
      v('Minimal', 'Bare navn og antall, uten bilder. Ulempe: vanskeligere å kjenne igjen øvelsene.', () => S.screen({ body: topNow() + titleNow() + `<div style="margin-top:8px">${EX.map(([n, s]) => `<div class="row between f17" style="min-height:48px"><span>${s} × ${n}</span>${I('right', 16, 'mu')}</div>`).join('')}</div>`, foot: S.btn('Start rutine', { block: true }) })),
      v('Store rader', 'Store bilder og en stor startknapp. Ulempe: lange rutiner krever mer blaing.', () => S.screen({ body: `<div class="row between">${S.btn('Lukk', { kind: 'neutral' })}${S.btn('Rediger', { kind: 'neutral', icon: 'pencil' })}</div>` + titleNow() + EX.map(([n, s]) => S.card(`<div class="row g12">${S.art(64)}<div class="grow"><div class="b f18">${n}</div><div class="mu">${s} sett</div></div></div>`, '', 'padding:12px')).join(''), foot: S.btn('Start rutine', { size: 'l', block: true }) })),
      v('Kompakt ark', 'Åpnes som et ark over Trening, ikke egen side. Ulempe: mindre plass ved mange øvelser.', () => S.screen({ header: S.header('Trening', { big: true }), body: S.card('<b>Push</b>') + S.card('<b>Pull</b>'), tab: 'workout', extra: S.sheet(`<div class="row"><h5 class="grow">Push ${badge()}</h5>${link('Rediger')}${S.ib('x', 'mu')}</div>` + EX.map(([n, s]) => `<div class="row" style="min-height:44px">${S.art(28)}<span class="grow f14 ell">${n}</span><span class="f13 mu">${s} sett</span></div>`).join('') + S.btn('Start rutine', { block: true })) })),
      v('Start øverst', 'Startknappen ligger rett under navnet. Ulempe: lenger vei for tommelen.', () => S.screen({ header: S.header('', { plain: true, left: S.ib('x'), right: link('Rediger') }), body: titleNow() + `<div class="mu f14">5 øvelser · 16 sett</div>` + S.btn('Start rutine', { block: true }) + `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${EX.map(([n, s]) => S.card(`${S.art(48)}<div class="f14 b">${n}</div><div class="f13 mu">${s} sett</div>`, '', 'padding:10px')).join('')}</div>` })),
    ],
  });

  /* ===== Lag / rediger rutine ===== */
  const edHead = () => `<div class="hdr plain"><div class="side">${link('Avbryt')}</div><h4>Rediger rutine</h4><div class="side r">${S.btn('Lagre', { size: 's' })}</div></div>`;
  const nameFld = (o = {}) => S.field(Object.assign({ value: 'Push', clear: true }, o));
  const handle = () => `<span class="ib mu">${I('drag', 20)}</span>`;
  const step = (n, big) => `<div class="row g4">${S.ib('minus', 'fill' + (big ? ' big' : ''), 20)}<span class="m num c" style="min-width:56px">${n} sett</span>${S.ib('plus', 'fill' + (big ? ' big' : ''), 20)}</div>`;
  const eRow = ([n, s]) => `<div style="border-bottom:1px solid var(--bd);padding:6px 0"><div class="row">${handle()}${S.art(36)}<span class="grow m ell">${n}</span>${S.ib('x', 'mu', 18)}</div><div style="padding-left:52px">${step(s)}</div></div>`;
  const edNow = () => S.screen({ header: edHead(), body: nameFld() + `<div>${EX.slice(0, 4).map(eRow).join('')}</div>`, foot: S.btn('+ Legg til øvelser', { kind: 'outline', block: true }) + S.btn('Slett rutine', { kind: 'dtext', block: true }) });
  view({
    id: 'rutine-rediger', title: 'Lag / rediger rutine', source: 'modules/routines/RoutineEditorScreen.tsx', info: 'ny rutine: tom navnelinje med «Navn, f.eks. Push», øvelsesvelgeren kan ligge i samme skjerm; feil vises i rødt under navnet',
    now: edNow,
    rec: 1, why: 'Én rad per øvelse viser dobbelt så mange øvelser uten å skjule noen knapper.',
    variants: [
      v('Én rad per øvelse', 'Håndtak, navn, −/+ og ✕ på én rad, alt i ett kort. Ulempe: ikke bilde, og lange navn brytes.', () => S.screen({ header: edHead(), body: nameFld() + `<div class="card flushc">${EX.map(([n, s]) => `<div class="li" style="gap:4px;padding:6px 4px">${handle()}<div class="grow"><div class="t f14">${n}</div></div><div class="row g2">${S.ib('minus', '', 18)}<span class="num b c" style="min-width:20px">${s}</span>${S.ib('plus', '', 18)}${S.ib('x', 'mu', 18)}</div></div>`).join('')}</div><div class="f12 mu c">Tallet er antall sett. Hold inne og dra for å flytte.</div>`, foot: S.btn('+ Legg til øvelser', { kind: 'secondary', block: true }) + S.btn('Slett rutine', { kind: 'dtext', size: 's', block: true }) })),
      v('Minimal', 'Ingen knapper i listen: trykk på en rad for å endre sett eller fjerne. Ulempe: ett ekstra trykk for alt.', () => S.screen({ header: edHead(), body: nameFld() + `<div>${EX.map(([n, s], i) => `<div class="row" style="min-height:52px;border-bottom:1px solid var(--bd)">${handle()}<span class="grow ell">${n}</span><span class="mu">${s} sett</span></div>` + (i === 1 ? `<div class="row between" style="padding:6px 0 6px 44px">${step(s)}${S.btn('Fjern', { kind: 'dtext', size: 's' })}</div>` : '')).join('')}</div>` + S.btn('+ Legg til øvelser', { kind: 'text', block: true }), foot: S.btn('Slett rutine', { kind: 'dtext', block: true }) })),
      v('Store trykkflater', 'Store −/+ og hele bredden per øvelse. Ulempe: bare tre øvelser på skjermen.', () => S.screen({ header: edHead(), body: nameFld({ cls: 'big' }) + EX.slice(0, 4).map(([n, s]) => S.card(`<div class="row">${S.art(44)}<b class="grow ell">${n}</b>${S.ib('x', 'mu')}</div><div class="row between">${step(s, true)}<span class="ib big fill">${I('drag', 24)}</span></div>`)).join(''), foot: S.btn('+ Legg til øvelser', { size: 'l', kind: 'secondary', block: true }) + S.btn('Slett rutine', { kind: 'dtext', block: true }) })),
      v('Lagre nederst', 'Lagre som stor knapp nederst, slett som ikon øverst. Ulempe: slett-ikonet kan overses.', () => S.screen({ header: S.header('Rediger rutine', { left: link('Avbryt'), right: S.ib('trash', 'mu') }), body: nameFld() + `<div>${EX.slice(0, 4).map(eRow).join('')}</div>` + S.btn('+ Legg til øvelser', { kind: 'text', block: true }), foot: S.btn('Lagre', { size: 'l', block: true }) })),
      v('Kompakt tabell', 'Sett velges med brikker 2–5. Ulempe: flere enn 5 sett krever «…».', () => S.screen({ header: edHead(), body: nameFld() + EX.map(([n, s]) => S.card(`<div class="row">${handle()}<b class="grow f14 ell">${n}</b>${S.ib('x', 'mu', 18)}</div><div class="row g4">${['2', '3', '4', '5', '…'].map((x) => `<span class="chip ${+x === s ? 'on' : ''}" style="flex:1;justify-content:center;padding:0">${x}</span>`).join('')}<span class="mu f13">sett</span></div>`, '', 'padding:6px 10px;gap:4px')).join(''), foot: S.btn('+ Legg til øvelser', { kind: 'outline', size: 's', block: true }) + S.btn('Slett rutine', { kind: 'dtext', size: 's', block: true }) })),
    ],
  });

  /* ===== Meny for en rutine ===== */
  const R = [['Push', 'Benkpress, Skulderpress, Flyes'], ['Pull', 'Markløft, Nedtrekk, Roing'], ['Beindag', 'Knebøy, Beinpress, Lårcurl']];
  const tBase = () => S.screen({ header: S.header('Øktene dine', { big: true }), body: R.map(([n, x]) => S.card(`<div class="row"><div class="grow"><b>${n}</b><div class="f14 mu">${x}</div></div>${S.ib('more', 'mu')}</div>${S.btn('▶ Start', { kind: 'secondary', size: 's', block: true })}`)).join(''), tab: 'workout' });
  view({
    id: 'rutine-meny', title: 'Meny for en rutine', source: 'modules/routines/RoutineMenu.tsx', info: '«Slett» spør en gang til',
    now: () => tBase() + S.sheet(`<h5>Push</h5>${S.btn('Rediger', { kind: 'text', block: true, style: 'justify-content:flex-start;color:var(--tx)' })}${S.btn('Slett', { kind: 'dtext', block: true, style: 'justify-content:flex-start' })}`),
    rec: 1, why: 'Samme ark, men med ikoner og store rader, så du ser forskjell på Rediger og Slett uten å lese.',
    variants: [
      v('Ark med ikoner', 'Store rader med blyant og søppelbøtte. Ulempe: ingen store endringer.', () => tBase() + S.sheet(S.li({ title: 'Rediger', lead: I('pencil', 22) }) + S.li({ title: '<span class="dg">Slett</span>', lead: I('trash', 22, 'dg') }), { title: 'Push' })),
      v('Liten popup', 'Menyen dukker opp ved ⋯. Ulempe: mindre trykkflater, lenger fra tommelen.', () => tBase() + S.menu([{ title: 'Rediger', icon: 'pencil' }, { title: 'Slett', icon: 'trash', danger: true }], 'right:28px;top:160px')),
      v('To store fliser', 'To store knapper side om side. Ulempe: Slett er like stor som Rediger.', () => tBase() + S.sheet(`<h5>Push</h5><div class="row">${S.btn('Rediger', { kind: 'neutral', size: 'l', icon: 'pencil', style: 'flex:1;min-height:80px' })}${S.btn('Slett', { kind: 'neutral', size: 'l', icon: 'trash', style: 'flex:1;min-height:80px;color:var(--dg)' })}</div>${S.btn('Lukk', { kind: 'text', block: true })}`)),
      v('I kortet', 'Kortet åpnes og viser knappene, uten ark. Ulempe: innholdet under flytter seg, som du helst vil unngå.', () => S.screen({ header: S.header('Øktene dine', { big: true }), tab: 'workout', body: R.map(([n, x], i) => S.card(`<div class="row"><div class="grow"><b>${n}</b><div class="f14 mu">${x}</div></div>${S.ib(i ? 'more' : 'x', 'mu')}</div>${i ? S.btn('▶ Start', { kind: 'secondary', size: 's', block: true }) : `<div class="row">${S.btn('Rediger', { kind: 'neutral', size: 's', icon: 'pencil', style: 'flex:1' })}${S.btn('Slett', { kind: 'neutral', size: 's', icon: 'trash', style: 'flex:1;color:var(--dg)' })}</div>`}`)).join('') })),
      v('Ikoner på kortet', 'Blyant rett på kortet, sletting inne i redigeringen. Ingen meny. Ulempe: ett trykk mer for å slette.', () => S.screen({ header: S.header('Øktene dine', { big: true }), tab: 'workout', body: R.map(([n, x]) => S.card(`<div class="row"><div class="grow"><b>${n}</b><div class="f14 mu">${x}</div></div>${S.ib('pencil', 'mu')}</div>${S.btn('▶ Start', { kind: 'secondary', size: 's', block: true })}`)).join('') })),
    ],
  });

  /* ===== Ferdiglagde programmer ===== */
  const PROG = [['Push/Pull/Legs', [['Push', 'Benkpress (3 sett), Skulderpress (3 sett), Skråbenk (3 sett)', true], ['Pull', 'Markløft (3 sett), Nedtrekk (3 sett), Roing (3 sett)', false], ['Legs', 'Knebøy (4 sett), Beinpress (3 sett), Lårcurl (3 sett)', false]]], ['Upper/Lower', [['Upper', 'Benkpress (3 sett), Nedtrekk (3 sett), Roing (3 sett)', false], ['Lower', 'Knebøy (3 sett), Markløft (3 sett), Utfall (3 sett)', false]]]];
  const added = 'Lagt til i mine rutiner ✓';
  const copyB = (a, o = {}) => S.btn(a ? added : 'Kopier til mine rutiner', Object.assign({ kind: a ? 'text' : 'secondary', size: 's', off: a }, o));
  const tHead = () => S.header('Øktene dine', { big: true });
  const sec = `<div class="f18 b">Ferdiglagde</div>`;
  const progNow = () => PROG.map(([p, ds]) => S.card(`<b class="f17">${p}</b>${S.btn('Legg til hele programmet', { kind: 'outline', size: 's', block: true })}${ds.map(([d, x, a]) => `<div class="col g4" style="border-top:1px solid var(--bd);padding-top:10px"><b>${d}</b><div class="f13 mu">5 øvelser · 15 sett</div><div class="f14 mu">${x}</div>${copyB(a, { block: true })}</div>`).join('')}`)).join('');
  const tScreen = (body, extra) => S.screen({ header: tHead(), body, tab: 'workout', extra });
  const snack = () => `<div style="position:absolute;left:12px;right:12px;bottom:80px;z-index:5">${S.snack('3 rutiner lagt til')}</div>`;
  view({
    id: 'ferdiglagde', title: 'Ferdiglagde programmer', source: 'modules/routines/RoutineList.tsx', info: '«Legg til hele programmet» viser «3 rutiner lagt til · Angre»',
    now: () => tScreen(sec + progNow(), snack()),
    rec: 2, why: 'Dagene blir én rad hver, så begge programmene får plass på skjermen.',
    variants: [
      v('Som i dag, roligere', 'Kopier-knappene blir tekstknapper. Ulempe: fortsatt en lang side.', () => tScreen(sec + PROG.map(([p, ds]) => S.card(`<div class="row"><b class="grow f17">${p}</b></div>${ds.map(([d, x, a]) => `<div style="border-top:1px solid var(--bd);padding-top:8px"><b>${d}</b> <span class="f13 mu">5 øvelser · 15 sett</span><div class="f14 mu">${x}</div>${S.btn(a ? added : 'Kopier til mine rutiner', { kind: 'text', size: 's', off: a })}</div>`).join('')}${S.btn('Legg til hele programmet', { kind: 'secondary', size: 's', block: true })}`)).join(''), snack())),
      v('Rad per dag', 'Hver dag er én rad med + til høyre. Ulempe: øvelsene vises først når du trykker på raden.', () => tScreen(sec + PROG.map(([p, ds]) => `<div class="card flushc">${S.li({ title: `<b>${p}</b>`, trail: S.btn('Legg til hele programmet', { kind: 'text', size: 's', style: 'font-size:13px' }) })}${ds.map(([d, , a]) => S.li({ title: d, sub: a ? added : '5 øvelser · 15 sett', trail: a ? S.ib('check', 'pr') : S.ib('plus', 'soft') })).join('')}</div>`).join(''), snack())),
      v('Store programkort', 'Ett stort valg per program, dagene som brikker. Ulempe: kopiere én dag krever trykk på brikken, som er mindre tydelig.', () => tScreen(sec + PROG.map(([p, ds]) => S.card(`<b class="f20">${p}</b><div class="f14 mu">${ds.length} dager · trykk på en dag for å kopiere bare den</div><div class="row wrap">${ds.map(([d, , a]) => S.chip(d, { on: a, icon: a ? 'check' : 'plus' })).join('')}</div>${S.btn('Legg til hele programmet', { size: 'l', block: true })}`, '', 'padding:18px')).join(''), snack())),
      v('Egen fane', 'Faner for program øverst, én dag per kort. Ulempe: du ser ett program om gangen.', () => tScreen(S.seg(['Push/Pull/Legs', 'Upper/Lower'], 0) + PROG[0][1].map(([d, x, a]) => S.card(`<div class="row"><b class="grow">${d}</b><span class="f13 mu">5 øvelser · 15 sett</span></div><div class="f14 mu">${x}</div>${copyB(a, { block: true })}`)).join('') + S.btn('Legg til hele programmet', { block: true }), snack())),
      v('Ark', 'En rad per program som åpner et ark. Ulempe: ett ekstra trykk.', () => tScreen(sec + S.list(PROG.map(([p, ds]) => ({ title: p, sub: `${ds.length} dager`, chev: true }))), S.sheet(`<h5>Push/Pull/Legs</h5>${PROG[0][1].map(([d, x, a]) => `<div class="col g4" style="border-bottom:1px solid var(--bd);padding-bottom:8px"><div class="row"><b class="grow">${d}</b>${a ? S.pill('Lagt til ✓', 'ok') : S.btn('Kopier til mine rutiner', { kind: 'text', size: 's' })}</div><div class="f13 mu">5 øvelser · 15 sett<br>${x}</div></div>`).join('')}${S.btn('Legg til hele programmet', { block: true })}`))),
    ],
  });

  /* ===== Dialogs ===== */
  S.confirmViews({ id: 'slett-rutine', title: 'Dialog: slette rutinen?', area: 'routines', source: 'RoutineEditorScreen.tsx, RoutineList.tsx', base: edNow, head: 'Slette rutinen?', msg: '«Push» slettes. Økter du har trent fra den beholdes.', ok: 'Slett', danger: true, icon: 'trash' });
  S.confirmViews({ id: 'forkast-rutine', title: 'Dialog: forkaste endringene?', area: 'routines', source: 'RoutineEditorScreen.tsx', base: edNow, head: 'Forkaste endringene?', msg: 'Endringene i rutinen blir ikke lagret.', ok: 'Forkast', cancel: 'Fortsett å redigere', danger: true });
})();
