/* Felles deler: bunnark, dialog, melding, tom tilstand, feilside, ukjent lenke, lasting. */
(function () {
  const S = SF, I = SF.icon;
  const view = (d) => S.view(Object.assign({ area: 'shared' }, d));
  const under = (extra = '') => S.screen({
    header: S.header('Trening', { big: true }),
    body: S.card('<b>Vil du starte nå?</b>' + S.btn('Start tom økt', { block: true })) + ['Push', 'Pull', 'Legs', 'Overkropp', 'Bein'].map((n) => S.card(`<div class="row"><div class="grow"><b>${n}</b><div class="mu f14">5 øvelser · 16 sett</div></div>${S.btn('▶ Start', { kind: 'secondary', size: 's' })}</div>`)).join(''),
    tab: 'workout', extra,
  });
  const items = [['Rediger', 'pencil'], ['Del', 'share'], ['Slett', 'trash', true]];
  const rows = (lead) => items.map(([t, i, d]) => `<div class="li ${d ? 'dg' : ''}">${lead ? I(i, 20) : ''}<div class="grow t">${t}</div></div>`).join('');

  view({ id: 'bunnark', title: 'Felles bunnark', source: 'lib/ui/Sheet.tsx, DragSheet.tsx',
    info: 'dra ned, trykk utenfor eller «tilbake» lukker',
    now: () => under(S.sheet('<h5>Push</h5>' + rows(false))),
    rec: 1, why: 'Ikoner og store rader gjør valgene raske å treffe, og virker likt på Android og iPhone.',
    variants: [
      { name: 'Ikoner og Lukk', note: 'Rader med ikon og tekstknapp for å lukke. Ulempe: litt høyere.', html: () => under(S.sheet('<h5>Push</h5>' + rows(true) + S.btn('Lukk', { kind: 'text', block: true }))) },
      { name: 'Veldig enkel', note: 'Bare tekst midtstilt, ingen overskrift. Ulempe: du ser ikke hva arket gjelder.', html: () => under(S.sheet(items.map(([t, , d]) => S.btn(t, { kind: d ? 'dtext' : 'text', block: true })).join(''))) },
      { name: 'Store fliser', note: 'Tre store knapper side om side. Ulempe: passer bare få og korte valg.', html: () => under(S.sheet('<h5>Push</h5><div class="row">' + items.map(([t, i, d]) => `<div class="card grow c ${d ? 'bad dg' : ''}" style="align-items:center;min-height:96px;justify-content:center">${I(i, 28)}<b>${t}</b></div>`).join('') + '</div>')) },
      { name: 'Kompakt meny', note: 'Liten meny ved knappen i stedet for ark. Ulempe: små mål og langt fra tommelen.', html: () => under(S.menu(items.map(([t, i, d]) => ({ title: t, icon: i, danger: d })), 'right:28px;top:250px')) },
      { name: 'Flytende glass', note: 'Arket flyter med glasseffekt (ekte glass bare på iPhone iOS 26+). Ulempe: Android får en tett flate.', glass: 'glass', html: () => under(S.sheet('<h5>Push</h5>' + rows(true) + S.btn('Lukk', { kind: 'neutral', block: true }))) },
    ] });

  S.confirmViews({ id: 'dialog', title: 'Felles dialog', area: 'shared', source: 'lib/ui/ConfirmDialog.tsx', base: () => under(),
    head: 'Slette rutinen?', msg: '«Push» slettes. Økter du har trent fra den beholdes.', ok: 'Slett', danger: true,
    info: 'vist med slettespørsmål; samme boks brukes i hele appen' });

  view({ id: 'melding', title: 'Kort melding (toast)', source: 'lib/ui/Toast.tsx',
    info: 'forsvinner av seg selv og stopper ikke trykk',
    now: () => under(S.toast('Økt lagret')),
    rec: 2, why: 'Nederst over fanelinjen dekker den ingen overskrift, og ikonet viser at det gikk bra.',
    variants: [
      { name: 'Øverst med ikon', note: 'Som i dag, med hake. Ulempe: kan dekke overskriften.', html: () => under(S.toast('Økt lagret', { icon: 'check' })) },
      { name: 'Nederst', note: 'Pille over fanelinjen. Ulempe: kan dekke nederste rad et øyeblikk.', html: () => under(S.toast('Økt lagret', { icon: 'check', low: true })) },
      { name: 'Bred linje', note: 'Linje i full bredde med OK. Ulempe: mer påtrengende.', html: () => under(`<div class="pop" style="left:12px;right:12px;bottom:84px">${S.snack('Økt lagret', 'OK')}</div>`) },
      { name: 'Stor midt på', note: 'Stor hake midt på skjermen, lett å se under trening. Ulempe: dekker innholdet.', html: () => under(`<div class="pop toast" style="top:300px;position:absolute"><span style="border-radius:24px;flex-direction:column;padding:24px 36px;font-size:18px">${I('check', 48, 'ok')}Økt lagret</span></div>`) },
      { name: 'Liten prikk', note: 'Bare liten tekst i toppen. Ulempe: lett å gå glipp av.', html: () => under(`<div class="pop" style="right:20px;top:42px">${S.pill(I('check', 12) + ' Økt lagret', 'ok')}</div>`) },
    ] });

  const T = 'Ingen rutiner ennå', D = 'Lag en rutine for å starte favorittøktene raskere.', A = 'Lag din første rutine';
  const emp = (inner, o = {}) => S.screen({ header: S.header('Trening', { big: true }), body: inner, bodyClass: o.cls, foot: o.foot, tab: 'workout' });
  view({ id: 'tom-tilstand', title: 'Tom tilstand', source: 'lib/ui/EmptyState.tsx',
    now: () => emp(S.empty('dumbbell', T, D, A)),
    rec: 1, why: 'Samme kort som i dag, men med en rolig sekundærknapp så skjermens hovedknapp får være alene.',
    variants: [
      { name: 'Rolig kort', note: 'Kort med ikon og sekundærknapp. Ulempe: knappen er mindre iøynefallende.', html: () => emp(`<div class="card c" style="align-items:center;padding:24px 16px">${I('dumbbell', 32, 'pr')}<b>${T}</b><p class="mu f14 lh">${D}</p>${S.btn(A, { kind: 'secondary', size: 's' })}</div>`) },
      { name: 'Uten ramme', note: 'Midt på skjermen, bare tekst og lenke. Ulempe: ser litt tomt ut.', html: () => emp(`<div class="col c" style="align-items:center"><b>${T}</b><p class="mu f14 lh">${D}</p>${S.btn(A, { kind: 'text' })}</div>`, { cls: 'center' }) },
      { name: 'Stor knapp nede', note: 'Stor knapp ved tommelen. Ulempe: avstand til forklaringen.', html: () => emp(`<div class="col c" style="align-items:center">${S.av('+', 80)}<div class="f20 b">${T}</div><p class="mu lh">${D}</p></div>`, { cls: 'center', foot: S.btn(A, { block: true, size: 'l' }) }) },
      { name: 'Kompakt rad', note: 'Én rad med pil. Ulempe: forklarer lite.', html: () => emp(S.list([{ lead: S.av('+', 40), title: A, sub: T, chev: true }])) },
      { name: 'Stiplet plass', note: 'Stiplet ramme viser hvor rutinen kommer. Ulempe: stiplet stil brukes ikke ellers.', html: () => emp(`<div class="card c" style="border-style:dashed;background:transparent;align-items:center;padding:28px 16px">${I('plus', 32, 'pr')}<b class="pr">${A}</b><p class="mu f14 lh">${D}</p></div>`) },
    ] });

  const code = 'Feilkode: SP-APP-001';
  const full = (body, o = {}) => S.screen({ body, bodyClass: 'center', foot: o.foot });
  view({ id: 'feilside', title: 'Noe gikk galt', source: 'lib/ErrorView.tsx, app/_layout.tsx',
    info: 'databasefeil ved oppstart viser «Kunne ikke åpne den lokale databasen: …»',
    now: () => full(S.card(`<div class="col c g12" style="align-items:center;padding:10px"><div class="f20 b">Noe gikk galt</div><div class="mu f13">${code}</div>${S.btn('Prøv igjen', { size: 's' })}</div>`)),
    rec: 1, why: 'Ikon og rolig tekst viser hva som skjedde uten å virke skremmende.',
    variants: [
      { name: 'Kort med ikon', note: 'Som i dag, med varselikon. Ulempe: ingen forklaring utover tittelen.', html: () => full(S.card(`<div class="col c g12" style="align-items:center;padding:10px">${I('warn', 36, 'wn')}<div class="f20 b">Noe gikk galt</div>${S.btn('Prøv igjen', { block: true })}<div class="mu f13">${code}</div></div>`)) },
      { name: 'Veldig enkel', note: 'Bare tekst og tekstknapp. Ulempe: kan se ut som en tom side.', html: () => full(`<div class="col c" style="align-items:center"><b>Noe gikk galt</b><div class="mu f13">${code}</div>${S.btn('Prøv igjen', { kind: 'text' })}</div>`) },
      { name: 'Stor knapp nede', note: 'Knappen ved tommelen. Ulempe: stor flate for en sjelden side.', html: () => full(`<div class="col c" style="align-items:center">${I('warn', 56, 'wn')}<div class="f24 b">Noe gikk galt</div><div class="mu">${code}</div></div>`, { foot: S.btn('Prøv igjen', { block: true, size: 'l' }) }) },
      { name: 'Kompakt stripe', note: 'Liten stripe øverst, over det som fortsatt virker. Ulempe: passer bare når resten av siden virker.', html: () => S.screen({ header: S.header('Trening', { big: true }), body: `<div class="card bad row" style="flex-direction:row;align-items:center"><div class="grow"><b>Noe gikk galt</b><div class="mu f13">${code}</div></div>${S.btn('Prøv igjen', { kind: 'text', size: 's' })}</div>` + S.card('<b>Vil du starte nå?</b>' + S.btn('Start tom økt', { block: true })), tab: 'workout' }) },
      { name: 'Med kopier', note: 'Koden kan kopieres når du melder feil (ny funksjon). Ulempe: en knapp mer.', html: () => full(S.card(`<div class="col c g12" style="align-items:center;padding:10px"><div class="f20 b">Noe gikk galt</div><div class="row"><span class="mu f13">${code}</span>${S.ib('copy', 'mu')}</div>${S.btn('Prøv igjen', { block: true })}</div>`)) },
    ] });

  const NT = 'Fant ikke siden', ND = 'Lenken er gammel eller skrevet feil.', NA = 'Gå til appen';
  view({ id: 'ukjent-lenke', title: 'Fant ikke siden', source: 'app/+not-found.tsx',
    now: () => full(S.empty('help', NT, ND, NA)),
    rec: 1, why: 'Det er en sjelden side, så den skal bare ligne de andre tomme boksene.',
    variants: [
      { name: 'Nær i dag', note: 'Samme kort med sekundærknapp. Ulempe: litt anonym.', html: () => full(S.card(`<div class="col c" style="align-items:center;padding:12px">${I('help', 32, 'pr')}<b>${NT}</b><p class="mu f14">${ND}</p>${S.btn(NA, { kind: 'secondary', size: 's' })}</div>`)) },
      { name: 'Veldig enkel', note: 'Tekst og lenke. Ulempe: svært tom.', html: () => full(`<div class="col c" style="align-items:center"><b>${NT}</b><p class="mu f14">${ND}</p>${S.btn(NA, { kind: 'text' })}</div>`) },
      { name: 'Stor knapp nede', note: 'Stor knapp ved tommelen. Ulempe: ruver mye.', html: () => full(`<div class="col c" style="align-items:center">${I('help', 64, 'mu')}<div class="f24 b">${NT}</div><p class="mu">${ND}</p></div>`, { foot: S.btn(NA, { block: true, size: 'l' }) }) },
      { name: 'Med fanelinje', note: 'Fanelinjen står der, så du kommer videre med ett trykk. Ulempe: virker bare når du er logget inn.', html: () => S.screen({ header: S.header(NT), body: `<p class="mu c">${ND}</p>${S.btn(NA, { block: true })}`, bodyClass: 'center', tab: 'home' }) },
      { name: 'Kompakt dialog', note: 'Liten boks over Hjem. Ulempe: krever at Hjem lastes først.', html: () => under(S.dialog(NT, ND, S.btn(NA, { block: true }))) },
    ] });

  const spin = (s = 36) => `<svg width="${s}" height="${s}" viewBox="0 0 40 40" fill="none" stroke="var(--pr)" stroke-width="4" stroke-linecap="round"><circle cx="20" cy="20" r="16" stroke="var(--nt)"/><path d="M20 4a16 16 0 0116 16"/></svg>`;
  const sk = (h, w = '100%') => `<div style="height:${h}px;width:${w};border-radius:12px;background:var(--sfm);flex:none"></div>`;
  view({ id: 'lasting', title: 'Lasting ved oppstart', source: 'app/_layout.tsx',
    now: () => full(`<div class="row jc">${spin()}</div>`),
    rec: 2, why: 'Navnet og en liten snurr viser at det er riktig app som starter, uten at noe hopper etterpå.',
    variants: [
      { name: 'Nær i dag', note: 'Bare snurr, litt større. Ulempe: sier ingenting.', html: () => full(`<div class="row jc">${spin(56)}</div>`) },
      { name: 'Navn og snurr', note: 'Appnavnet over en liten snurr. Ulempe: må passe med oppstartsbildet.', html: () => full(`<div class="col c g16" style="align-items:center"><div class="f28 b">StormFit</div>${spin(28)}</div>`) },
      { name: 'Skjelett', note: 'Grå felt der innholdet kommer. Ulempe: kan blinke hvis lastingen er rask.', html: () => S.screen({ body: sk(36, '50%') + sk(110) + sk(72) + sk(72) + sk(72), tab: 'home' }) },
      { name: 'Tynn linje', note: 'Tynn framdriftslinje øverst. Ulempe: nesten usynlig.', html: () => S.screen({ body: '<div class="prog"><i style="width:45%"></i></div>' }) },
      { name: 'Med tekst', note: 'Snurr og «Laster …» (ny tekst, må oversettes). Ulempe: en tekst mer å vedlikeholde.', html: () => full(`<div class="col c" style="align-items:center">${I('dumbbell', 48, 'pr')}${spin(28)}<span class="mu f14">Laster …</span></div>`) },
    ] });
})();
