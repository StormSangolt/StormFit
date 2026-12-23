# Personvernerklæring for StormFit (utkast)

> **Utkast til gjennomgang.** Punktene merket `TODO(Storm)` må fylles inn før teksten publiseres.
>
> Kortversjonen i appen (Innstillinger og innloggingen, #36) ligger i `apps/mobile/src/i18n/locales/{nb,en}/privacy.json`. Endres det hva appen lagrer eller sender, må begge oppdateres.

## 1. Hvem som er ansvarlig

- **Behandlingsansvarlig:** `TODO(Storm): navn / eventuelt foretak`
- **Kontaktadresse:** `TODO(Storm): e-postadresse for personvern- og slettehenvendelser`

## 2. Hvilke data StormFit lagrer

### Konto (ved innlogging)
- E-postadresse, passord (kryptert) og innloggingssesjon (håndteres av Supabase Auth).
- Profil: id, opprettelsesdato og valgt språk.

### Treningsdata (synkroniseres når du er innlogget)
- **Økter:** tittel, start- og sluttidspunkt, notater og synlighetsfelt.
- **Øvelser og sett i økter:** hvilke øvelser du trener, rekkefølge, øvelsesnotater, vekt, repetisjoner, tid, distanse, settype og når settet ble fullført.
- **Rutiner:** navn på rutiner, øvelser i rekkefølge og målantall sett/reps.
- **Egne øvelser:** navn, utstyr, type og muskler.
- **Kroppsdata:** kroppsvekt, og fettprosent og kroppsmål når de importeres.

### Innstillinger og lokal bruk (blir kun på telefonen)
- Appinnstillinger som tema, aksentfarge og vektenhet (`kg`/`lbs`).
- Pausetider per øvelse, det innebygde øvelsesbiblioteket og lokal synkroniseringskø (`outbox`).

## 3. Hvor dataene lagres

- StormFit er bygget offline-først: alle treningsdata lagres lokalt i en SQLite-database på telefonen din.
- Når du er innlogget og har internett, synkroniseres økter, øvelser, sett, rutiner og kroppsdata til **Supabase** (Postgres-database i skyen, region West EU).
- Bruker du appen uten innlogging (offline-modus), forlater ingen treningsdata telefonen.

## 4. Hvem som ser dataene dine

- **Andre brukere ser ikke treningen din.** Alle tabeller i Supabase er beskyttet med radnivå-tilgangskontroll (RLS), slik at kun din innloggede konto kan lese og endre dine økter, rutiner og kroppsdata.
- Innloggede brukere kan slå opp profiler (id, opprettelsesdato og språk), men ikke e-post.
- Den som drifter StormFit, har teknisk tilgang til databasen.
- Eventuell deling med venner kan komme senere, men er ikke aktivt i appen nå.
- Data selges ikke og deles ikke med annonsører.

## 5. Krasj- og feilrapportering (Sentry)

For å oppdage tekniske feil og krasj bruker appen **Sentry** (EU-region) når appen kjører med nett og feilrapportering er slått på i bygget:

- **Hva som sendes:** kun en fast tillatt liste med tekniske felt — feilkode (f.eks. `SP-*`), flyt/operasjon, HTTP-statuskode, offline-status, feiltype, appversjon, plattform, en tilfeldig anonym økt-ID per appstart, samt teknisk stack trace for feilsøking.
- **Hva som ikke sendes:** e-post, brukernavn, rå feilmeldinger, treningsinnhold, skjermbilder, Session Replay og ytelsessporing (Tracing) er slått av (`sendDefaultPii: false`).

## 6. Appoppdateringer (Expo)

Appen spør Expo (EAS Update) om nye versjoner. Expo får da IP-adresse, plattform, appversjon og en tilfeldig installasjons-id, men ingen treningsdata.

## 7. Eksport, sletting og rettigheter

- **Eksport av egne data:** Innstillinger → «Eksporter til JSON (alt)» gir én fil med profil, fullførte økter, rutiner, egne øvelser, pausetider, kroppsvekt og kroppsmål. «Eksporter til CSV» gir øktene alene.
- **Slette økter og rutiner:** Du kan slette enkeltøkter og rutiner direkte i appen. Når du er innlogget, synkroniseres slettingen også til serveren.
- **Slette lokal data:** Avinstallering av appen fjerner den lokale databasen på telefonen.
- **Slette konto og skydata:** `TODO(Storm): beskriv sletterutine (f.eks. send e-post til kontaktadressen eller knapp i appen) og forventet behandlingstid.`
- **Behandlingsgrunnlag:** `TODO(Storm): avklar behandlingsgrunnlag før publisering.`
- **Oppbevaringstid:** `TODO(Storm): avklar hvor lenge data lagres for aktive/inaktive kontoer og i sikkerhetskopier.`
