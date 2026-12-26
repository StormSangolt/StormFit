/* Settings, privacy, Hevy key and import. All sample data is invented. */
(function () {
  const S = SF, I = SF.icon;
  const V = (o) => S.view(Object.assign({ area: 'settings' }, o));
  const hdr = (t) => S.header(t, { left: 'back' });
  const txt = (t) => S.header(t, { left: S.btn('Tilbake', { kind: 'text', size: 's' }) });
  const scr = (header, body, o = {}) => S.screen(Object.assign({ header, body, bodyClass: 'py8' }, o));
  const sec = (t) => `<div class="kicker" style="margin-top:6px">${t}</div>`;
  const rowT = (t, sub, right) => `<div class="row between" style="min-height:44px"><div class="grow"><b class="f15">${t}</b>${sub ? `<div class="f12 mu">${sub}</div>` : ''}</div>${right}</div>`;
  const lab = (t, sub) => `<div><b class="f15">${t}</b>${sub ? `<div class="f12 mu">${sub}</div>` : ''}</div>`;
  const ACC = [['Blå', '#4C9DFF'], ['Petrol', '#3CC8D9'], ['Varme', '#FF6B45'], ['Plomme', '#FF7DC2']];
  const dot = (c, s = 22) => `<i style="width:${s}px;height:${s}px;border-radius:50%;background:${c};display:block"></i>`;
  const accents = () => `<div class="row">${ACC.map(([n, c], i) => `<div class="card grow ${i === 0 ? 'sel' : ''}" style="align-items:center;padding:8px 2px;gap:4px">${dot(c)}<span class="f12 b">${n}</span></div>`).join('')}</div>`;
  const theme = () => S.seg(['System', 'Lys', 'Mørk'], 2);
  const unit = () => `<div style="width:120px;flex:none">${S.seg(['kg', 'lbs'], 0)}</div>`;
  const lang = () => S.seg(['System', 'Norsk', 'English'], 1);
  const link = (t, chev = true) => `<div class="row between" style="min-height:44px"><b class="f15 pr">${t}</b>${chev ? I('right', 18, 'pr') : ''}</div>`;
  const syncBar = () => `<div class="card warn" style="padding:6px 12px"><div class="row"><b class="f13 grow">2 endringer er ikke synket på over et døgn</b>${S.btn('Synk nå', { kind: 'neutral', size: 's' })}</div></div>`;
  const DATA = ['Importer økter fra Hevy', 'Hevy-nøkkel', 'Personvernerklæring', 'Eksporter til CSV', 'Eksporter til JSON (alt)'];
  const signed = () => `<div class="f13 mu">Logget inn som deg@eksempel.no</div>`;
  const uname = () => `<div class="f15">Brukernavn: @prøvebruker</div>`;
  const priv = () => rowT('Privat profil', 'Du godtar nye følgere før de får se øktene dine.', S.sw(false));
  const account = () => signed() + uname() + priv() + S.btn('Logg ut', { kind: 'neutral', block: true }) + S.btn('Slett konto', { kind: 'dtext', block: true, size: 's' });
  const ver = () => '<div class="f12 mu c">StormFit · v0.5.0</div>';
  const nowSettings = () => scr(hdr('Innstillinger'),
    sec('Utseende') + S.card(lab('Tema') + theme() + '<div class="hr"></div>' + lab('Aksentfarge', 'Styrer knapper, grafer, kalender og muskelkart') + accents()) +
    sec('Trening og språk') + S.card(rowT('Vektenhet', 'Vekten lagres i kg uansett valg', unit()) + '<div class="hr"></div>' + rowT('Hviletimer-varsel', 'Varsle når hviletiden er ferdig', S.sw(true)) + '<div class="hr"></div>' + lab('Språk') + lang()) +
    sec('Data og integrasjoner') + S.card(syncBar() + DATA.map((d) => link(d, !/Eksporter/.test(d))).join('<div class="hr"></div>')) +
    sec('Konto') + S.card(account()) + ver());
  const li = (t, val, o = {}) => Object.assign({ title: t, val, chev: true }, o);
  const dataList = (icons) => S.list(DATA.map((d, i) => ({ title: d, chev: true, lead: icons ? I(['upload', 'key', 'lock', 'download', 'download'][i], 20, 'mu') : '' })));
  V({
    id: 'innstillinger', title: 'Innstillinger', source: 'modules/profile/SettingsScreen.tsx',
    info: 'uten nett-modus vises «Frakoblet modus» i stedet for konto-delen',
    now: nowSettings,
    rec: 1, why: 'Standard innstillingsliste er rolig, lett å skumme og har alle valg rett på siden.',
    variants: [
      { name: 'Rader i grupper', note: 'Én rad per valg med verdien til høyre; aksentfarge som små prikker. Ulempe: fargenavnene vises ikke.',
        html: () => scr(hdr('Innstillinger'), syncBar() + sec('Utseende') + S.card(rowT('Tema', '', `<div style="width:200px;flex:none">${theme()}</div>`) + rowT('Aksentfarge', '', `<div class="row g2">${ACC.map(([n, c], i) => `<span class="ib" style="border-radius:50%;${i ? '' : 'box-shadow:inset 0 0 0 2px var(--pr)'}">${dot(c, 24)}</span>`).join('')}</div>`)) +
          sec('Trening og språk') + S.card(rowT('Vektenhet', '', unit()) + rowT('Hviletimer-varsel', '', S.sw(true)) + rowT('Språk', '', `<div style="width:220px;flex:none">${lang()}</div>`)) +
          sec('Data og integrasjoner') + dataList() + sec('Konto') + S.card(account()) + ver()) },
      { name: 'Undersider', note: 'Forsiden har bare fire innganger med dagens valg som undertekst. Ulempe: ett trykk ekstra for alt.',
        html: () => scr(hdr('Innstillinger'), syncBar() + S.list([li('Utseende', '', { sub: 'Mørk · Blå' }), li('Trening og språk', '', { sub: 'kg · varsel på · Norsk' }), li('Data og integrasjoner', '', { sub: 'Import, Hevy, personvern, eksport' }), li('Konto', '', { sub: '@prøvebruker · deg@eksempel.no' })]) + ver()) },
      { name: 'Faner', note: 'Tre faner holder hver side kort. Ulempe: du må vite hvilken fane valget ligger i.',
        html: () => scr(hdr('Innstillinger'), S.seg(['App', 'Data', 'Konto'], 0) + lab('Tema') + theme() + lab('Aksentfarge', 'Styrer knapper, grafer, kalender og muskelkart') + accents() + '<div class="hr"></div>' + rowT('Vektenhet', 'Vekten lagres i kg uansett valg', unit()) + rowT('Hviletimer-varsel', 'Varsle når hviletiden er ferdig', S.sw(true)) + lab('Språk') + lang() + '<div class="hr"></div>' + ver()) },
      { name: 'Store trykkflater', note: 'Høye rader og store knapper. Ulempe: mye blaing.',
        html: () => scr(hdr('Innstillinger'), syncBar() + sec('Utseende') + ['System', 'Lys', 'Mørk'].map((t, i) => S.btn(t, { kind: i === 2 ? 'secondary' : 'neutral', block: true, size: 'l' })).join('') + accents() + sec('Trening og språk') + S.card(rowT('Vektenhet', '', unit()) + rowT('Hviletimer-varsel', '', S.sw(true)) + lang()) + sec('Data og integrasjoner') + DATA.map((d) => S.btn(d, { kind: 'neutral', block: true, size: 'l' })).join('') + sec('Konto') + S.card(account()) + ver()) },
      { name: 'Kompakt', note: 'Verdier som nedtrekk og tette rader; nesten alt på én skjerm. Ulempe: ett trykk ekstra for å bytte verdi.',
        html: () => scr(hdr('Innstillinger'), syncBar() + S.list([li('Tema', 'Mørk', { cls: 'tight' }), li('Aksentfarge', 'Blå', { cls: 'tight' }), li('Vektenhet', 'kg', { cls: 'tight' }), { title: 'Hviletimer-varsel', trail: S.sw(true), cls: 'tight' }, li('Språk', 'Norsk', { cls: 'tight' })]) + S.list(DATA.map((d) => ({ title: d, chev: true, cls: 'tight' }))) + S.list([{ title: '@prøvebruker', sub: 'deg@eksempel.no', cls: 'tight' }, { title: 'Privat profil', trail: S.sw(false), cls: 'tight' }]) + `<div class="row">${S.btn('Logg ut', { kind: 'neutral', size: 's', style: 'flex:1' })}${S.btn('Slett konto', { kind: 'dtext', size: 's', style: 'flex:1' })}</div>` + ver()) },
    ],
  });
  S.confirmViews({ id: 'eksport-valg', area: 'settings', title: 'Lagre eller del filen', source: 'modules/profile/SettingsScreen.tsx', info: 'bare Android', base: nowSettings, head: 'Eksporter til CSV', msg: 'Lagre filen i en mappe du velger, eller del den.', ok: 'Del', third: 'Lagre på telefonen', icon: 'download' });
  S.confirmViews({ id: 'slett-konto', area: 'settings', title: 'Slette kontoen?', source: 'modules/profile/SettingsScreen.tsx', base: nowSettings, head: 'Slette kontoen?', msg: 'Økter, rutiner, egne øvelser, kroppsvekt og profil slettes for godt, på serveren og på denne telefonen. Det kan ikke angres.', ok: 'Slett', danger: true });
  S.confirmViews({ id: 'slett-konto-feil', area: 'settings', title: 'Kunne ikke slette (uten nett)', source: 'modules/profile/SettingsScreen.tsx', info: 'samme dialog brukes ved serverfeil og når data ble liggende', base: nowSettings, head: 'Fikk ikke kontakt', msg: 'Å slette kontoen krever nett. Ingenting er slettet på telefonen. Prøv igjen når du er på nett.', ok: 'OK', cancel: null, icon: 'cloud' });

  /* ---------- Privacy ---------- */
  const PR = [
    ['Hvem som står bak', 'StormFit er et privat prosjekt, ikke et firma.'],
    ['Hva vi lagrer', 'Konto: e-postadressen din, et kryptert passord, brukernavnet ditt, profilbildet hvis du velger et …'],
    ['Hvorfor vi kan lagre det', 'Konto- og treningsdata lagres fordi appen trenger dem for å gi deg det du har bedt om …'],
    ['Hvor det ligger', 'Alt lagres på telefonen, så appen virker uten nett. Er du logget inn, kopieres dataene …'],
    ['Hvem som kan se det', 'Følgerne dine ser fullførte økter du deler med følgere …'],
    ['Hevy', 'Dette gjelder bare hvis du lagrer en Hevy-nøkkel. Nøkkelen lagres kryptert på serveren …'],
    ['Feil- og krasjrapporter', 'Når appen krasjer, kan den sende en rapport til Sentry i EU (Frankfurt).'],
    ['Oppdateringer av appen', 'Appen spør tjenesten Expo om det finnes en ny versjon …'],
    ['Ta med deg dataene', 'Velg «Eksporter til JSON (alt)» i innstillingene.'],
    ['Slette data', 'Du kan slette økter, rutiner, kroppsvekt, kroppsmål og fettprosent i appen.'],
    ['Hvor lenge vi lagrer det', 'Opplysningene ligger på kontoen til du sletter dem eller kontoen.'],
    ['Rettighetene dine', 'Du har rett til å få se, rette, slette og ta med deg opplysningene dine.'],
  ];
  const intro = '<p class="lh">Her står det hva StormFit lagrer om deg, hvor det ligger, og hva du kan gjøre med det.</p>';
  const upd = '<p class="f12 mu">Sist endret 26. desember 2026</p>';
  const sects = (size = '') => PR.map(([t, b]) => `<div><b class="${size || 'f16'}">${t}</b><p class="mu lh ${size ? 'f16' : 'f14'}">${b}</p></div>`).join('');
  V({
    id: 'personvern', title: 'Personvern', source: 'modules/profile/PrivacyScreen.tsx', info: 'teksten er forkortet her',
    now: () => scr(txt('Personvern'), intro + sects() + upd),
    rec: 3, why: 'Hurtiglenkene tar deg til riktig avsnitt uten at noe hopper eller lukkes.',
    variants: [
      { name: 'Kort per avsnitt', note: 'Hvert tema i sitt kort. Ulempe: enda lengre side.',
        html: () => scr(hdr('Personvern'), intro + PR.map(([t, b]) => S.card(`<b>${t}</b><p class="mu lh f14">${b}</p>`)).join('') + upd) },
      { name: 'Trekkspill', note: 'Bare overskrifter; trykk for å åpne. Ulempe: innholdet hopper når noe åpnes.',
        html: () => scr(hdr('Personvern'), intro + S.list(PR.map(([t, b], i) => ({ title: t, sub: i === 1 ? b : '', trail: I(i === 1 ? 'up' : 'down', 18, 'mu'), cls: 'tight' }))) + upd) },
      { name: 'Innhold øverst', note: 'Hurtiglenker til temaene, så hele teksten. Ulempe: brikkene tar plass.',
        html: () => scr(hdr('Personvern'), `<div class="row wrap">${['Lagres', 'Hvor', 'Hvem ser', 'Hevy', 'Slette', 'Rettigheter'].map((t) => S.chip(t)).join('')}</div>` + intro + sects() + upd) },
      { name: 'Større tekst', note: 'Større skrift og god linjeavstand. Ulempe: mye blaing.',
        html: () => scr(hdr('Personvern'), intro.replace('lh', 'lh f18') + sects('f18') + upd, { foot: S.btn('Tilbake', { kind: 'neutral', block: true }) }) },
      { name: 'Kompakt', note: 'Liten skrift, mest mulig synlig. Ulempe: tyngre å lese.',
        html: () => scr(hdr('Personvern'), intro.replace('lh', 'lh f13') + PR.map(([t, b]) => `<p class="f13 lh"><b>${t}.</b> <span class="mu">${b}</span></p>`).join('<div class="hr"></div>') + upd) },
    ],
  });

  /* ---------- Hevy key ---------- */
  const hIntro = '<p class="mu lh f14">Når nøkkelen er lagret, sendes nye økter til Hevy av seg selv. Nøkkelen lagres kryptert på serveren og kan ikke vises igjen.</p>';
  const status = () => `<div class="row">${S.pill(I('check', 14) + ' Nøkkel lagret', 'ok')}</div>`;
  const input = () => S.field({ label: 'Hevy-nøkkel', placeholder: 'Lim inn en ny nøkkel' });
  const save = (o = {}) => S.btn('Bytt nøkkel', Object.assign({ block: true, off: true }, o));
  const rem = (o = {}) => S.btn('Fjern nøkkel', Object.assign({ kind: 'text', block: true }, o));
  const problems = () => S.card('<b>2 økter er ikke i Hevy</b><p class="mu f14">Hevy svarte ikke. Vi prøver igjen av oss selv, med lengre pause for hver gang.</p>' + S.btn('Send på nytt', { kind: 'text', size: 's' }));
  V({
    id: 'hevy-nokkel', title: 'Hevy-nøkkel', source: 'modules/hevySync/HevyKeyScreen.tsx', info: 'vist med lagret nøkkel og to økter som venter',
    now: () => scr(txt('Hevy-nøkkel'), hIntro + status() + input() + save() + problems() + rem()),
    rec: 2, why: 'Status og problemer kommer først, og nøkkelfeltet tar lite plass når nøkkelen allerede virker.',
    variants: [
      { name: 'To kort', note: 'Status og nøkkel i ett kort, sending i ett. Ulempe: nesten som i dag.',
        html: () => scr(hdr('Hevy-nøkkel'), S.card(status() + input() + save() + rem()) + problems() + hIntro) },
      { name: 'Status først', note: 'Status og «Send på nytt» øverst; bytt og fjern som rader. Ulempe: bytte krever ett trykk ekstra.',
        html: () => scr(hdr('Hevy-nøkkel'), S.card(status() + '<b>2 økter er ikke i Hevy</b><p class="mu f14">Hevy svarte ikke. Vi prøver igjen av oss selv, med lengre pause for hver gang.</p>' + S.btn('Send på nytt', { block: true })) + S.list([{ title: 'Bytt nøkkel', chev: true }, { title: '<span class="dg">Fjern nøkkel</span>' }]) + hIntro) },
      { name: 'Svært enkel', note: 'Ett felt og én knapp midt på. Ulempe: lite plass til feilmeldinger.',
        html: () => scr(hdr('Hevy-nøkkel'), `<div class="c">${I('key', 36, 'pr')}</div><div class="c">${S.pill('Nøkkel lagret', 'ok')}</div>` + input() + save() + rem() + '<p class="mu f13 c">2 økter er ikke i Hevy · <span class="pr b">Send på nytt</span></p>' + hIntro.replace('lh f14', 'lh f14 c'), { bodyClass: 'center py8' }) },
      { name: 'Knapper nederst', note: 'Store knapper ved tommelen. Ulempe: tastaturet skyver dem opp over innholdet.',
        html: () => scr(hdr('Hevy-nøkkel'), hIntro + status() + input() + problems(), { foot: save({ size: 'l' }) + rem() }) },
      { name: 'Kompakt', note: 'Felt og knapp på samme linje. Ulempe: smalt felt for en lang nøkkel.',
        html: () => scr(hdr('Hevy-nøkkel'), `<div class="row between">${status()}${S.btn('Fjern nøkkel', { kind: 'dtext', size: 's' })}</div><div class="row"><div class="grow">${S.field({ placeholder: 'Lim inn en ny nøkkel' })}</div>${save({ block: false, size: 's' })}</div><div class="row"><span class="f13 grow mu">2 økter er ikke i Hevy. Hevy svarte ikke.</span>${S.btn('Send på nytt', { kind: 'text', size: 's' })}</div>` + hIntro) },
    ],
  });
  const hevyBase = () => scr(txt('Hevy-nøkkel'), hIntro + status() + input() + save() + rem());
  S.confirmViews({ id: 'fjern-nokkel', area: 'settings', title: 'Fjerne nøkkelen?', source: 'modules/hevySync/HevyKeyScreen.tsx', base: hevyBase, head: 'Fjerne nøkkelen?', msg: 'Nøkkelen slettes fra serveren, og økter som venter, sendes ikke. Du kan legge den inn igjen senere.', ok: 'Fjern nøkkel', danger: true, icon: 'key' });

  /* ---------- Import ---------- */
  const imp = () => S.header('Importer fra Hevy', { left: S.btn('Avbryt', { kind: 'text', size: 's' }) });
  const help = 'Velg CSV-filen du eksporterte fra Hevy (Profil → Innstillinger → Eksporter og importer data → Eksporter økter)';
  const steps = ['Åpne Profil i Hevy', 'Gå til Innstillinger → Eksporter og importer data', 'Trykk «Eksporter økter» og lagre filen', 'Velg CSV-filen her'];
  V({
    id: 'import-start', title: 'Importer fra Hevy: velg fil', source: 'modules/hevyImport/HevyImportScreen.tsx',
    now: () => scr(imp(), `<p class="lh mu">${help}</p>` + S.btn('Velg fil', { block: true })),
    rec: 1, why: 'Nummererte steg er mye lettere å følge enn én lang setning.',
    variants: [
      { name: 'Nummererte steg', note: 'Fire korte steg og knapp. Ulempe: litt mer tekst på siden.',
        html: () => scr(imp(), S.list(steps.map((s, i) => ({ title: s, lead: S.av(i + 1, 32) }))) + S.btn('Velg fil', { block: true, icon: 'upload' })) },
      { name: 'Svært enkel', note: 'Bare ikon og knapp, hjelpen i én grå linje. Ulempe: krever at du husker eksporten.',
        html: () => scr(imp(), `<div class="c">${I('upload', 48, 'pr')}</div>` + S.btn('Velg fil', { block: true }) + `<p class="mu f13 c lh">${help}</p>`, { bodyClass: 'center py8' }) },
      { name: 'Stor flate', note: 'Hele feltet kan trykkes. Ulempe: stiplet felt ser ut som dra-og-slipp fra PC.',
        html: () => scr(imp(), `<p class="lh mu">${help}</p><div class="card c" style="border-style:dashed;min-height:300px;justify-content:center;align-items:center">${I('upload', 40, 'pr')}<b class="f18">Velg fil</b><span class="mu f13">CSV fra Hevy</span></div>`) },
      { name: 'Knapp nederst', note: 'Stor knapp ved tommelen. Ulempe: stor luft midt på.',
        html: () => scr(imp(), `<b class="f20">Ta med øktene dine</b><p class="lh mu">${help}</p>`, { foot: S.btn('Velg fil', { block: true, size: 'l' }) }) },
      { name: 'Kompakt kort', note: 'Alt i ett lite kort. Ulempe: lite fremtredende.',
        html: () => scr(imp(), S.card(`<p class="f13 lh mu">${help}</p>` + S.btn('Velg fil', { kind: 'secondary', size: 's', block: true }))) },
    ],
  });
  const sumTxt = '<b class="f18">48 økter blir importert, 812 sett</b><p class="mu f14">3 økter fra filen finnes allerede og hoppes over.</p>';
  const linkIntro = '<p class="f14 lh">Disse øvelsene kjenner vi ikke igjen. Velg hvilken øvelse de er, ellers venter øktene.</p>';
  const linkRows = () => S.list([{ title: 'Skråbenk (maskin)', sub: '<span class="ok">Kobles til Skråbenkpress maskin</span>', trail: S.btn('Endre', { kind: 'text', size: 's' }) }, { title: 'Roing i kabel', sub: 'Ikke koblet', trail: S.btn('Velg øvelse', { kind: 'text', size: 's' }) }]);
  const openSearch = () => S.card('<b>Roing i kabel</b>' + S.search('Søk i øvelser', 'roing') + ['Sittende roing kabel', 'Roing med stang'].map((t) => S.li({ title: t, cls: 'tight' })).join(''));
  const skips = () => S.card('<b class="f14">Hoppet over eller endret</b><div class="f13 mu lh">• 2 tomme sett (uten vekt, reps eller tid)<br>• «Beindag» 3. mai 2026: samme starttid som en annen økt i filen</div>');
  const preview = () => S.card('<div class="f13 mu lh">1. des. 2026, 17:10 · Push · 16 sett<br>3. des. 2026, 16:45 · Pull · 18 sett<br>6. des. 2026, 11:02 · Legs · 15 sett</div>');
  const go = (o = {}) => S.btn('Importer 48 økter', Object.assign({ block: true }, o));
  const other = () => S.btn('Velg en annen fil', { kind: 'text', block: true });
  const sjekkNow = () => scr(imp(), sumTxt + linkIntro + linkRows() + skips() + preview() + go() + other());
  V({
    id: 'import-sjekk', title: 'Import: sjekk og koble øvelser', source: 'modules/hevyImport/ExerciseLinkList.tsx, MeasurementsPreview.tsx', info: 'for kroppsmål vises «Importer N dager med kroppsmål» og samme liste over det som utelates',
    now: sjekkNow,
    rec: 2, why: 'Importknappen er alltid synlig, så du slipper å bla til bunnen av en lang fil.',
    variants: [
      { name: 'Kort per del', note: 'Sammendrag, kobling og avvik i hvert sitt kort. Ulempe: knappen ligger langt nede.',
        html: () => scr(imp(), S.card(sumTxt) + S.card(linkIntro) + linkRows() + openSearch() + skips() + preview() + go() + other()) },
      { name: 'Fast knapp', note: 'Importknappen ligger fast nederst. Ulempe: mindre plass til listen.',
        html: () => scr(imp(), sumTxt + linkIntro + linkRows() + skips() + preview(), { foot: go() + other() }) },
      { name: 'Steg for steg', note: 'Først kobling, én øvelse om gangen, så bekreftelse. Ulempe: flere trykk ved mange øvelser.',
        html: () => scr(imp(), '<div class="prog"><i style="width:50%"></i></div><div class="mu f13">Øvelse 2 av 2 · 48 økter, 812 sett</div><b class="f20">Roing i kabel</b>' + linkIntro + S.search('Søk i øvelser', 'roing') + S.list([{ title: 'Sittende roing kabel', lead: S.art(), chev: true }, { title: 'Roing med stang', lead: S.art(), chev: true }]) + skips(), { foot: go() + other() }) },
      { name: 'Store flater', note: 'Ett stort kort per ukjent øvelse med stor velgeknapp. Ulempe: lang side med mange ukjente.',
        html: () => scr(imp(), sumTxt + linkIntro + S.card('<b class="f18">Skråbenk (maskin)</b><span class="ok f14">Kobles til Skråbenkpress maskin</span>' + S.btn('Endre', { kind: 'neutral', block: true, size: 'l' })) + S.card('<b class="f18">Roing i kabel</b>' + S.btn('Velg øvelse', { kind: 'secondary', block: true, size: 'l' })) + skips() + preview(), { foot: go({ size: 'l' }) + other() }) },
      { name: 'Kompakt', note: 'Avvik og øktliste er lukket til du trykker. Ulempe: avvik kan bli oversett.',
        html: () => scr(imp(), S.card('<b>48 økter · 812 sett</b><span class="mu f13">3 finnes allerede og hoppes over.</span>') + linkRows() + S.list([{ title: 'Hoppet over eller endret', val: '2', chev: true, cls: 'tight' }, { title: 'Øktene i filen', val: '48', chev: true, cls: 'tight' }]) + go() + other()) },
    ],
  });
  const HL = [['Økt nummer 25', '14. mars 2026'], ['Rekord i Benkpress: 82,5 kg × 5', '2. okt. 2026'], ['Første økt: Push', '4. jan. 2026']];
  const done = '<b class="f18">Importerte 48 økter, 812 sett</b>';
  const tl = () => S.card('<b>Høydepunkter</b><div class="f13 mu">48 økter · 17 rekorder · fra 4. jan. 2026</div>' + HL.map(([t, d]) => `<div class="row">${I('trophy', 18, 'pr')}<div class="grow f14">${t}<div class="f12 mu">${d}</div></div></div>`).join(''));
  const rep = () => '<b>Øktene du gjentar oftest</b>' + S.list([['Push', 14], ['Pull', 13], ['Legs', 11]].map(([t, n]) => ({ title: t, sub: n + ' ganger', trail: S.btn('Lag rutine', { kind: 'text', size: 's' }) })));
  const ferdig = (o = {}) => S.btn('Ferdig', Object.assign({ block: true }, o));
  V({
    id: 'import-ferdig', title: 'Import: ferdig med høydepunkter', source: 'modules/hevyImport/ImportHighlightsView.tsx',
    now: () => scr(S.header('Importer fra Hevy'), done + tl() + rep() + skips() + ferdig()),
    rec: 2, why: '«Lag rutine» er det nyttigste neste steget og kommer først, mens «Ferdig» alltid er synlig.',
    variants: [
      { name: 'Tre tall', note: 'Store tall øverst, så som i dag. Ulempe: litt pynt før handlingene.',
        html: () => scr(S.header('Importer fra Hevy'), done + S.card(S.metrics([['48', 'Økter', true], ['812', 'Sett'], ['17', 'Rekorder']])) + tl() + rep() + skips(), { foot: ferdig() }) },
      { name: 'Rutiner først', note: '«Lag rutine» øverst og «Ferdig» fast nederst. Ulempe: høydepunktene må blas til.',
        html: () => scr(S.header('Importer fra Hevy'), done + rep() + tl() + skips(), { foot: ferdig() }) },
      { name: 'Svært enkel', note: 'Hake og ett tall; resten ligger bak rader. Ulempe: mindre feiring, ett trykk ekstra.',
        html: () => scr(S.header('Importer fra Hevy'), `<div class="c"><span class="av" style="width:72px;height:72px;background:var(--oks);color:var(--ok)">${I('check', 36)}</span></div><div class="c">${done}</div>` + S.list([{ title: 'Høydepunkter', chev: true }, { title: 'Øktene du gjentar oftest', sub: 'Lag rutine', chev: true }, { title: 'Hoppet over eller endret', val: '2', chev: true }]), { bodyClass: 'center py8', foot: ferdig() }) },
      { name: 'Store knapper', note: 'Hver rutine har en stor «Lag rutine»-knapp. Ulempe: lang side.',
        html: () => scr(S.header('Importer fra Hevy'), done + [['Push', 14], ['Pull', 13], ['Legs', 11]].map(([t, n]) => S.card(`<div class="row between"><b class="f18">${t}</b><span class="mu">${n} ganger</span></div>${S.btn('Lag rutine', { kind: 'secondary', block: true })}`)).join('') + tl() + skips(), { foot: ferdig({ size: 'l' }) }) },
      { name: 'Kompakt', note: 'Alt tett på én skjerm. Ulempe: mye liten skrift.',
        html: () => scr(S.header('Importer fra Hevy'), done + '<div class="f13 mu">48 økter · 17 rekorder · fra 4. jan. 2026</div>' + S.list(HL.map(([t, d]) => ({ title: `<span class="f14">${t}</span>`, sub: d, cls: 'tight' }))) + S.list([['Push', 14], ['Pull', 13], ['Legs', 11]].map(([t, n]) => ({ title: `${t} · ${n} ganger`, cls: 'tight', trail: S.btn('Lag rutine', { kind: 'text', size: 's' }) }))) + skips() + ferdig({ size: 's' })) },
    ],
  });
  S.confirmViews({ id: 'avbryt-import', area: 'settings', title: 'Avbryte importen?', source: 'modules/hevyImport/HevyImportScreen.tsx', base: sjekkNow, head: 'Avbryte importen?', msg: 'Øvelsene du har koblet blir ikke lagret.', ok: 'Avbryt import', cancel: 'Fortsett', danger: true });
})();
