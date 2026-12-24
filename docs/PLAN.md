# Plan og arbeidsflyt

Kort plan for hvem som bygger hva, og i hvilken rekkefølge. Detaljene står i hver issue. SPEC.md er fasiten for oppførsel.

## Hvem gjør hva

| Hvem | Gjør | Label |
|---|---|---|
| Alle | Alle oppgaver i issues og milepæler; fordeles fritt | – |
| Claude | Planer, issues, synk/databaseinnhold og sluttsjekk per PR | `claude` |
| Copilot | Review når tilgjengelig (bonus, ikke port) | – |
| Storm | Velger når det er uklart, telefontester samlet, sier ja til PR-er som ikke er lavrisiko | – |

## Flyt for én milepæl

1. Den som tar en issue tar den i milepælen i rekkefølgen under, én issue = én gren = én PR (`Closes #N`, base `main`).
2. Kjør `npm run check` før PR-en åpnes. CI må være grønn.
3. Copilot reviewer hvis tilgjengelig; den som tar PR-en retter funnene selv. Uten Copilot gjelder steg 5 som normalt – ikke bruk ekstra tokens på å kompensere.
4. Når alle PR-ene i milepælen er grønne: Storm sier «M… er klar for sjekk» i Claude-tråden.
5. Claude sjekker hver PR én gang (diff + issue + regler), og at `docs/ARCHITECTURE.md` er oppdatert hvis diffen endrer flyt. Full uavhengig review for PR-er som rører synk, outbox, skjema, migreringer, innlogging eller dataflyt – avgjør ut fra filene i diffen, ikke bare labelen. UI-PR-er får én Claude-sjekk. Sjekk og review gjøres alltid av en annen modell enn den som skrev endringen.
6. PR-er med lav risiko (definert i `AGENTS.md`) merges når CI og sjekken er i orden, og telefontestes samlet etterpå. For resten lager Claude én testgren for milepælen, og Storm sier ja. Større UI-endringer, synk og innlogging telefontestes før merge.
7. Merge i rekkefølge, squash-melding uten AI-attribusjon. Rebase og ny CI bare ved konflikt, når PR-en rører samme filer som noe nylig merget, eller når den har migreringer.

## Regler for oppgaver

- Les issuen og byggebriefen i kommentarene. Gjør bare det som står, og ikke det under «Ikke gjør».
- Sjekk diffen mot akseptkriteriene selv før PR-en meldes klar.
- Synk, outbox, databaseskjema, migreringer og innlogging krever ekstra review (steg 5). Trenger du å endre dem, skriv det i issuen.
- Ingen hardkodede tekster: nøkler i både `nb` og `en`.
- Domenelogikk som rene funksjoner med tester (se AGENTS.md).
- Ikke stable PR-er på hverandre. Venter en PR på en annen, vent med å starte den.
- Saker merket «Venter på Storm» bygges ikke før Storm har svart i issuen.

## Rekkefølge

Oppgavene fordeles fritt; rekkefølgen under er anbefalt.
Bare åpne milepæler og saker står her. Saksnumrene ble nye da repoet ble offentlig (2026-12-20); ferdig arbeid før det finnes i det private arkivet `StormFit-private`.

| # | Milepæl | Innhold |
|---|---|---|
| 1 | M4b – Rutiner og egne øvelser | #1 (Push/Pull/Legs og Upper/Lower), #26, #27 |
| 2 | M6 – Hevy-sync | #18, #19, #20, #21, #22 |
| 3 | M5a – Klar for en venn | #3, #4, #5, #25, #28, #36 |
| 4 | M5b – Venner | Profiler og følge (#2, #6, #7, #8), så feed og synlighet (#9, #10, #11, #12, #34) |
| 5 | M7 – UI-finpuss | #29, #38, #39, #48 |

Løpende: Arbeidsflyt og vedlikehold (#40, #64, #65, #66, #67, #68).

Idébank (ikke planlagt): #13, #23, #31, #32, #37, #52–#58. Storm flytter en sak til en milepæl når den skal bygges.

## Bevis i PR og fast revisjon

**Bevis i PR-en.** Storm skal slippe å teste alt selv.
- UI-PR: skjermbilder er valgfrie. Storm eller agenten tar dem når det er nyttig.
- Synk/db-PR: en kort før/etter-test eller testutdata (f.eks. pgTAP eller Jest) som viser at oppførselen er endret.

**Fast revisjon.** Ved slutten av hver milepæl, eller ca. hver 50. PR (det som kommer først), kjøres én helhetsgjennomgang av koden: dårlig kode, døde eller meningsløse tester og opprydding. Funn blir issues (med milepæl, og label `idé` for ideer), ikke direkte endringer.

## Spare tokens

Bakgrunn: ca. 97 % av tokenene går til å lese samtalen på nytt for hver tur, hjelpeagenter starter med ca. 55k tokens, og cachen utløper etter ca. en times pause. Lange tråder og pauser er derfor dyre. Måling av 22 økter (desember 2026): tre tråder med 500+ turer leste 97–173M tokens hver, mens alle verktøyresultater til sammen var ca. 0,8M. Et resultat på 10k ved tur 50 av 500 koster 4,5M.

- Én tråd per milepæl eller sak. Lukk den når den er ferdig; ikke gjenbruk lange tråder over flere dager.
- Grense: ved ca. 150 turer eller ca. 200k kontekst skriver agenten en overlevering og ber om ny tråd, også midt i en sak.
- Status og logger hører hjemme i overleveringen i issuen eller PR-en, ikke i agentminnet. Minnet er korte fakta som gjelder over tid.
- Før en pause eller ved milepælslutt: skriv en kort overlevering (status, beslutninger, neste steg) i issuen eller PR-en, så en ny tråd starter derfra.
- Subagenter bare der det er verdt det. Behold uavhengig review for synk, database, migreringer og innlogging. Briefen er smal: issue, diff og regler, ikke hele samtalen.
- Ikke lim store logger, skjermbilder eller hele filer inn i chatten; les bare relevante deler (grep, utdrag).
- Hold AGENTS.md og CLAUDE.md korte og pek til detaljer.
- All GitHub-tekst skrives fra Mac-en, og ingen unødvendig PR-overvåking.

Traff du 5-timersgrensen: logg det utenfor Claude-tråden med `gh issue comment 40 --body "Traff grensen $(date '+%Y-%m-%d %H:%M')"`, så ser vi hvor ofte det skjer.
