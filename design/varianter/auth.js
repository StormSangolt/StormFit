/* Innlogging: Google og e-post/passord. Ingen Apple. */
(function () {
  const S = SF, I = SF.icon;
  const view = (d) => S.view(Object.assign({ area: 'auth', source: 'modules/auth/SignInScreen.tsx' }, d));
  const inp = (ph, value, o = {}) => `<div class="fld ${o.cls || 'outline'}" style="min-height:${o.h || 48}px"><span class="v ${value ? '' : 'ph'}">${value || ph}</span>${o.trail || ''}</div>`;
  const lab = (label, ph, value, o) => `<div><div class="lbl">${label}</div>${inp(ph, value, Object.assign({ cls: ' ' }, o))}</div>`;
  const eye = `<span class="mu">${I('eye', 20)}</span>`;
  const link = (t) => `<div class="pr b c" style="min-height:44px;display:flex;align-items:center;justify-content:center">${t}</div>`;
  const privacy = () => `<div class="row jc">${S.btn('Personvernerklæring', { kind: 'text', size: 's' })}</div>`;
  const logo = (s = 64) => `<div style="align-self:center;width:${s}px;height:${s}px;border-radius:18px;background:var(--prs);color:var(--pr);display:flex;align-items:center;justify-content:center">${I('dumbbell', s * 0.55)}</div>`;
  const h1 = (t, c = '') => `<div class="b ${c}" style="font-size:30px;letter-spacing:-.5px">${t}</div>`;
  const G = (o = {}) => S.btn('Fortsett med Google', Object.assign({ block: true, icon: 'google' }, o));
  const center = (body, o = {}) => S.screen({ body, bodyClass: 'center', foot: o.foot, header: o.header });
  const now = (title, inner) => center(h1(title) + S.card(inner, '', 'gap:12px;padding:16px') + privacy());
  const top = () => S.header('', { left: S.ib('back') , plain: true });

  view({ id: 'logg-inn', title: 'Logg inn',
    info: '«Glemt passord?» og feilmeldinger vises i e-post-steget',
    now: () => now('Logg inn', S.btn('Fortsett med Google', { block: true }) + link('Logg inn med e-post')),
    rec: 2, why: 'Google og e-post ligger på samme skjerm, så e-postbrukere sparer ett trykk.',
    variants: [
      { name: 'Nær i dag', note: 'Kort midt på med Google og lenke til e-post. Ulempe: ett trykk ekstra for e-post.', html: () => center(logo() + h1('StormFit', 'c') + S.card(G() + S.btn('Logg inn med e-post', { kind: 'neutral', block: true, icon: 'mail' })) + privacy()) },
      { name: 'Alt på én skjerm', note: 'Google øverst, e-post og passord rett under. Ulempe: mer å lese for den som bare bruker Google.', html: () => center(h1('Logg inn') + G({ kind: 'neutral' }) + '<div class="row mu f13"><div class="hr grow"></div>eller<div class="hr grow"></div></div>' + inp('E-post') + inp('Passord', '', { trail: eye }) + S.btn('Logg inn', { block: true }) + `<div class="row between">${S.btn('Glemt passord?', { kind: 'text', size: 's' })}${S.btn('Opprett konto', { kind: 'text', size: 's' })}</div>` + privacy()) },
      { name: 'Veldig enkel', note: 'Bare navnet og to valg, ingen ramme. Ulempe: litt naken.', html: () => center(h1('StormFit', 'c') + S.btn('Fortsett med Google', { block: true }) + link('Logg inn med e-post'), { foot: privacy() }) },
      { name: 'Store knapper nede', note: 'Knappene ved tommelen, merket i midten. Ulempe: tom øvre del.', html: () => center(logo(96) + h1('StormFit', 'c') + '<p class="mu c">Treningsloggen din, også uten nett.</p>', { foot: G({ size: 'l' }) + S.btn('Logg inn med e-post', { kind: 'neutral', block: true, size: 'l' }) + privacy() }) },
      { name: 'Kompakt øverst', note: 'Alt øverst i ett lite kort, god plass til tastaturet. Ulempe: ser tettpakket ut.', html: () => S.screen({ body: `<div class="f24 b" style="padding-top:12px">Logg inn</div>` + S.card(inp('E-post', '', { h: 44 }) + inp('Passord', '', { h: 44, trail: eye }) + `<div class="row">${S.btn('Logg inn', { size: 's', style: 'flex:1' })}${S.btn('Google', { kind: 'neutral', size: 's', icon: 'google', style: 'flex:1' })}</div><div class="row between">${S.btn('Glemt passord?', { kind: 'text', size: 's' })}${S.btn('Ingen konto? Opprett en', { kind: 'text', size: 's' })}</div>`) + privacy() }) },
    ] });

  const hintU = '<p class="mu f14">3–20 tegn: a–z, 0–9 og _. Andre brukere kan finne deg med dette navnet.</p>';
  const su = () => inp('E-post', 'deg@eksempel.no') + inp('Brukernavn', 'styrke_test') + hintU + inp('Passord (minst 8 tegn)', '••••••••••', { trail: eye }) + inp('Gjenta passord', '••••••••••');
  const have = 'Har du konto? Logg inn';
  view({ id: 'opprett-konto', title: 'Opprett konto',
    info: 'feil vises i rødt over knappen',
    now: () => now('Opprett konto', su() + S.btn('Opprett konto', { block: true }) + link(have)),
    rec: 2, why: 'Faste etiketter gjør at du ser hva hvert felt er også etter at du har fylt det ut.',
    variants: [
      { name: 'Nær i dag', note: 'Kort midtstilt med hint-tekst i feltene. Ulempe: etiketten forsvinner når du skriver.', html: () => now('Opprett konto', su() + '<div class="dg f14">Passordene er ikke like.</div>' + S.btn('Opprett konto', { block: true }) + link(have)) },
      { name: 'Faste etiketter', note: 'Etikett over hvert fylte felt, ingen ramme rundt. Ulempe: litt høyere.', html: () => S.screen({ header: top(), body: h1('Opprett konto') + lab('E-post', '', 'deg@eksempel.no') + lab('Brukernavn', '', 'styrke_test') + hintU + lab('Passord (minst 8 tegn)', '', '••••••••••', { trail: eye }) + lab('Gjenta passord', '', '••••••••••') + S.btn('Opprett konto', { block: true }) + link(have) + privacy() }) },
      { name: 'Veldig enkel', note: 'Felt med strek mellom, hint bare når feltet er valgt. Ulempe: reglene for brukernavn synes ikke med en gang.', html: () => S.screen({ header: top(), body: h1('Opprett konto') + S.card(['deg@eksempel.no', 'styrke_test', '••••••••••', 'Gjenta passord'].map((v, i) => `<div class="li"><span class="grow ${i === 3 ? 'mu' : ''}">${v}</span>${i === 2 ? eye : ''}</div>`).join(''), 'flushc') + S.btn('Opprett konto', { block: true }) + link(have) }) },
      { name: 'Store felt', note: 'Høye felt og stor knapp nede. Ulempe: tastaturet dekker mer.', html: () => S.screen({ header: top(), body: h1('Opprett konto') + inp('E-post', 'deg@eksempel.no', { h: 60 }) + inp('Brukernavn', 'styrke_test', { h: 60 }) + hintU + inp('Passord', '••••••••••', { h: 60, trail: eye }) + inp('Gjenta passord', '', { h: 60 }), foot: S.btn('Opprett konto', { block: true, size: 'l' }) + link(have) }) },
      { name: 'To steg', note: 'Først e-post og brukernavn, så passord. Ulempe: ett trykk mer.', html: () => S.screen({ header: top(), body: h1('Opprett konto') + '<div class="row"><div class="prog grow"><i style="width:100%"></i></div><div class="prog grow"><i style="width:0"></i></div></div><p class="mu f13">Steg 1 av 2</p>' + lab('E-post', '', 'deg@eksempel.no') + lab('Brukernavn', '', 'styrke_test', { trail: I('check', 18, 'ok') }) + hintU + S.btn('Neste', { block: true }) + link(have) }) },
    ] });

  /* 6-digit code */
  const boxes = (val = '4821', h = 56) => `<div class="row g6">${Array.from({ length: 6 }, (_, i) => `<div class="fld num grow ${i === val.length ? 'focus' : ''}" style="min-height:${h}px;font-size:24px">${val[i] || ''}</div>`).join('')}</div>`;
  const code = (h = 52) => `<div class="fld outline num" style="min-height:${h}px;font-size:24px;letter-spacing:8px">4821<span class="mu">00</span></div>`;
  const sent = '<p class="mu f14 lh">Vi har sendt en kode til deg@eksempel.no. Skriv den inn her.</p>';
  const again = () => `<div class="row between">${S.btn('Send ny kode', { kind: 'text', size: 's' })}${S.btn('Tilbake', { kind: 'text', size: 's' })}</div>`;
  view({ id: 'bekreft-epost', title: 'Bekreft e-post',
    info: '«Ny kode er sendt.» og kodefeil vises under feltet',
    now: () => now('Bekreft e-post', sent + code() + S.btn('Bekreft', { block: true }) + again()),
    rec: 2, why: 'Seks ruter viser med en gang hvor mange sifre som mangler.',
    variants: [
      { name: 'Nær i dag', note: 'Ett felt i kort. Ulempe: ser ikke hvor mange sifre som gjenstår.', html: () => now('Bekreft e-post', sent + code() + '<div class="mu f14">Ny kode er sendt.</div>' + S.btn('Bekreft', { block: true }) + again()) },
      { name: 'Seks ruter', note: 'Ett felt tegnet som seks ruter. Ulempe: litt mer å kode.', html: () => center(h1('Bekreft e-post') + sent + boxes() + S.btn('Bekreft', { block: true }) + again() + privacy()) },
      { name: 'Veldig enkel', note: 'Stor kode midt på, lenker under. Ulempe: lite forklaring.', html: () => center('<p class="mu c">Kode sendt til deg@eksempel.no</p><div class="c f48 b num" style="letter-spacing:8px">4821<span class="mu">··</span></div>' + S.btn('Bekreft', { block: true }) + again()) },
      { name: 'Talltaster', note: 'Store egne talltaster. Ulempe: systemets kodeforslag fra e-post vises ikke.', html: () => S.screen({ body: `<div class="col g12" style="padding-top:32px">${h1('Bekreft e-post')}${sent}${boxes()}${again()}${S.btn('Bekreft', { block: true, size: 'l' })}</div>`, bar: `<div class="keys" style="grid-template-columns:repeat(3,1fr)">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) => `<span style="min-height:56px">${k === '⌫' ? I('bksp', 22) : k}</span>`).join('')}</div>` }) },
      { name: 'Bunnark', note: 'Koden tastes i et ark over skjemaet. Ulempe: skjemaet bak blir bare pynt.', html: () => center(h1('Opprett konto') + inp('E-post', 'deg@eksempel.no')) + S.sheet('<h5>Bekreft e-post</h5>' + sent + boxes('4821', 48) + S.btn('Bekreft', { block: true }) + again()) },
    ] });

  const fh = '<p class="mu f14 lh">Skriv inn e-posten din, så sender vi deg en kode.</p>';
  const back = () => link('Tilbake');
  view({ id: 'glemt-passord', title: 'Glemt passord',
    now: () => now('Glemt passord', fh + inp('E-post') + S.btn('Send kode', { block: true }) + back()),
    rec: 1, why: 'Ett felt og én knapp øverst, så tastaturet aldri dekker noe.',
    variants: [
      { name: 'Øverst', note: 'Tittel og felt øverst, tilbake-pil. Ulempe: mye tomt under.', html: () => S.screen({ header: top(), body: h1('Glemt passord') + fh + lab('E-post', 'E-post', 'deg@eksempel.no') + S.btn('Send kode', { block: true }) }) },
      { name: 'Nær i dag', note: 'Kort midtstilt, med feilmelding under feltet. Ulempe: kortet flytter seg når tastaturet åpnes.', html: () => now('Glemt passord', fh + inp('E-post', 'deg@eksempel', { cls: 'err' }) + '<div class="dg f14">Skriv inn en gyldig e-postadresse.</div>' + S.btn('Send kode', { block: true }) + back()) },
      { name: 'Bunnark', note: 'Et lite ark over innloggingen. Ulempe: arket må flyttes opp over tastaturet.', html: () => center(h1('Logg inn') + inp('E-post') + inp('Passord') + S.btn('Logg inn', { block: true })) + S.sheet('<h5>Glemt passord</h5>' + fh + inp('E-post', 'deg@eksempel.no') + S.btn('Send kode', { block: true }) + S.btn('Tilbake', { kind: 'text', block: true })) },
      { name: 'Stor', note: 'Stort felt og knapp nede. Ulempe: avstand mellom felt og knapp.', html: () => S.screen({ header: top(), body: logo(72) + h1('Glemt passord', 'c') + fh + inp('E-post', 'deg@eksempel.no', { h: 60 }), foot: S.btn('Send kode', { block: true, size: 'l' }) + back() }) },
      { name: 'Kompakt', note: 'Felt og knapp på samme linje. Ulempe: lite plass til lang e-post.', html: () => S.screen({ header: S.header('Glemt passord', { left: S.ib('back') }), body: fh + `<div class="row"><div class="grow">${inp('E-post', 'deg@eksempel.no', { h: 44 })}</div>${S.btn('Send kode', { size: 's' })}</div>` }) },
    ] });

  const rh = '<p class="mu f14 lh">Hvis deg@eksempel.no har en konto, har vi sendt en kode dit. Skriv inn koden og velg et nytt passord.</p>';
  const pw = (h) => inp('Passord (minst 8 tegn)', '••••••••••', { trail: eye, h }) + inp('Gjenta passord', '', { h });
  view({ id: 'nytt-passord', title: 'Nytt passord',
    info: 'etter «Send ny kode»: «Bruk den nyeste koden du har fått …»',
    now: () => now('Nytt passord', rh + code() + pw() + S.btn('Lagre passord', { block: true }) + again()),
    rec: 2, why: 'Kode og passord er delt med egne overskrifter, så rekkefølgen er tydelig.',
    variants: [
      { name: 'Nær i dag', note: 'Alt i ett kort. Ulempe: langt skjema midtstilt.', html: () => now('Nytt passord', rh + code() + pw() + '<div class="mu f14">Bruk den nyeste koden du har fått. Kommer det ingen, vent et minutt og prøv igjen.</div>' + S.btn('Lagre passord', { block: true }) + again()) },
      { name: 'Delt i to', note: 'Seks ruter for koden, så passord under egen overskrift. Ulempe: litt høyere.', html: () => S.screen({ header: top(), body: h1('Nytt passord') + rh + '<div class="lbl">Kode</div>' + boxes('4821', 48) + '<div class="lbl">Passord</div>' + pw() + S.btn('Lagre passord', { block: true }) + again() }) },
      { name: 'Veldig enkel', note: 'Tre rader i ett kort. Ulempe: lite skille mellom kode og passord.', html: () => S.screen({ header: top(), body: h1('Nytt passord') + '<p class="mu f14">Koden er sendt til deg@eksempel.no.</p>' + S.card(`<div class="li"><span class="grow num">4821··</span></div><div class="li"><span class="grow">••••••••••</span>${eye}</div><div class="li"><span class="grow mu">Gjenta passord</span></div>`, 'flushc') + S.btn('Lagre passord', { block: true }) + again() }) },
      { name: 'Store felt', note: 'Høye felt og fast knapp nede. Ulempe: tar mye plass med tastatur.', html: () => S.screen({ header: top(), body: h1('Nytt passord') + rh + code(60) + pw(60), foot: S.btn('Lagre passord', { block: true, size: 'l' }) + again() }) },
      { name: 'To steg', note: 'Først koden, så passordet. Ulempe: feil kode oppdages først etter steg to.', html: () => S.screen({ header: top(), body: h1('Nytt passord') + '<p class="mu f13">Steg 2 av 2 · koden er skrevet inn</p>' + pw(52) + S.btn('Lagre passord', { block: true }) + again() }) },
    ] });
})();
