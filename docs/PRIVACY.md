# Personvernerklæring for StormFit (utkast)

> **Utkast til gjennomgang.** Punktene merket `TODO(Storm)` må fylles inn før teksten publiseres eller lenkes fra appen.

## 1. Hvem som er ansvarlig

- **Behandlingsansvarlig:** `TODO(Storm): navn / eventuelt foretak`
- **Kontaktadresse:** `TODO(Storm): e-postadresse for personvern- og slettehenvendelser`

## 2. Hvilke data StormFit lagrer

### Konto (ved innlogging)
- E-postadresse og innloggingssesjon (håndteres av Supabase Auth).

### Treningsdata (synkroniseres når du er innlogget)
- **Økter:** tittel, start- og sluttidspunkt, notater og synlighetsfelt.
- **Øvelser og sett i økter:** hvilke øvelser du trener, rekkefølge, øvelsesnotater, vekt, repetisjoner, tid, distanse, settype og når settet ble fullført.
- **Rutiner:** navn på rutiner, øvelser i rekkefølge og målantall sett/reps.

### Innstillinger og lokal bruk (blir kun på telefonen)
- Appinnstillinger som tema, aksentfarge, vektenhet (`kg`/`lbs`) og språk.
- Pausetider per øvelse, det innebygde øvelsesbiblioteket og lokal synkroniseringskø (`outbox`).

## 3. Hvor dataene lagres

- StormFit er bygget offline-først: alle treningsdata lagres lokalt i en SQLite-database på telefonen din.
- Når du er innlogget og har internett, synkroniseres økter, øvelser, sett og rutiner til **Supabase** (Postgres-database i skyen, region West EU).
- Bruker du appen uten innlogging (offline-modus), forlater ingen treningsdata telefonen.

## 4. Hvem som ser dataene dine

- **Bare deg.** Alle tabeller i Supabase er beskyttet med radnivå-tilgangskontroll (RLS), slik at kun din innloggede konto kan lese og endre dine økter og rutiner.
- Eventuell deling med venner kan komme senere, men er ikke aktivt i appen nå.
- Data selges ikke og deles ikke med annonsører.

## 5. Krasj- og feilrapportering (Sentry)

For å oppdage tekniske feil og krasj bruker appen **Sentry** (EU-region) når appen kjører med nett og feilrapportering er slått på i bygget:

- **Hva som sendes:** kun en fast tillatt liste med tekniske felt — feilkode (f.eks. `SP-*`), flyt/operasjon, HTTP-statuskode, offline-status, feiltype, appversjon, plattform, en tilfeldig anonym økt-ID per appstart, samt teknisk stack trace for feilsøking.
- **Hva som ikke sendes:** e-post, brukernavn, rå feilmeldinger, treningsinnhold, skjermbilder, Session Replay og ytelsessporing (Tracing) er slått av (`sendDefaultPii: false`).

## 6. Eksport, sletting og rettigheter

- **Eksport av egne data:** `TODO(Storm): beskriv tilgjengelig eksportmulighet i appen (f.eks. CSV-eksport av økter) og hvilket format som eksporteres.`
- **Slette økter og rutiner:** Du kan slette enkeltøkter og rutiner direkte i appen. Når du er innlogget, synkroniseres slettingen også til serveren.
- **Slette lokal data:** Avinstallering av appen fjerner den lokale databasen på telefonen.
- **Slette konto og skydata:** `TODO(Storm): beskriv sletterutine (f.eks. send e-post til kontaktadressen eller knapp i appen) og forventet behandlingstid.`
- **Behandlingsgrunnlag:** `TODO(Storm): avklar behandlingsgrunnlag før publisering.`
- **Oppbevaringstid:** `TODO(Storm): avklar hvor lenge data lagres for aktive/inaktive kontoer og i sikkerhetskopier.`
