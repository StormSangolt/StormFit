# Designvarianter av StormFit

Bare skisser. Ingen appkode er endret, og all data er oppdiktet.

## Slik åpner du
Hent grenen `claude/design-varianter-2026-12-26` og dobbeltklikk `design/varianter/index.html`.
Velg visning i menyen, bla sidelengs mellom «Nå» og V1–V5, trykk «Velg», og så «Kopier valgene».
«Mine valg» har også en knapp som fyller inn alle anbefalingene du ikke har valgt selv.

## Anbefalt stil: K1 «Rolig kort»
Den bygger på øktskjermen du liker, ser lik ut på Android og iPhone, og krever minst ny kode.
Liquid Glass (K5): hvis du vil ha det, bare på det som flyter (nivå A). Glass på alt blir grått og
utydelig på svart bakgrunn. Ekte glass finnes bare på iPhone med iOS 26+.

## Anbefalt variant per visning (tallet er V-nummeret)
- **Aktiv økt:** aktiv-okt 1, aktiv-okt-tom 1, tastatur 1, hvilelinje 1, hvilevelger 1, ovelsesmeny 1, settype 1, flytt-ovelse 1, angre-linje 1, rekord 3, okt-boble 1, slett-ovelse 2, forkast-okt 2, erstatt-dialog 2, tung-vekt 1, okt-pagar 2
- **Hjem, Trening, Profil:** hjem 1, hjem-tom 1, velg-brukernavn 1, trening 1, trening-aktiv 2, profil 1, profil-tom 1, profil-varsler 2, fanelinje 2, profilbilde 3
- **Rutiner:** rutine-vis 1, rutine-rediger 1, rutine-meny 1, ferdiglagde 2, slett-rutine 2, forkast-rutine 2
- **Øvelser:** velg-ovelser 1, erstatt-ovelse 2, velger-tom 1, filter-ark 2, ny-ovelse 5, muskelvalg 1, ovelse-side 2, ovelse-historikk 3, ovelse-howto 1, forkast-ovelse 2
- **Fullføre og historikk:** uferdige-sett 1, ingen-sett 2, oppsummering 5, okt-detalj 2, rediger-okt 1, slett-okt 2, forkast-endringer 2, rett-verdier 2
- **Statistikk, kalender, vekt:** statistikk 2, statistikk-tom 2, ovelse-statistikk 3, periodevelger 3, dagkalender 3, kalender-maned 1, kalender-ar 2, kalender-flere 1, kroppsvekt 4, slett-maling 2, slett-kroppsmal 2
- **Innstillinger og import:** innstillinger 1, eksport-valg 2, slett-konto 2, slett-konto-feil 2, personvern 3, hevy-nokkel 2, fjern-nokkel 2, import-start 1, import-sjekk 2, import-ferdig 2, avbryt-import 2
- **Venner:** finn-folk 2, foresporsler 1, bruker-okter 2, bruker-statistikk 1, bruker-privat 2, feed-okt 1, sosial-feil 1
- **Innlogging:** logg-inn 2, opprett-konto 2, bekreft-epost 2, glemt-passord 1, nytt-passord 2
- **Felles:** bunnark 1, dialog 2, melding 2, tom-tilstand 1, feilside 1, ukjent-lenke 1, lasting 2

## Hva som mangler eller er forenklet
- Alle 91 visningene i `OVERSIKT.md` har «Nå» og fem varianter.
- Noen varianter foreslår ting appen ikke har i dag (f.eks. «Huk av alle», datosnarveier, ±0,1 kg,
  nylig brukte øvelser i tom økt, «Kopier feilkode»). De må bestilles som egne saker.
- Personvernteksten er forkortet. «Nå» for aktiv økt er fra PR #383.

## Ikke sjekket
- «Nå» er tegnet fra koden, ikke sammenlignet med appen på telefon. Avstander og ikoner kan avvike litt.
- Glass er etterlignet med CSS. Bare sett i Chromium, ikke i Safari eller på telefon.
- Kontrast er ikke målt. Ikke hver skjerm er sett i både mørkt og lyst, og lange sider er ikke bladd til bunnen.
