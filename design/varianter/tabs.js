/* Hjem, Trening, Profil and the tab bar. Invented sample data only. */
(function () {
  const S = SF, I = SF.icon;
  const v = (name, note, html, glass) => ({ name, note, html, glass });
  const view = (o) => S.view(Object.assign({ area: 'tabs' }, o));
  const exl = (list, art) => `<div class="col g4">${list.map((e) => `<div class="row">${art ? S.art(28) : ''}<span class="f14 mu ell">${e}</span></div>`).join('')}</div>`;
  const note = (t) => `<div class="f15">${t}</div>`;
  const findBtn = () => S.btn('Finn folk', { kind: 'text', size: 's', icon: 'search' });

  /* ===== Hjem ===== */
  const FEED = [
    { u: 'lina_demo', l: 'L', d: 'fre. 25. des., 17:10', t: 'Rolig juleøkt.', s: ['52 min', 'ca. 4 820 kg', '16 sett'], e: ['4 × Knebøy (stang)', '3 × Benkpress', '3 × Nedtrekk', '2 × Planke'] },
    { u: 'per_eksempel', l: 'P', d: 'tor. 24. des., 09:05', t: '', s: ['1 t 4 min', 'ca. 6 310 kg', '19 sett'], e: ['5 × Markløft', '4 × Skulderpress', '4 × Roing', '3 × Bicepscurl'] },
    { u: 'testbruker', l: 'T', d: 'ons. 23. des., 18:42', t: '', s: ['38 min', '12 sett'], e: ['3 × Armhevinger', '3 × Pull-up', '3 × Utfall'] },
  ];
  const author = (f, size = 40) => `<div class="row g12">${S.av(f.l, size)}<div class="grow"><div class="b">${f.u}</div><div class="f14 mu">${f.d}</div></div></div>`;
  const stats = (f) => `<div class="f14 pr m">${f.s.join(' · ')}</div>`;
  const feedRow = (f, i) => `<div class="col" style="padding-bottom:4px;${i ? 'border-top:1px solid var(--bd);padding-top:14px' : ''}">${author(f)}${f.t ? note(f.t) : ''}${stats(f)}${exl(f.e)}</div>`;
  const homeHead = () => S.header('Hjem', { big: true, right: findBtn() });
  const home = (body, o = {}) => S.screen(Object.assign({ header: homeHead(), body, tab: 'home' }, o));
  view({
    id: 'hjem', title: 'Hjem', source: 'app/(tabs)/index.tsx, FeedList.tsx', info: 'dra ned for å oppdatere; trykk på person → profil, på økten → hele økten',
    now: () => home(FEED.map(feedRow).join('')),
    rec: 1, why: 'Kort skiller øktene tydelig og gjør Hjem lik resten av appen, uten å flytte noe du er vant til.',
    variants: [
      v('Kort per økt', 'Hver økt i et rolig kort, som på øktskjermen. Ulempe: litt færre økter synlig.', () => home(FEED.map((f) => S.card(author(f) + (f.t ? note(f.t) : '') + stats(f) + exl(f.e))).join(''))),
      v('Minimal', 'Én linje per økt, detaljene kommer når du trykker. Ulempe: øvelsene synes ikke i feeden.', () => S.screen({
        header: S.header('Hjem', { big: true, right: S.ib('search', 'pr') }), tab: 'home', bodyClass: 'flush',
        body: `<div>${FEED.concat(FEED).map((f, i) => S.li({ title: f.u, sub: `${f.d.split(',')[0]} · ${f.s.join(' · ')}`, lead: S.av(f.l, 40), chev: true })).join('')}</div>`,
      })),
      v('Store flater', 'Store tall og stor «Finn folk»-knapp, lett å lese på armlengdes avstand. Ulempe: bare 1–2 økter på skjermen.', () => S.screen({
        header: S.header('Hjem', { big: true }), tab: 'home',
        body: FEED.slice(0, 2).map((f) => S.card(author(f, 52) + (f.t ? note(f.t) : '') + `<div class="hr"></div>${S.metrics(f.s.map((x, i) => [x.replace('ca. ', ''), ['Tid', f.s.length === 3 ? 'Volum (ca.)' : 'Sett', 'Sett'][i]]))}<div class="hr"></div>` + f.e.map((e) => `<div class="row">${S.art(40)}<span>${e}</span></div>`).join(''), '', 'gap:12px')).join(''),
        foot: S.btn('Finn folk', { kind: 'secondary', size: 'l', icon: 'search', block: true }),
      })),
      v('Kompakt', 'Små rader med to øvelser og «+ flere». Ulempe: tett og mindre luftig.', () => S.screen({
        header: S.header('Hjem', { right: S.ib('search', 'pr') }), tab: 'home',
        body: FEED.concat(FEED.slice(0, 2)).map((f) => S.card(`<div class="row">${S.av(f.l, 32)}<b class="grow f15">${f.u}</b><span class="f12 mu">${f.d.split(',')[0]}</span></div><div class="f13 pr m">${f.s.join(' · ')}</div><div class="f13 mu ell">${f.e.slice(0, 2).join(', ')} + ${f.e.length - 2} til</div>`, '', 'padding:10px;gap:4px')).join(''),
      })),
      v('Glass', 'Flytende overskrift og fanelinje av glass over feeden. Ulempe: ekte glass bare på iPhone med iOS 26+.', () => S.screen({
        header: S.header('Hjem', { big: true, right: findBtn() }), tab: 'home',
        body: FEED.map((f) => S.card(author(f) + (f.t ? note(f.t) : '') + stats(f) + exl(f.e))).join(''),
      }), 'glass'),
    ],
  });

  /* ===== Hjem tom ===== */
  const EMPTY = 'Økter fra folk du følger dukker opp her.';
  view({
    id: 'hjem-tom', title: 'Hjem uten økter', source: 'app/(tabs)/index.tsx',
    now: () => home(`<div class="card c" style="align-items:center;gap:14px;padding:28px 22px"><span class="av" style="width:48px;height:48px;border-radius:16px">${I('home', 24)}</span><p class="mu lh">${EMPTY}</p></div>`),
    rec: 1, why: 'Et tomt Hjem bør vise neste steg, og her er det ett tydelig trykk unna.',
    variants: [
      v('Kort med knapp', 'Samme kort, med «Finn folk» inne i det. Ulempe: knappen finnes to steder.', () => home(S.empty('userplus', 'Finn folk å følge', EMPTY, 'Finn folk'))),
      v('Bare tekst', 'Ingen boks, bare en rolig setning midt på. Ulempe: kan se ut som noe mangler.', () => home(`<p class="mu c lh">${EMPTY}</p>`, { bodyClass: 'center' })),
      v('Stor knapp nederst', 'Stor «Finn folk» rett over fanelinjen. Ulempe: mye tom plass over.', () => S.screen({ header: S.header('Hjem', { big: true }), tab: 'home', bodyClass: 'center', body: `<div class="col c g16" style="align-items:center"><span class="av" style="width:72px;height:72px">${I('home', 34)}</span><p class="f18 lh">${EMPTY}</p></div>`, foot: S.btn('Finn folk', { size: 'l', icon: 'search', block: true }) })),
      v('Liten rad', 'Kompakt rad øverst som går til søket. Ulempe: lite innbydende.', () => home(S.list([{ title: 'Finn folk', sub: EMPTY, lead: I('userplus', 22, 'pr'), chev: true }]))),
      v('Start-snarvei', 'Tilbyr også å starte en økt, så Hjem aldri er en blindvei. Ulempe: ny snarvei som gjentar Trening.', () => home(S.empty('userplus', 'Ingen økter her ennå', EMPTY, 'Finn folk') + S.card(`<b>Vil du starte nå?</b>${S.btn('Start tom økt', { kind: 'secondary', block: true })}`))),
    ],
  });

  /* ===== Velg brukernavn ===== */
  const HINT = '3–20 tegn: a–z, 0–9 og _. Andre brukere kan finne deg med dette navnet.';
  const nameFld = (cls = 'outline') => S.field({ placeholder: 'Brukernavn', cls });
  const promptNow = () => S.card(`<b class="f15">Velg brukernavn</b><div class="f12 mu">${HINT}</div>${nameFld()}${S.btn('Lagre brukernavn', { block: true })}${S.btn('Senere', { kind: 'text', size: 's' })}`);
  const feedBelow = () => FEED.slice(0, 2).map(feedRow).join('');
  view({
    id: 'velg-brukernavn', title: 'Kort: velg brukernavn', source: 'modules/profile/UsernamePrompt.tsx', info: 'vises på Hjem for den som mangler brukernavn',
    now: () => home(promptNow() + feedBelow()),
    rec: 1, why: 'Fylt felt og knappene på én linje gir et lavere kort, så feeden synes med en gang.',
    variants: [
      v('Lavere kort', 'Rolig fylt felt, «Senere» og «Lagre brukernavn» på samme linje. Ulempe: «Senere» står nær hovedknappen.', () => home(S.card(`<b>Velg brukernavn</b><div class="f13 mu">${HINT}</div>${nameFld('')}<div class="row between">${S.btn('Senere', { kind: 'text', size: 's' })}${S.btn('Lagre brukernavn', { size: 's' })}</div>`) + feedBelow())),
      v('Minimal linje', 'Én rad som åpner et ark for å skrive navnet. Ulempe: ett ekstra trykk.', () => home(`<div class="card flushc">${S.li({ title: 'Velg brukernavn', sub: 'Så andre kan finne deg', lead: I('userplus', 22, 'pr'), trail: S.ib('x', 'mu') })}</div>` + feedBelow())),
      v('Bunnark med store felt', 'Kommer opp nedenfra med stort felt og stor knapp. Ulempe: stopper deg idet du åpner appen.', () => home(feedBelow(), { extra: S.sheet(`<h5>Velg brukernavn</h5><p class="mu f14 lh">${HINT}</p>${S.field({ placeholder: 'Brukernavn', cls: 'big' })}${S.btn('Lagre brukernavn', { size: 'l', block: true })}${S.btn('Senere', { kind: 'text', block: true })}`) })),
      v('Kompakt felt + knapp', 'Felt og «Lagre» side om side. Ulempe: forklaringen blir kort tekst i liten skrift.', () => home(S.card(`<div class="row between"><b class="f15">Velg brukernavn</b>${S.ib('x', 'mu')}</div><div class="row"><div class="grow">${nameFld('')}</div>${S.btn('Lagre brukernavn', { size: 's' })}</div><div class="f12 mu">${HINT}</div>`, '', 'padding:10px') + feedBelow())),
      v('Nederst over fanene', 'Kortet ligger nederst, nær tommelen. Ulempe: dekker litt av feeden til du svarer.', () => S.screen({ header: homeHead(), body: feedBelow(), tab: 'home', foot: promptNow() })),
    ],
  });

  /* ===== Trening ===== */
  const R = [
    { n: 'Push', t: true, x: 'Benkpress, Skulderpress, Skråbenk manualer, Flyes, Triceps pushdown', c: 5, s: 16, last: 'i går' },
    { n: 'Pull', t: true, x: 'Markløft, Nedtrekk, Sittende roing, Face pull, Bicepscurl', c: 5, s: 14, last: 'søn.' },
    { n: 'Beindag', t: false, x: 'Knebøy, Beinpress, Lårcurl, Leggpress', c: 4, s: 13, last: 'fre.' },
  ];
  const badge = () => S.pill('Ferdiglaget', 'pr');
  const rName = (r) => `<div class="row g6"><b class="ell">${r.n}</b>${r.t ? badge() : ''}</div>`;
  const startB = (o = {}) => S.btn('▶ Start', Object.assign({ kind: 'secondary', size: 's' }, o));
  const more = () => S.ib('more', 'mu');
  const rCard = (r) => S.card(`<div class="row top"><div class="grow">${rName(r)}<div class="f14 mu" style="margin-top:4px">${r.x}</div></div>${more()}</div>${startB({ block: true })}`);
  const tHead = () => `<div style="padding-top:8px"><div class="kicker">Treningsrom</div><div class="f28 b">Øktene dine</div></div>`;
  const startPanel = () => S.card(`<b>Vil du starte nå?</b>${S.btn('Start tom økt →', { block: true })}`);
  const newR = () => S.btn('+ Ny rutine', { kind: 'outline', block: true });
  const sect = (t) => `<div class="f18 b" style="margin-top:4px">${t}</div>`;
  const PROGRAMS = [['Push/Pull/Legs', ['Push', 'Pull', 'Legs']], ['Upper/Lower', ['Upper', 'Lower']]];
  const EXS = { Push: 'Benkpress (3 sett), Skulderpress (3 sett), Skråbenk (3 sett)', Pull: 'Markløft (3 sett), Nedtrekk (3 sett), Roing (3 sett)', Legs: 'Knebøy (4 sett), Beinpress (3 sett), Lårcurl (3 sett)', Upper: 'Benkpress (3 sett), Nedtrekk (3 sett), Roing (3 sett)', Lower: 'Knebøy (3 sett), Markløft (3 sett), Utfall (3 sett)' };
  const dayCard = (d, added) => `<div class="col g4" style="border-top:1px solid var(--bd);padding-top:10px"><b>${d}</b><div class="f13 mu">5 øvelser · 15 sett</div><div class="f14 mu">${EXS[d]}</div>${S.btn(added ? 'Lagt til i mine rutiner ✓' : 'Kopier til mine rutiner', { kind: added ? 'text' : 'secondary', size: 's', block: true, off: added })}</div>`;
  const templates = () => sect('Ferdiglagde') + PROGRAMS.map(([p, days], i) => S.card(`<b class="f17">${p}</b>${S.btn('Legg til hele programmet', { kind: 'outline', size: 's', block: true })}${days.map((d) => dayCard(d, i === 0 && d !== 'Legs')).join('')}`)).join('');
  const bodyNow = () => tHead() + startPanel() + sect('Rutiner') + R.map(rCard).join('') + newR() + templates();
  const train = (o) => S.screen(Object.assign({ tab: 'workout' }, o));
  view({
    id: 'trening', title: 'Trening-fanen', source: 'app/(tabs)/workout.tsx, RoutineList.tsx', info: 'ferdiglagde programmer ligger under rutinene',
    now: () => train({ body: bodyNow() }),
    rec: 1, why: 'Start og ⋯ på samme rad halverer høyden på rutinekortene, så du ser alle rutinene uten å bla.',
    variants: [
      v('Start på samme rad', 'Som i dag, men «▶ Start» står til høyre for navnet. Ulempe: øvelseslisten kuttes etter to linjer.', () => train({ body: tHead() + startPanel() + sect('Rutiner') + R.map((r) => S.card(`<div class="row top"><div class="grow">${rName(r)}<div class="f14 mu" style="margin-top:4px;max-height:36px;overflow:hidden">${r.x}</div></div>${more()}</div><div class="row between"><span class="f13 mu">${r.c} øvelser · ${r.s} sett</span>${startB()}</div>`, '', 'gap:4px')).join('') + newR() + templates() })),
      v('Minimal liste', 'Bare navn og ▶. Ferdiglagde ligger bak en rad. Ulempe: du ser ikke øvelsene før du åpner.', () => train({
        header: S.header('Trening', { big: true, right: S.ib('plus', 'pr') }),
        body: S.btn('Start tom økt', { block: true }) + S.list(R.map((r) => ({ title: r.n + (r.t ? ' ' + badge() : ''), sub: `${r.c} øvelser`, trail: more() + S.ib('play', 'soft', 18) }))) + S.list([{ title: 'Ferdiglagde', sub: 'Push/Pull/Legs, Upper/Lower', chev: true }]) + S.btn('+ Ny rutine', { kind: 'text', block: true }),
      })),
      v('Store startflater', 'To rutiner i bredden med store trykkflater, og «Start tom økt» nederst. Ulempe: lange navn kuttes.', () => train({
        header: S.header('Øktene dine', { big: true }),
        body: `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${R.map((r) => S.card(`<div class="row between"><b class="f18 ell">${r.n}</b></div><div class="f13 mu">${r.c} øvelser · ${r.s} sett</div>${r.t ? `<div>${badge()}</div>` : '<div style="height:22px"></div>'}${S.btn('▶ Start', { size: 'l', block: true, style: 'font-size:16px' })}<div class="row jc">${more()}</div>`, '', 'padding:12px')).join('')}<div class="card c" style="justify-content:center;border-style:dashed;min-height:180px"><span class="pr">${I('plus', 28)}</span><b class="pr">Ny rutine</b></div></div>` + templates(),
        foot: S.btn('Start tom økt', { size: 'l', block: true, kind: 'secondary' }),
      })),
      v('Kompakt med faner', '«Mine» og «Ferdiglagde» som faner, tette rader. Ulempe: ferdiglagde synes ikke uten å bytte fane.', () => train({
        header: S.header('Trening', { right: S.btn('Start tom økt', { kind: 'text', size: 's' }) }),
        body: S.seg(['Mine rutiner', 'Ferdiglagde'], 0) + R.concat([{ n: 'Overkropp', x: 'Benkpress, Roing, Skulderpress', c: 3, s: 9 }, { n: 'Mage', x: 'Planke, Situps', c: 2, s: 6 }]).map((r) => S.card(`<div class="row"><div class="grow">${rName(r)}<div class="f13 mu ell">${r.x}</div></div>${more()}${S.ib('play', 'soft', 18)}</div>`, '', 'padding:8px 10px')).join('') + S.btn('+ Ny rutine', { kind: 'text', size: 's', block: true }),
      })),
      v('Glass', 'Flytende glass-fanelinje og overskrift over rutinene. Ulempe: ekte glass bare på iPhone med iOS 26+.', () => train({
        header: S.header('Øktene dine', { big: true, right: S.ib('plus', 'pr') }), body: startPanel() + R.map(rCard).join('') + newR() + templates(),
      }), 'glass'),
    ],
  });

  /* ===== Trening med pågående økt / uten rutiner ===== */
  const emptyR = () => S.empty('dumbbell', 'Ingen rutiner ennå', 'Lag en rutine for å starte favorittøktene raskere.', 'Lag din første rutine');
  const two = () => `<div class="row wrap">${S.btn('Fortsett økt', { style: 'flex:1' })}${S.btn('+ Start tom økt', { kind: 'secondary', style: 'flex:1;font-size:14px' })}</div>`;
  view({
    id: 'trening-aktiv', title: 'Trening: pågående økt, uten rutiner', source: 'app/(tabs)/workout.tsx',
    now: () => train({ body: tHead() + S.card(two()) + sect('Rutiner') + emptyR() + templates(), bar: S.bubble() }),
    rec: 2, why: 'Ett tydelig hovedvalg for det du nesten alltid vil: tilbake til økten.',
    variants: [
      v('Som i dag, uten boble', 'Boblen skjules her fordi kortet allerede har «Fortsett økt». Ulempe: ingen søppelbøtte på denne fanen.', () => train({ body: tHead() + S.card(two()) + sect('Rutiner') + emptyR() + templates() })),
      v('Fortsett øverst', 'Stort «Fortsett økt»-kort med klokke og søppelbøtte, ny økt som tekst. Ulempe: ny tom økt er mindre synlig.', () => train({ body: tHead() + S.card(`<div class="row"><div class="grow"><div class="f13 mu">Pågående økt</div><div class="f28 b num">24:18</div></div>${S.ib('trash', 'mu')}</div>${S.btn('Fortsett økt', { block: true, size: 'l' })}${S.btn('+ Start tom økt', { kind: 'text', block: true })}`, 'sel') + sect('Rutiner') + emptyR() + templates() })),
      v('Minimal', 'Bare to knapper og en linje om rutiner. Forkast økten inne i selve økten. Ulempe: mindre forklaring for nye brukere.', () => train({ header: S.header('Trening', { big: true }), body: two() + `<p class="mu c f14" style="margin:24px 0 0">Ingen rutiner ennå</p>` + S.btn('+ Ny rutine', { kind: 'text', block: true }) + S.list([{ title: 'Ferdiglagde', chev: true }]) })),
      v('Store knapper nederst', 'Begge valgene nederst, rett ved tommelen. Forkast økten inne i selve økten. Ulempe: innholdet over får mindre plass.', () => train({ header: S.header('Øktene dine', { big: true }), body: emptyR() + templates(), foot: S.btn('Fortsett økt · 24:18', { size: 'l', block: true }) + S.btn('+ Start tom økt', { kind: 'secondary', size: 'l', block: true }) })),
      v('Kompakt linje', 'Pågående økt som én smal linje. Ulempe: mindre tydelig.', () => train({ header: S.header('Trening'), body: `<div class="card flushc sel">${S.li({ title: 'Fortsett økt', sub: '24:18', lead: I('play', 20, 'pr'), trail: S.ib('trash', 'mu') })}</div>` + S.btn('+ Start tom økt', { kind: 'text', size: 's' }) + sect('Rutiner') + `<div class="card flushc">${S.li({ title: 'Ingen rutiner ennå', sub: 'Lag din første rutine', trail: S.ib('plus', 'pr') })}</div>` + templates() })),
    ],
  });

  /* ===== Profil ===== */
  const avatar = (s = 56) => `<span style="position:relative;display:inline-flex;flex:none">${S.av('D', s)}<span style="position:absolute;right:-2px;bottom:-2px;width:18px;height:18px;border-radius:9px;background:var(--pr);color:var(--onpr);border:2px solid var(--sf);display:flex;align-items:center;justify-content:center">${I('camera', 10)}</span></span>`;
  const ident = (s) => `<div class="row g12">${avatar(s)}<div class="grow"><div class="f18 b">demo</div><div class="f13 mu ell">Logget inn som demo@eksempel.no</div></div></div>`;
  const METRICS = [['128', 'Økter'], ['3', 'Denne uka'], ['11 uker', 'Serie']];
  const linkRow = (t, val) => `<div class="row between" style="min-height:44px"><span class="m">${t}</span><span class="row"><span class="mu">${val || ''}</span><span class="pr f20">›</span></span></div>`;
  const days = (size = 40) => `<div class="cal">${['MAN', 'TIR', 'ONS', 'TOR', 'FRE', 'LØR', 'SØN'].map((d) => `<span class="h">${d}</span>`).join('')}${[21, 22, 23, 24, 25, 26, 27].map((d) => `<span style="min-height:${size}px" class="${[21, 23, 25].includes(d) ? 't' : ''} ${d === 26 ? 'today' : ''}">${d}</span>`).join('')}</div>`;
  const weekNav = () => `<div class="row between"><span class="ib pr">${I('back', 20)}</span><b class="f15">Denne uka</b><span class="ib off">${I('right', 20)}</span></div>`;
  const weekStats = () => `<div class="row between f13 mu" style="border-top:1px solid var(--bd);padding-top:8px"><span>3 økter</span><span>2t 41m</span><span>14 250 kg</span><span>48 sett</span></div>`;
  const week = () => S.card(weekNav() + days() + weekStats());
  const HIST = [
    { t: 'Juleøkt', d: 'fre. 25. des. 2026', s: '52m · 4 820 kg · 16 sett', n: 'God flyt i dag.', e: ['4 × Knebøy (stang)', '3 × Benkpress', '3 × Nedtrekk'] },
    { t: 'Pull', d: 'ons. 23. des. 2026', s: '1t 4m · 6 310 kg · 19 sett', n: '', e: ['5 × Markløft', '4 × Sittende roing', '3 × Bicepscurl'] },
    { t: 'Push', d: 'man. 21. des. 2026', s: '45m · 3 120 kg · 13 sett', n: '', e: ['4 × Benkpress', '3 × Skulderpress'] },
  ];
  const hCard = (h, badgeHtml = '') => S.card(`<div class="row"><div class="grow"><div class="b">${h.t}</div><div class="f13 mu">${h.d}</div></div>${badgeHtml}${S.ib('trash', 'mu', 20)}</div>${h.n ? `<div class="f14">${h.n}</div>` : ''}<div class="f14 pr m">${h.s}</div>${exl(h.e, true)}`);
  const hTitle = () => sect('Treningshistorikk');
  const gear = () => S.ib('gear', '', 22);
  const pHead = () => S.header('Profil', { big: true, right: gear() });
  const idCard = () => S.card(ident() + '<div class="hr"></div>' + S.metrics(METRICS) + '<div class="hr"></div>' + linkRow('Statistikk') + linkRow('Kroppsvekt', '82,4 kg'));
  const prof = (o) => S.screen(Object.assign({ header: pHead(), tab: 'profile' }, o));
  view({
    id: 'profil', title: 'Profil', source: 'modules/profile/ProfileScreen.tsx', info: 'historikken finnes bare her; trykk på ukekortet åpner kalenderen',
    now: () => prof({ body: idCard() + week() + hTitle() + HIST.map((h) => hCard(h)).join('') }),
    rec: 1, why: 'Statistikk, Kalender og Kroppsvekt blir tre like store knapper, og historikken kommer høyere opp.',
    variants: [
      v('Tre snarveier', 'Samme innhold, men Statistikk, Kalender og Kroppsvekt ligger side om side. Ulempe: siste vekt står i liten skrift.', () => prof({ body: S.card(ident() + '<div class="hr"></div>' + S.metrics(METRICS)) + `<div class="row">${[['chart', 'Statistikk', ''], ['calendar', 'Kalender', ''], ['scale', 'Kroppsvekt', '82,4 kg']].map(([i, t, val]) => `<div class="card c" style="flex:1;align-items:center;gap:4px;padding:12px 4px;min-height:84px">${I(i, 22, 'pr')}<span class="f13 b">${t}</span><span class="f12 mu">${val || '&nbsp;'}</span></div>`).join('')}</div>` + week() + hTitle() + HIST.map((h) => hCard(h)).join('') })),
      v('Historikk først', 'Smal topp med navn, resten er historikken. Ukekortet er blitt en lav ukestripe. Ulempe: ukens tall (tid, volum, sett) vises bare i kalenderen.', () => S.screen({
        header: S.header('Profil', { left: avatar(36), right: S.ib('calendar') + S.ib('chart') + S.ib('scale') + gear() }), tab: 'profile',
        body: `<div class="c f13 mu" style="padding-top:8px">demo · Logget inn som demo@eksempel.no</div>` + S.metrics(METRICS) + S.card(weekNav() + days(30), '', 'padding:6px 10px;gap:2px') + hTitle() + HIST.map((h) => S.card(`<div class="row"><div class="grow"><div class="b">${h.t}</div><div class="f13 mu">${h.d}</div></div>${S.ib('trash', 'mu', 20)}</div><div class="f14 pr m">${h.s}</div>`, '', 'gap:2px')).join(''),
      })),
      v('Store flater', 'Store tall og store rader, lett å treffe. Ulempe: historikken begynner langt ned.', () => prof({ body: S.card(ident(72), '', 'padding:18px') + `<div class="row">${METRICS.map(([n, l]) => `<div class="card c" style="flex:1;padding:14px 4px"><div class="f24 b num">${n}</div><div class="f12 mu">${l}</div></div>`).join('')}</div>` + `<div class="card flushc">${S.li({ title: 'Statistikk', lead: I('chart', 26, 'pr'), chev: true, cls: 'py8' })}${S.li({ title: 'Kroppsvekt', val: '82,4 kg', lead: I('scale', 26, 'pr'), chev: true, cls: 'py8' })}${S.li({ title: 'Kalender', lead: I('calendar', 26, 'pr'), chev: true, cls: 'py8' })}</div>` + S.card(weekNav() + days(52) + weekStats()) + hTitle() + HIST.map((h) => hCard(h)).join('') })),
      v('Kompakt', 'Alt i toppen tett sammen, to økter synlige med en gang. Ulempe: mye liten skrift.', () => S.screen({
        header: S.header('Profil', { right: gear() }), tab: 'profile',
        body: S.card(`<div class="row">${avatar(40)}<div class="grow"><b>demo</b><div class="f12 mu ell">Logget inn som demo@eksempel.no</div></div></div>${S.metrics(METRICS)}<div class="row">${S.btn('Statistikk', { kind: 'neutral', size: 's', style: 'flex:1;font-size:13px' })}${S.btn('Kroppsvekt 82,4 kg', { kind: 'neutral', size: 's', style: 'flex:1;font-size:13px' })}</div>`, '', 'padding:10px') + S.card(weekNav() + days(32) + weekStats(), '', 'padding:8px 10px;gap:4px') + hTitle() + HIST.map((h) => S.card(`<div class="row"><div class="grow"><b>${h.t}</b> <span class="f12 mu">${h.d}</span><div class="f13 pr m">${h.s}</div><div class="f13 mu ell">${h.e.join(', ')}</div></div>${S.ib('trash', 'mu', 18)}</div>`, '', 'padding:8px 10px')).join(''),
      })),
      v('Glass', 'Glass på overskrift og fanelinje, kortene som i dag. Ulempe: ekte glass bare på iPhone med iOS 26+.', () => prof({ body: idCard() + week() + hTitle() + HIST.map((h) => hCard(h)).join('') }), 'glass'),
    ],
  });

  /* ===== Profil tom ===== */
  const emptyH = () => S.empty('history', 'Ingen fullførte økter ennå', 'Når du fullfører en økt, dukker den opp her.', 'Start din første økt');
  const zero = [['0', 'Økter'], ['0', 'Denne uka'], ['0 uker', 'Serie']];
  const idZero = () => S.card(ident() + '<div class="hr"></div>' + S.metrics(zero) + '<div class="hr"></div>' + linkRow('Statistikk') + linkRow('Kroppsvekt', 'Ikke logget'));
  const emptyWeek = () => S.card(weekNav() + `<div class="cal">${['MAN', 'TIR', 'ONS', 'TOR', 'FRE', 'LØR', 'SØN'].map((d) => `<span class="h">${d}</span>`).join('')}${[21, 22, 23, 24, 25, 26, 27].map((d) => `<span class="${d === 26 ? 'today' : ''}">${d}</span>`).join('')}</div>`);
  const importRow = () => S.list([{ title: 'Importer økter fra Hevy', lead: I('download', 20, 'pr'), chev: true }]);
  view({
    id: 'profil-tom', title: 'Profil uten økter', source: 'modules/profile/ProfileScreen.tsx',
    now: () => prof({ body: idZero() + emptyWeek() + hTitle() + emptyH() + S.btn('Importer økter fra Hevy', { kind: 'text', block: true }) }),
    rec: 1, why: 'Uten økter er null-tallene og den tomme uka bare støy, så start og import kommer øverst.',
    variants: [
      v('Uten nuller', 'Tall og uke skjules til første økt. Ulempe: siden endrer seg etter første økt.', () => prof({ body: S.card(ident() + '<div class="hr"></div>' + linkRow('Statistikk') + linkRow('Kroppsvekt', 'Ikke logget')) + hTitle() + emptyH() + importRow() })),
      v('Minimal', 'Bare navn og én setning. Ulempe: ikke noe sted å lese om serie og uke.', () => prof({ body: ident() + `<p class="mu c lh" style="margin:80px 24px 0">Når du fullfører en økt, dukker den opp her.</p>` + S.btn('Start din første økt', { kind: 'text', block: true }) + S.btn('Importer økter fra Hevy', { kind: 'text', block: true }) + S.list([{ title: 'Statistikk', chev: true }, { title: 'Kroppsvekt', val: 'Ikke logget', chev: true }]) })),
      v('Store knapper nederst', 'Start og import som store knapper ved tommelen. Ulempe: to store knapper tar plass.', () => prof({ body: idZero() + `<div class="c col" style="align-items:center;margin-top:30px">${I('history', 40, 'mu')}<b>Ingen fullførte økter ennå</b></div>`, foot: S.btn('Start din første økt', { size: 'l', block: true }) + S.btn('Importer økter fra Hevy', { kind: 'secondary', block: true }) })),
      v('Kompakt rader', 'Alt som rader i ett kort. Ulempe: ser mer ut som innstillinger.', () => prof({ body: ident(44) + S.list([{ title: 'Start din første økt', lead: I('play', 20, 'pr'), chev: true, cls: 'tight' }, { title: 'Importer økter fra Hevy', lead: I('download', 20, 'pr'), chev: true, cls: 'tight' }, { title: 'Statistikk', lead: I('chart', 20, 'mu'), chev: true, cls: 'tight' }, { title: 'Kroppsvekt', val: 'Ikke logget', lead: I('scale', 20, 'mu'), chev: true, cls: 'tight' }]) + hTitle() + `<p class="mu f14">Ingen fullførte økter ennå</p>` + emptyWeek() })),
      v('Tre steg', 'Viser hva du kan gjøre først: start, importer, logg vekt. Ulempe: mer tekst.', () => prof({ body: ident() + [['1', 'Start din første økt', 'Når du fullfører en økt, dukker den opp her.'], ['2', 'Importer økter fra Hevy', 'Har du trent før? Ta med historikken.'], ['3', 'Kroppsvekt', 'Ikke logget']].map(([n, t, s]) => `<div class="card flushc">${S.li({ title: t, sub: s, lead: S.av(n, 32), chev: true })}</div>`).join('') + S.btn('Statistikk', { kind: 'text', block: true }) })),
    ],
  });

  /* ===== Profil med varsler ===== */
  const wb = (t, c) => S.pill(t, c);
  const syncBox = () => `<div class="card bad" style="gap:6px"><b class="f14 dg">Synk feilet (2 endringer)</b>${S.btn('Prøv igjen', { size: 's', kind: 'primary' })}</div>`;
  const hevyBox = () => S.card(`<b class="f14">1 økt er ikke i Hevy</b><div class="f13 mu">Hevy svarte ikke. Vi prøver igjen av oss selv, med lengre pause for hver gang.</div>${S.btn('Send på nytt', { kind: 'secondary', size: 's' })}`, 'warn');
  const staleTxt = '3 endringer er ikke synket på over et døgn';
  const hBadges = () => hCard(HIST[0], wb('Feilet', 'dg')) + hCard(HIST[1], wb('Ikke i Hevy', 'wn')) + hCard(HIST[2], wb('Venter', 'wn'));
  view({
    id: 'profil-varsler', title: 'Profil med synk- og Hevy-varsler', source: 'ProfileScreen.tsx, WorkoutHistoryCard.tsx', info: 'merker på øktkort: Venter, Feilet, Venter på Hevy, Ikke i Hevy',
    now: () => prof({ body: S.card(ident() + '<div class="hr"></div>' + S.metrics(METRICS) + '<div class="hr"></div>' + linkRow('Statistikk') + linkRow('Kroppsvekt', '82,4 kg') + syncBox()) + week() + hevyBox() + hTitle() + hBadges() }),
    rec: 2, why: 'Varslene samles øverst i én rolig boks, så ingenting dyttes rundt lenger ned.',
    variants: [
      v('Ett varselkort øverst', 'Synk og Hevy i samme gule kort med hver sin knapp. Ulempe: tar plass øverst til det er løst.', () => prof({ body: `<div class="card warn"><div class="row"><b class="grow f14">Synk feilet (2 endringer)</b>${S.btn('Prøv igjen', { size: 's', kind: 'text' })}</div><div class="hr"></div><div class="row"><b class="grow f14">1 økt er ikke i Hevy</b>${S.btn('Send på nytt', { size: 's', kind: 'text' })}</div></div>` + idCard() + week() + hTitle() + hBadges() })),
      v('Smale linjer', 'Én lav linje per problem, med handling til høyre. Ulempe: forklaringen vises først når du trykker.', () => prof({ body: `<div class="card flushc">${S.li({ title: 'Synk feilet (2 endringer)', lead: I('cloud', 20, 'dg'), trail: S.btn('Prøv igjen', { kind: 'text', size: 's' }), cls: 'tight' })}${S.li({ title: '1 økt er ikke i Hevy', lead: I('warn', 20, 'wn'), trail: S.btn('Send på nytt', { kind: 'text', size: 's' }), cls: 'tight' })}</div>` + idCard() + week() + hTitle() + hBadges() })),
      v('Bare prikk + ark', 'Et skyikon øverst; trykk for detaljer og knapper. Ulempe: lett å overse at noe er galt.', () => prof({ header: S.header('Profil', { big: true, right: S.ib('cloud', 'soft') + gear() }), body: idCard() + week() + hTitle() + hBadges(), extra: S.sheet(`<h5>Synk</h5><div class="f14 dg b">Synk feilet (2 endringer)</div><div class="f14 mu">${staleTxt}</div>${S.btn('Synk nå', { block: true })}<div class="hr"></div><div class="f14 b">1 økt er ikke i Hevy</div><div class="f13 mu">Hevy svarte ikke. Vi prøver igjen av oss selv, med lengre pause for hver gang.</div>${S.btn('Send på nytt', { kind: 'secondary', block: true })}`) })),
      v('Stor knapp nederst', 'Problemet og en stor knapp over fanelinjen. Ulempe: dekker innhold.', () => prof({ body: idCard() + week() + hTitle() + hBadges(), foot: `<div class="card bad" style="padding:10px"><b class="f14">${staleTxt}</b>${S.btn('Synk nå', { size: 'l', block: true })}${S.btn('1 økt er ikke i Hevy · Send på nytt', { kind: 'text', size: 's', block: true })}</div>` })),
      v('Merker på kortene', 'Ingen boks på toppen; hver økt sier selv hva som er galt og har egen knapp. Ulempe: må blas fram.', () => prof({ body: S.card(ident(44) + S.metrics(METRICS) + `<div class="row between f13 dg"><span>Synk feilet (2 endringer)</span>${S.btn('Prøv igjen', { kind: 'text', size: 's' })}</div>`) + hTitle() + [[HIST[0], 'Feilet', 'dg', 'Prøv igjen'], [HIST[1], 'Ikke i Hevy', 'wn', 'Send på nytt'], [HIST[2], 'Venter', 'wn', 'Synk nå']].map(([h, t, c, a]) => S.card(`<div class="row"><div class="grow"><b>${h.t}</b><div class="f13 mu">${h.d}</div></div>${S.ib('trash', 'mu', 20)}</div><div class="f14 pr m">${h.s}</div><div class="row between">${wb(t, c)}${S.btn(a, { kind: 'text', size: 's' })}</div>`)).join('') })),
    ],
  });

  /* ===== Fanelinje ===== */
  const TABS = [['home', 'Hjem'], ['dumbbell', 'Trening'], ['person', 'Profil']];
  const under = () => S.status() + homeHead() + S.body(FEED.map((f) => S.card(author(f) + stats(f))).join(''));
  const item = (i, t, on, inner, st = '') => `<div class="${on ? 'on' : ''}" style="${st}">${inner}</div>`;
  view({
    id: 'fanelinje', title: 'Fanelinjen', source: 'app/(tabs)/_layout.tsx', info: 'boblen for pågående økt ligger rett over',
    now: () => under() + S.bubble() + S.tabbar('home'),
    rec: 2, why: 'En tydelig pille bak valgt fane viser hvor du er uten å gjøre linjen høyere.',
    variants: [
      v('Ikoner og tekst, fylt boble', 'Som i dag, men boblen er et rolig kort med blå knapp. Ulempe: boblen er mindre påtrengende, lettere å glemme.', () => under() + `<div class="card sel" style="margin:0 12px 8px;padding:8px 8px 8px 14px;flex-direction:row;align-items:center">${I('play', 18, 'pr')}<div class="grow"><b class="f14">Fortsett økt</b><div class="f13 mu num">24:18</div></div>${S.ib('trash', 'mu')}${S.ib('up', 'prfill')}</div>` + S.tabbar('home')),
      v('Pille bak valgt', 'Valgt fane får en myk blå pille. Ulempe: litt mer farge nederst.', () => under() + S.bubble() + `<div class="tabbar">${TABS.map(([i, t], k) => item(i, t, k === 0, `<span style="padding:4px 20px;border-radius:99px;${k === 0 ? 'background:var(--prs)' : ''}">${I(i, 22)}</span><span>${t}</span>`)).join('')}</div>`),
      v('Bare ikoner', 'Lavere linje uten tekst. Ulempe: nye brukere må gjette hva ikonene betyr.', () => under() + S.bubble() + `<div class="tabbar" style="padding:2px 0 8px">${TABS.map(([i, t], k) => item(i, t, k === 0, I(i, 26))).join('')}</div>`),
      v('Stor, med økten inne', 'Høy linje; pågående økt blir en fjerde stor knapp i linjen. Ulempe: linjen endrer seg når en økt pågår.', () => under() + `<div class="tabbar" style="padding:10px 8px 14px;gap:4px">${TABS.map(([i, t], k) => item(i, t, k === 0, `${I(i, 30)}<span class="f13">${t}</span>`, 'min-height:60px')).join('')}<div style="min-height:60px;background:var(--pr);color:var(--onpr);border-radius:16px">${I('play', 24)}<span class="f13 num">24:18</span></div></div>`),
      v('Kompakt vannrett', 'Ikon og tekst ved siden av hverandre, lav linje. Ulempe: smalere trykkfelt i høyden.', () => under() + S.bubble() + `<div class="tabbar" style="padding:2px 0 8px">${TABS.map(([i, t], k) => item(i, t, k === 0, `${I(i, 20)}<span class="f14">${t}</span>`, 'flex-direction:row;gap:6px')).join('')}</div>`),
    ],
  });

  /* ===== Profilbilde ===== */
  S.confirmViews({
    id: 'profilbilde', title: 'Valg for profilbilde', area: 'tabs', source: 'modules/social/OwnAvatar.tsx', info: 'uten bilde går trykket rett til bildevelgeren',
    base: () => prof({ body: idCard() + week() }),
    head: 'Profilbilde', msg: 'Alle som bruker StormFit, kan se bildet.', third: 'Velg nytt bilde', ok: 'Fjern bildet', danger: true, icon: 'camera', rec: 3,
    why: 'Valg om bilde er en meny mer enn en advarsel, og arket nederst er lett å nå.',
  });
})();
