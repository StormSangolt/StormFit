/* Venner: finn folk, forespørsler, profiler, økt fra feeden. Oppdiktede brukere. */
(function () {
  const S = SF, I = SF.icon;
  const hdr = (t, right) => S.header(t, { left: S.btn('Tilbake', { kind: 'text', size: 's' }), right });
  const scr = (title, body, o = {}) => S.screen({ header: hdr(title, o.right), body, bodyClass: o.cls, foot: o.foot, extra: o.extra });
  const lock = I('lock', 18, 'mu');
  const people = [['K', 'Kari Eksempel', '@kari_eks'], ['O', 'ola_test', '', true], ['N', 'Nils Prøve', '@nils_prove']];
  const personLi = ([l, n, h, p], extra = {}) => Object.assign({ lead: S.av(l, 40), title: n, sub: h, trail: p ? lock : '', chev: true }, extra);
  const q = (v) => S.search('Søk på brukernavn', v);
  const flat = (items) => `<div style="margin:0 -16px">${items.map(S.li).join('')}</div>`;
  const view = (d) => S.view(Object.assign({ area: 'social' }, d));
  const hint = '<p class="mu f14 c">Skriv minst to tegn av brukernavnet.</p>';
  const reqRow = { title: 'Følgeforespørsler', val: '2', chev: true };

  view({ id: 'finn-folk', title: 'Finn folk', source: 'modules/social/UserSearchScreen.tsx',
    now: () => scr('Finn folk', q('') + flat([reqRow]) + hint),
    rec: 2, why: 'Forespørslene får et eget tydelig kort, og søkeresultatene ser ut som resten av appen.',
    variants: [
      { name: 'Nær i dag', note: 'Søk øverst, forespørsler og treff som flate rader. Ulempe: tomt og litt uferdig før du skriver.', html: () => scr('Finn folk', q('ka') + flat(people.map((p) => personLi(p)))) },
      { name: 'Kort', note: 'Forespørsler i eget kort med antall, treff samlet i ett kort. Ulempe: én kant mer å se på.', html: () => scr('Finn folk', q('') + S.list([Object.assign({ lead: S.av('2', 40) }, reqRow, { val: '', sub: '2 venter på svar' })]) + '<div class="sec">Treff</div>' + S.list(people.map((p) => personLi(p)))) },
      { name: 'Veldig enkel', note: 'Forespørsler er bare et ikon med tall i toppen. Ulempe: lettere å overse.', html: () => scr('Finn folk', q('ka') + flat(people.map((p) => ({ title: p[1], sub: p[2], trail: p[3] ? lock : '' }))), { right: `${S.ib('userplus', 'pr')}${S.pill('2', 'pr')}` }) },
      { name: 'Store treffpunkt', note: 'Store bilder og rader, søket nede ved tommelen. Ulempe: færre treff synlig.', html: () => scr('Finn folk', S.card(S.li(personLi(['K', 'Kari Eksempel', '@kari_eks'], { lead: S.av('K', 56) })), 'flushc') + S.card(S.li(personLi(['O', 'ola_test', '', true], { lead: S.av('O', 56) })), 'flushc'), { foot: S.btn('Følgeforespørsler (2)', { kind: 'secondary', block: true, size: 'l' }) + `<div class="fld big">${I('search', 22, 'mu')}<span class="v">ka</span>${I('x', 18, 'mu')}</div>` }) },
      { name: 'Kompakt', note: 'Navn og brukernavn på én linje. Ulempe: lange navn blir kuttet.', html: () => scr('Finn folk', q('ka') + S.card([['Følgeforespørsler', '2'], ['Kari Eksempel', '@kari_eks'], ['ola_test', 'privat'], ['Nils Prøve', '@nils_prove']].map(([a, b]) => `<div class="li tight"><span class="grow ell m">${a}</span><span class="mu f14">${b}</span>${I('right', 16, 'mu')}</div>`).join(''), 'flushc')) },
    ] });

  const reqs = [['M', 'Mina Test', '@mina_t'], ['P', 'per_eksempel', '']];
  const yes = (o = {}) => S.btn('Godta', Object.assign({ size: 's' }, o));
  const no = (o = {}) => S.btn('Avslå', Object.assign({ kind: 'text', size: 's' }, o));
  const who = (p, size = 40) => `${S.av(p[0], size)}<div class="grow"><div class="m ell">${p[1]}</div><div class="mu f14 ell">${p[2]}</div></div>`;
  view({ id: 'foresporsler', title: 'Følgeforespørsler', source: 'modules/social/FollowRequestsScreen.tsx',
    info: 'etter svar står det «Godtatt» eller «Avslått» på raden',
    now: () => scr('Følgeforespørsler', reqs.map((p) => `<div class="row" style="min-height:56px">${who(p)}${yes()}${no()}</div>`).join('') + `<div class="row" style="min-height:56px">${who(['S', 'Siv Prøve', '@siv_p'])}<span class="mu f14">Godtatt</span></div>`),
    rec: 1, why: 'Knappene har egen linje, så navn aldri kuttes og ingenting hopper når du har svart.',
    variants: [
      { name: 'Kort per person', note: 'Navn øverst, to like brede knapper under. Ulempe: høyere rader.', html: () => scr('Følgeforespørsler', reqs.map((p) => S.card(`<div class="row">${who(p)}</div><div class="row">${yes({ style: 'flex:1' })}${S.btn('Avslå', { kind: 'neutral', size: 's', style: 'flex:1' })}</div>`)).join('') + S.card(`<div class="row">${who(['S', 'Siv Prøve', '@siv_p'])}</div><div class="row jc" style="min-height:44px"><span class="ok b f14">Godtatt</span></div>`)) },
      { name: 'Veldig enkel', note: 'Bare to runde ikonknapper. Ulempe: ikonene må forstås uten tekst.', html: () => scr('Følgeforespørsler', reqs.map((p) => `<div class="row" style="min-height:64px">${who(p)}${S.ib('check', 'soft')}${S.ib('x', 'fill')}</div><div class="hr"></div>`).join('')) },
      { name: 'Store knapper', note: 'Én person om gangen med stort bilde. Ulempe: tregt hvis mange venter.', html: () => scr('Følgeforespørsler', `<div class="col c g12" style="align-items:center;padding-top:40px">${S.av('M', 96)}<div class="f20 b">Mina Test</div><div class="mu">@mina_t</div><div class="mu f13">1 av 2</div></div>`, { foot: S.btn('Godta', { block: true, size: 'l' }) + S.btn('Avslå', { kind: 'neutral', block: true, size: 'l' }) }) },
      { name: 'Kompakt liste', note: 'Ett samlet kort, tekstknapper til høyre. Ulempe: smalt for lange navn.', html: () => scr('Følgeforespørsler', S.card(reqs.map((p) => `<div class="li tight"><span class="grow ell m">${p[1]}</span>${S.btn('Godta', { kind: 'text', size: 's' })}${S.btn('Avslå', { kind: 'dtext', size: 's' })}</div>`).join(''), 'flushc')) },
      { name: 'Sveip', note: 'Sveip raden for å svare, knappene finnes også ved trykk. Ulempe: sveip er skjult for nye brukere.', html: () => scr('Følgeforespørsler', `<p class="mu f13">Sveip eller trykk for å svare.</p><div class="row g0" style="background:var(--oks);border-radius:14px"><span class="ok b" style="width:80px;text-align:center">Godta</span><div class="card row grow" style="flex-direction:row;align-items:center">${who(reqs[0])}</div></div>` + S.card(`<div class="row">${who(reqs[1])}${S.ib('more', 'mu')}</div><div class="row end">${yes()}${no()}</div>`)) },
    ] });

  /* ---- another user's profile ---- */
  const identity = (size = 64) => `<div class="row g12">${S.av('K', size)}<div class="grow"><div class="f20 b">Kari Eksempel</div><div class="mu f14">@kari_eks</div></div></div>`;
  const totals = () => S.metrics([['86', 'Økter totalt'], ['42 100 kg', 'Ca. volum, 30 dager']]);
  const tabs = (i) => S.seg(['Økter', 'Statistikk'], i);
  const unf = (o = {}) => S.btn('Slutt å følge', Object.assign({ kind: 'text', size: 's' }, o));
  const work = [['lør. 20. des., 10:15', '54 min · ca. 4 210 kg · 16 sett', ['4 × Benkpress', '3 × Skråbenk manualer', '3 × Kabelflyes']], ['to. 18. des., 17:40', '1 t 2 min · ca. 5 020 kg · 18 sett', ['4 × Knebøy', '4 × Rumensk markløft']]];
  const wRows = () => work.map(([d, s, e], i) => `${i ? '<div class="hr"></div>' : ''}<div class="col g4" style="padding:6px 0"><div class="mu f14">${d}</div><div class="b">${s}</div>${e.map((x) => `<div class="mu f14">${x}</div>`).join('')}</div>`).join('');
  const wCards = () => work.map(([d, s, e]) => S.card(`<div class="row between"><b>${d}</b>${I('right', 18, 'mu')}</div><div class="f14">${s}</div><div class="mu f14">${e.join(' · ')}</div>`)).join('');
  view({ id: 'bruker-okter', title: 'Profilen til en annen: økter', source: 'modules/social/UserProfileScreen.tsx',
    info: 'flere økter lastes når du blar ned',
    now: () => scr('Profil', identity() + `<div class="row jc">${unf({ size: '' })}</div>` + totals() + tabs(0) + wRows()),
    rec: 2, why: 'Følg-knappen står ved navnet og tar ikke en egen linje, og hver økt blir ett trykkbart kort.',
    variants: [
      { name: 'Nær i dag', note: 'Samme rekkefølge, men økter i kort. Ulempe: øktene begynner langt nede.', html: () => scr('Profil', identity() + S.btn('Slutt å følge', { kind: 'neutral', block: true, size: 's' }) + S.card(totals()) + tabs(0) + wCards()) },
      { name: 'Knapp ved navnet', note: 'Slutt å følge til høyre for navnet, faner med strek. Ulempe: trangt ved lange navn.', html: () => scr('Profil', `<div class="row g12">${S.av('K', 56)}<div class="grow"><div class="f18 b ell">Kari Eksempel</div><div class="mu f14">@kari_eks</div></div>${S.btn('Følger ✓', { kind: 'neutral', size: 's' })}</div><p class="mu f13 r" style="margin-top:-6px">Trykk for å slutte å følge</p>` + totals() + S.tabs(['Økter', 'Statistikk'], 0) + wCards()) },
      { name: 'Veldig enkel', note: 'Bare navn, to tall og datoliste; Slutt å følge nederst. Ulempe: øvelsene vises først når du åpner økten.', html: () => scr('Profil', identity(48) + '<div class="mu f14">86 økter · ca. 42 100 kg siste 30 dager</div>' + tabs(0) + flat(work.map(([d, s]) => ({ title: d, sub: s, chev: true }))) + `<div class="row jc">${unf()}</div>`) },
      { name: 'Store kort', note: 'Store tall og høye øktkort. Ulempe: bare to økter synlig.', html: () => scr('Profil', `<div class="col" style="align-items:center">${S.av('K', 88)}<div class="f24 b">Kari Eksempel</div><div class="mu">@kari_eks</div></div>` + `<div class="row">${[['86', 'Økter totalt'], ['42 100', 'kg, 30 dager']].map(([a, b]) => S.card(`<div class="f28 b c">${a}</div><div class="mu f13 c">${b}</div>`, 'grow')).join('')}</div>` + tabs(0) + wCards(), { foot: S.btn('Slutt å følge', { kind: 'neutral', block: true, size: 'l' }) }) },
      { name: 'Kompakt', note: 'Alt om personen i ett kort, én linje per økt. Ulempe: mindre luft og færre detaljer.', html: () => scr('Profil', S.card(`<div class="row">${S.av('K', 44)}<div class="grow"><div class="b">Kari Eksempel</div><div class="mu f13">@kari_eks</div></div>${unf()}</div><div class="hr"></div>` + totals()) + tabs(0) + S.card([...work, ...work].map(([d, s, e]) => `<div class="li tight"><div class="grow"><div class="m f14">${d}</div><div class="mu f13">${s}</div></div>${I('right', 16, 'mu')}</div>`).join(''), 'flushc')) },
    ] });

  const ex = [['Benkpress', '24 økter', '80 kg × 5', '12 (60 kg)'], ['Knebøy', '19 økter', '105 kg × 3', '10 (80 kg)'], ['Nedtrekk', '17 økter', '65 kg × 8', '14 (50 kg)']];
  const bars = () => S.barchart([2, 3, 1, 3, 4, 2, 3, 3], ['', '3. nov', '', '17. nov', '', '1. des', '', '15. des']);
  const exRows = () => ex.map(([n, c, h, r]) => `<div class="col g2" style="padding:6px 0;border-top:1px solid var(--bd)"><div class="row between"><b>${n}</b><span class="mu f14">${c}</span></div><div class="mu f14">Tyngste vekt: ${h}</div><div class="mu f14">Flest reps: ${r}</div></div>`).join('');
  const sec = (t) => `<div class="sec">${t}</div>`;
  view({ id: 'bruker-statistikk', title: 'Profilen til en annen: statistikk', source: 'modules/social/ProfileStats.tsx',
    now: () => scr('Profil', identity() + `<div class="row jc">${unf({ size: '' })}</div>` + totals() + tabs(1) + sec('Økter per uke') + bars() + sec('Mest trente øvelser') + exRows()),
    rec: 1, why: 'Graf og øvelser er delt i to kort, så det er lett å finne fram uten at noe er borte.',
    variants: [
      { name: 'Kort', note: 'Graf og øvelser i hvert sitt kort. Ulempe: litt mer blaing.', html: () => scr('Profil', `<div class="row">${S.av('K', 48)}<div class="grow"><b>Kari Eksempel</b><div class="mu f13">@kari_eks</div></div>${unf()}</div>` + S.card(totals()) + tabs(1) + S.card(sec('Økter per uke') + bars()) + S.card(sec('Mest trente øvelser') + exRows())) },
      { name: 'Veldig enkel', note: 'Ingen graf-ramme, én linje per øvelse. Ulempe: flest reps står i liten skrift.', html: () => scr('Profil', identity(48) + tabs(1) + totals() + bars() + flat(ex.map(([n, c, h, r]) => ({ title: n, sub: `${c} · flest reps ${r}`, val: h }))) + `<div class="row jc">${unf()}</div>`) },
      { name: 'Store tall', note: 'Rekordene i stor skrift. Ulempe: bare to øvelser synlig.', html: () => scr('Profil', identity(56) + tabs(1) + S.card(sec('Økter per uke') + bars()) + ex.slice(0, 2).map(([n, c, h, r]) => S.card(`<div class="row between"><b>${n}</b><span class="mu f14">${c}</span></div><div class="row"><div class="grow"><div class="f24 b">${h}</div><div class="mu f13">Tyngste vekt</div></div><div class="grow"><div class="f24 b">${r}</div><div class="mu f13">Flest reps</div></div></div>`)).join(''), { foot: S.btn('Slutt å følge', { kind: 'neutral', block: true, size: 'l' }) }) },
      { name: 'Tabell', note: 'Øvelsene som tabell, lett å sammenligne. Ulempe: smale kolonner på små telefoner.', html: () => scr('Profil', `<div class="row">${S.av('K', 44)}<div class="grow"><b>Kari Eksempel</b></div>${unf()}</div>` + totals() + tabs(1) + bars() + S.card(`<div class="row f12 b mu" style="min-height:32px;padding:0 10px"><span class="grow">Øvelse</span><span style="width:56px" class="r">Økter</span><span style="width:76px" class="r">Tyngste</span><span style="width:76px" class="r">Flest reps</span></div>` + ex.map(([n, c, h, r]) => `<div class="row f13" style="min-height:44px;border-top:1px solid var(--bd);padding:0 10px"><span class="grow ell m">${n}</span><span style="width:56px" class="r">${parseInt(c, 10)}</span><span style="width:76px" class="r">${h}</span><span style="width:76px" class="r">${r}</span></div>`).join(''), 'flushc')) },
      { name: 'Øvelser først', note: 'Øvelsene øverst, grafen nederst. Ulempe: du må bla for å se hvor ofte personen trener.', html: () => scr('Profil', identity(56) + unf() + tabs(1) + sec('Mest trente øvelser') + exRows() + sec('Økter per uke') + bars() + totals()) },
    ] });

  const privNote = `<div class="row top">${lock}<p class="mu f14 lh grow">Profilen er privat. Øktene vises først når du er godtatt som følger.</p></div>`;
  view({ id: 'bruker-privat', title: 'Privat profil', source: 'modules/social/UserProfileScreen.tsx, FollowButton.tsx',
    info: 'etter «Følg»: «Forespørselen er sendt …» og «Trekk tilbake forespørselen»',
    now: () => scr('Profil', identity() + privNote + S.btn('Følg', { block: true })),
    rec: 2, why: 'Låsen forklarer hele siden, og knappen står fast på samme sted før og etter at du har spurt.',
    variants: [
      { name: 'Forespørsel sendt', note: 'Som i dag, vist etter «Følg». Ulempe: mye tomt under.', html: () => scr('Profil', identity() + `<div class="row top">${lock}<p class="mu f14 lh grow" style="min-height:40px">Forespørselen er sendt. Øktene vises først når den er godtatt.</p></div>` + S.btn('Trekk tilbake forespørselen', { kind: 'text', block: true })) },
      { name: 'Midtstilt lås', note: 'Stort bilde, lås i kort, knapp under. Ulempe: tar mye plass for lite innhold.', html: () => scr('Profil', `<div class="col" style="align-items:center;padding-top:24px">${S.av('K', 96)}<div class="f20 b">Kari Eksempel</div><div class="mu">@kari_eks</div></div>` + S.card(`<div class="col c" style="align-items:center">${I('lock', 28, 'mu')}<b>Privat profil</b><p class="mu f14 lh">Profilen er privat. Øktene vises først når du er godtatt som følger.</p></div>`) + S.btn('Følg', { block: true })) },
      { name: 'Veldig enkel', note: 'Bare navn og en liten knapp ved siden av. Ulempe: forklaringen er lett å overse.', html: () => scr('Profil', `<div class="row">${S.av('K', 48)}<div class="grow"><div class="b">Kari Eksempel</div><div class="mu f13">@kari_eks ${I('lock', 13)}</div></div>${S.btn('Følg', { size: 's' })}</div><p class="mu f13">Profilen er privat. Øktene vises først når du er godtatt som følger.</p>`) },
      { name: 'Stor knapp nede', note: 'Knappen ved tommelen. Ulempe: langt fra teksten den hører til.', html: () => scr('Profil', identity() + privNote, { foot: S.btn('Følg', { block: true, size: 'l', icon: 'userplus' }) }) },
      { name: 'Godtatt følger', note: 'Kompakt, vist når du er godtatt: liten låsemerkelapp. Ulempe: merkelappen forklarer lite.', html: () => scr('Profil', identity(56) + `<div class="row">${S.pill(I('lock', 12) + ' Privat · du er godtatt som følger')}<span class="sp"></span>${unf()}</div>` + totals() + tabs(0) + wCards()) },
    ] });

  /* ---- workout from the feed ---- */
  const fx = [['Benkpress', [['O', '40 kg × 10', 'Oppvarming'], ['1', '70 kg × 8'], ['2', '70 kg × 8'], ['3', '72,5 kg × 6']]], ['Skråbenk manualer', [['1', '26 kg × 10'], ['2', '26 kg × 9'], ['F', '26 kg × 7', 'Failure']]], ['Dips', [['1', '12 reps'], ['2', '10 reps']]]];
  const author = () => `<div class="row">${S.av('K', 40)}<div class="grow"><div class="b">Kari Eksempel</div><div class="mu f13">lør. 20. des., 10:15</div></div></div>`;
  const summary = '<div class="f14 b">54 min · ca. 4 210 kg · 9 sett</div><div class="f14">Rolig økt, godt trykk i dag.</div>';
  const setLines = (sets) => sets.map(([n, v, k]) => `<div class="row" style="min-height:28px"><span class="mu" style="width:24px">${n}</span><span class="grow num">${v}</span>${k ? `<span class="f13 ${n === 'O' ? 'wn' : 'mu'}">${k}</span>` : ''}</div>`).join('');
  view({ id: 'feed-okt', title: 'Økt fra feeden', source: 'modules/social/FeedWorkoutScreen.tsx',
    now: () => scr('Økt', author() + summary + fx.map(([n, s]) => `<div class="col g2"><b>${n}</b>${setLines(s)}</div>`).join('')),
    rec: 1, why: 'Samme kortstil som øktskjermen du liker, med bilde av øvelsen og alle sett synlige.',
    variants: [
      { name: 'Øvelseskort', note: 'Hver øvelse i et kort med figur. Ulempe: litt lengre side.', html: () => scr('Økt', author() + S.card(S.metrics([['54 min', 'Tid'], ['4 210', 'ca. kg'], ['9', 'Sett']])) + '<div class="f14">Rolig økt, godt trykk i dag.</div>' + fx.map(([n, s]) => S.card(`<div class="row">${S.art()}<b class="grow">${n}</b></div>` + setLines(s))).join('')) },
      { name: 'Veldig enkel', note: 'Én linje per øvelse med alle sett. Ulempe: vanskeligere å lese sett for sett.', html: () => scr('Økt', author() + summary + flat(fx.map(([n, s]) => ({ title: n, sub: s.map(([m, v, k]) => v + (k ? ` (${k.toLowerCase()})` : '')).join(' · ') })))) },
      { name: 'Stor skrift', note: 'Store tall, lett å lese på treningssenteret. Ulempe: mye blaing.', html: () => scr('Økt', author() + summary + fx.map(([n, s]) => `<div class="col g4"><div class="f20 b">${n}</div>${s.map(([m, v, k]) => `<div class="row f20" style="min-height:44px;border-top:1px solid var(--bd)"><span class="mu" style="width:32px">${m}</span><span class="grow num b">${v}</span>${k ? `<span class="f14 mu">${k}</span>` : ''}</div>`).join('')}</div>`).join('')) },
      { name: 'Kompakt brikker', note: 'Settene som små brikker. Ulempe: brikkene brytes ulikt fra øvelse til øvelse.', html: () => scr('Økt', author() + summary + S.card(fx.map(([n, s]) => `<div class="col g6" style="padding:8px 12px;border-bottom:1px solid var(--bd)"><b class="f14">${n}</b><div class="row wrap g4">${s.map(([m, v, k]) => S.pill(`${k ? m + ' · ' : ''}${v}`, m === 'O' ? 'wn' : '')).join('')}</div></div>`).join(''), 'flushc')) },
      { name: 'Lukkede øvelser', note: 'Pil viser og skjuler sett, som i egen økt. Ulempe: ett trykk mer for å se alt.', html: () => scr('Økt', author() + summary + fx.map(([n, s], i) => S.card(`<div class="row">${S.art()}<div class="grow"><b>${n}</b><div class="mu f13">${s.length} sett</div></div>${S.ib(i ? 'down' : 'up', 'mu')}</div>` + (i ? '' : setLines(s)))).join('')) },
    ] });

  /* ---- failures ---- */
  const off = 'Sjekk at du har nett, og prøv igjen.<br>Feilkode: SP-SOCIAL-001';
  const retry = (o) => S.btn('Prøv igjen', o);
  view({ id: 'sosial-feil', title: 'Får ikke kontakt / økten finnes ikke', source: 'modules/social/LoadFailed.tsx, FeedWorkoutScreen.tsx',
    info: 'samme boks brukes for «Noe gikk galt», «Fant ikke profilen» og «Økten finnes ikke»',
    now: () => scr('Økt', S.empty('cloud', 'Får ikke kontakt', off, 'Prøv igjen')),
    rec: 1, why: 'Rolig og midt på skjermen, med koden liten nederst.',
    variants: [
      { name: 'Midt på skjermen', note: 'Kort midtstilt, koden som liten tekst. Ulempe: dekker hele siden.', html: () => scr('Økt', S.card(`<div class="col c" style="align-items:center;padding:12px 0">${I('cloud', 32, 'mu')}<b>Får ikke kontakt</b><p class="mu f14">Sjekk at du har nett, og prøv igjen.</p>${retry({ size: 's' })}<p class="mu f12">Feilkode: SP-SOCIAL-001</p></div>`), { cls: 'center' }) },
      { name: 'Veldig enkel', note: 'Bare tekst og tekstknapp. Ulempe: ser lett ut som en tom side.', html: () => scr('Økt', `<div class="col c" style="align-items:center"><b>Får ikke kontakt</b><p class="mu f14 lh">${off}</p>${retry({ kind: 'text' })}</div>`, { cls: 'center' }) },
      { name: 'Stor knapp nede', note: 'Knappen ved tommelen. Ulempe: stor avstand til forklaringen.', html: () => scr('Økt', `<div class="col c" style="align-items:center">${S.av('!', 72)}<div class="f20 b">Får ikke kontakt</div><p class="mu lh">${off}</p></div>`, { cls: 'center', foot: retry({ block: true, size: 'l' }) }) },
      { name: 'Stripe øverst', note: 'Kompakt stripe, resten av siden blir stående. Ulempe: mindre tydelig når alt er tomt.', html: () => scr('Profil', `<div class="card warn row" style="flex-direction:row;align-items:center"><div class="grow"><b>Får ikke kontakt</b><div class="f13">Sjekk nettet. SP-SOCIAL-001</div></div>${retry({ kind: 'text', size: 's' })}</div>` + identity()) },
      { name: 'Økten finnes ikke', note: 'Egen forklaring med vei tilbake. Ulempe: gjentar Tilbake-knappen i toppen.', html: () => scr('Økt', S.empty('help', 'Økten finnes ikke', 'Den kan være slettet eller gjort privat.', 'Tilbake'), { cls: 'center' }) },
    ] });
})();
