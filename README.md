<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/mobile/assets/brand/readme/stormfit-readme-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="apps/mobile/assets/brand/readme/stormfit-readme-light.png">
  <img alt="StormFit" src="apps/mobile/assets/brand/readme/stormfit-readme-light.png">
</picture>

# StormFit

StormFit er en app for å logge styrketrening og følge med på framgang. Du skriver inn øvelser, vekt og repetisjoner, og appen viser rekorder, statistikk og kalender. Du kan også følge venner og se øktene deres.

Appen virker uten nett. Det du logger, lagres på telefonen først og sendes til serveren når du er på nett igjen. Du mister ikke økter selv om du trener i en kjeller uten dekning.

Dette er et privat prosjekt jeg bruker selv og bygger videre på. Det er laget for Android.

| Aktiv økt | Statistikk | Framgang per øvelse | Kalender |
| --- | --- | --- | --- |
| <img src="docs/screenshots/active-workout.png" width="200" alt="Aktiv økt med sett, forrige vekt og personlig rekord"> | <img src="docs/screenshots/stats.png" width="200" alt="Statistikk med volum per uke og muskelbalanse"> | <img src="docs/screenshots/exercise-progress.png" width="200" alt="Graf over estimert 1RM i benkpress"> | <img src="docs/screenshots/calendar.png" width="200" alt="Kalender med treningsdager og månedstall"> |

Bildene viser demodata.

## Hva appen kan

- Logge økter med sett, vekt, reps, hviletimer og notater, og se forrige gang du tok øvelsen.
- Lage egne rutiner og egne øvelser. Over hundre øvelser har bilde og muskelkart.
- Se personlige rekorder, statistikk, muskelbalanse og en treningskalender.
- Følge venner og se øktene deres i en feed. Du velger selv om profilen din er åpen eller privat.
- Importere økter fra Hevy (CSV) og eksportere dataene dine.
- Norsk og engelsk.

## Hvordan det er bygget

- **Appen** er skrevet i TypeScript med Expo og React Native. Data ligger i en lokal SQLite-database.
- **Serveren** er Supabase (Postgres med innlogging og tilgangsregler per rad).
- **Synk:** hver endring legges i en kø (outbox) og sendes trygt flere ganger uten å lage duplikater.
- **Tjenester** snakker sammen med hendelser i stedet for å dele tabeller. Én av dem sender økter til Hevy.
- **Tester:** enhetstester for appen, databasetester for tilgangsreglene og en automatisk sjekk på GitHub for hver endring.

Mer detaljer står i [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Prøv det selv

**Installere på Android:** følg [docs/INSTALL.md](docs/INSTALL.md).

**Kjøre koden lokalt.** Du trenger Node 22.13 eller nyere, Docker og Expo Go på telefonen (samme wifi som maskinen).

```bash
npm install
npm run db:start                                      # starter lokal Supabase i Docker
cp apps/mobile/.env.example apps/mobile/.env.local    # fyll inn adressen og nøkkelen fra `npx supabase status`
cd apps/mobile && npx expo start                      # skann QR-koden med Expo Go
```

Vil du slippe Docker, kjører appen også helt uten server:
`cd apps/mobile && EXPO_PUBLIC_OFFLINE_MODE=1 npx expo start`

**Kjøre testene:**

```bash
npm run check          # typesjekk, lint, oversettelser, dokumentasjon og tester
npx supabase test db   # databasetester mot den lokale databasen
```

## Mappene

- `apps/mobile/`: selve appen (skjermer i `src/app`, funksjoner delt i moduler i `src/modules`)
- `supabase/`: databasemigreringer og databasetester
- `services/`: delte hendelsestyper og tjenesten som sender økter til Hevy
- `docs/`: arkitektur, drift, sikkerhet og personvern
- `SPEC.md`: hva appen skal gjøre. `AGENTS.md`: reglene for den som endrer koden.

## Lisens

Koden er MIT-lisensiert ([LICENSE](LICENSE)). Øvelsesdata fra Hevy er ikke en del av lisensen, se [NOTICE](NOTICE).
