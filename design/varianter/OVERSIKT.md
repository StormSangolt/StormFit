# Oversikt over alle visninger

Avkrysset = «Nå» og fem varianter finnes i `index.html`. Kildene ligger under `apps/mobile/src/`.

## Aktiv økt (workout.js)
- [x] `aktiv-okt` Aktiv økt, `modules/workout/ActiveWorkoutScreen.tsx` (grenen `feat/calm-active-workout`)
- [x] `aktiv-okt-tom` Aktiv økt uten øvelser, `modules/workout/ActiveWorkoutScreen.tsx`
- [x] `tastatur` Talltastatur, `modules/workout/NumberKeypad.tsx`, `KeypadPanel.tsx`
- [x] `hvilelinje` Hvilelinje, `modules/workout/RestTimerBar.tsx`
- [x] `hvilevelger` Velg hviletid, `modules/workout/RestPicker.tsx`
- [x] `ovelsesmeny` Meny for en øvelse, `modules/workout/ExerciseMenu.tsx`
- [x] `settype` Velg settype, `modules/workout/SetKindPicker.tsx`
- [x] `flytt-ovelse` Flytte en øvelse (dra), `modules/workout/ExerciseDrag.tsx`
- [x] `angre-linje` «Sett slettet · Angre», `modules/workout/UndoBar.tsx`
- [x] `rekord` Ny personlig rekord, `modules/workout/PrNotice.tsx`
- [x] `okt-boble` Boble for pågående økt, `modules/workout/ResumeBubble.tsx`
- [x] `slett-ovelse` Dialog: slette øvelsen?, `ActiveWorkoutScreen.tsx`
- [x] `forkast-okt` Dialog: forkaste økten?, `modules/workout/confirmDiscard.ts`
- [x] `erstatt-dialog` Dialog: erstatte øvelsen?, `modules/workout/ReplaceLosesSetsDialog.tsx`
- [x] `tung-vekt` Varsel: uvanlig tung vekt (gul boks under settet), `modules/workout/SetRow.tsx`
- [x] `okt-pagar` Dialog: en økt pågår allerede, `modules/workout/askStartOverActive.ts`

## Hjem, Trening, Profil (tabs.js)
- [x] `hjem` Hjem med feed, `app/(tabs)/index.tsx`, `modules/social/FeedList.tsx`
- [x] `hjem-tom` Hjem uten økter, `app/(tabs)/index.tsx`
- [x] `velg-brukernavn` Kort: velg brukernavn, `modules/profile/UsernamePrompt.tsx`
- [x] `trening` Trening-fanen, `app/(tabs)/workout.tsx`, `modules/routines/RoutineList.tsx`
- [x] `trening-aktiv` Trening med pågående økt og uten rutiner, `app/(tabs)/workout.tsx`
- [x] `profil` Profil, `modules/profile/ProfileScreen.tsx`
- [x] `profil-tom` Profil uten økter, `modules/profile/ProfileScreen.tsx`
- [x] `profil-varsler` Profil med synk- og Hevy-varsler, `ProfileScreen.tsx`, `WorkoutHistoryCard.tsx`
- [x] `fanelinje` Fanelinjen, `app/(tabs)/_layout.tsx`
- [x] `profilbilde` Valg for profilbilde, `modules/social/OwnAvatar.tsx`

## Rutiner (routines.js)
- [x] `rutine-vis` Se en rutine, `modules/routines/RoutinePreviewScreen.tsx`
- [x] `rutine-rediger` Lag / rediger rutine, `modules/routines/RoutineEditorScreen.tsx`
- [x] `rutine-meny` Meny for en rutine, `modules/routines/RoutineMenu.tsx`
- [x] `ferdiglagde` Ferdiglagde programmer, `modules/routines/RoutineList.tsx`
- [x] `slett-rutine` Dialog: slette rutinen?, `RoutineEditorScreen.tsx`
- [x] `forkast-rutine` Dialog: forkaste endringene?, `RoutineEditorScreen.tsx`

## Øvelser (exercises.js)
- [x] `velg-ovelser` Velg øvelser, `modules/exercises/ExercisePickerScreen.tsx`
- [x] `erstatt-ovelse` Erstatt øvelse, `ExercisePickerScreen.tsx`
- [x] `velger-tom` Ingen treff i søket, `ExercisePickerScreen.tsx`
- [x] `filter-ark` Filter: muskel / utstyr, `modules/exercises/OptionSheet.tsx`
- [x] `ny-ovelse` Ny øvelse, `modules/exercises/CreateExerciseForm.tsx`
- [x] `muskelvalg` Velg muskler, `modules/exercises/MusclePickerPage.tsx`
- [x] `ovelse-side` Øvelsesside, Oversikt, `modules/exercises/ExerciseDetailScreen.tsx`
- [x] `ovelse-historikk` Øvelsesside, Historikk, `modules/stats/ExerciseHistoryList.tsx`
- [x] `ovelse-howto` Øvelsesside, Slik gjør du, `ExerciseDetailScreen.tsx`
- [x] `forkast-ovelse` Dialog: forkaste øvelsen?, `CreateExerciseForm.tsx`

## Fullføre og historikk (history.js)
- [x] `uferdige-sett` Ark: uferdige sett, `modules/workout/IncompleteSetsSheet.tsx`
- [x] `ingen-sett` Dialog: ingen fullførte sett, `modules/workout/confirmFinish.ts`
- [x] `oppsummering` Ark: oppsummering og lagre, `modules/workout/FinishSummarySheet.tsx`, `VisibilityPicker.tsx`
- [x] `okt-detalj` Se en lagret økt, `modules/workout/WorkoutDetailScreen.tsx`
- [x] `rediger-okt` Rediger økt, `modules/workout/WorkoutEditScreen.tsx`
- [x] `slett-okt` Dialog: slette økten?, `WorkoutDetailScreen.tsx`, `WorkoutHistoryCard.tsx`
- [x] `forkast-endringer` Dialog: forkaste endringene i økten?, `WorkoutEditScreen.tsx`
- [x] `rett-verdier` Dialog: rett opp verdiene, `WorkoutEditScreen.tsx`

## Statistikk, kalender, kroppsvekt (stats.js)
- [x] `statistikk` Statistikk, `modules/stats/StatsScreen.tsx`
- [x] `statistikk-tom` Statistikk uten øvelser, `StatsScreen.tsx`
- [x] `ovelse-statistikk` Statistikk for en øvelse, `modules/stats/ExerciseStatsScreen.tsx`
- [x] `periodevelger` Velg periode, `modules/stats/PeriodPicker.tsx`
- [x] `dagkalender` Velg dato, `modules/stats/DayCalendar.tsx`
- [x] `kalender-maned` Kalender, måned, `modules/profile/CalendarScreen.tsx`
- [x] `kalender-ar` Kalender, år, `CalendarYearView.tsx`
- [x] `kalender-flere` Kalender, flere år, `CalendarMultiYearView.tsx`
- [x] `kroppsvekt` Kroppsvekt, `modules/profile/BodyWeightScreen.tsx`
- [x] `slett-maling` Dialog: slette måling?, `BodyWeightScreen.tsx`
- [x] `slett-kroppsmal` Dialog: slette fettprosent og kroppsmål?, `BodyWeightScreen.tsx`

## Innstillinger og import (settings.js)
- [x] `innstillinger` Innstillinger, `modules/profile/SettingsScreen.tsx`, `LanguagePicker.tsx`, `UsernameSetting.tsx`
- [x] `eksport-valg` Valg: lagre eller del filen (Android), `SettingsScreen.tsx`
- [x] `slett-konto` Dialog: slette kontoen?, `SettingsScreen.tsx`
- [x] `slett-konto-feil` Dialog: kunne ikke slette (uten nett), `SettingsScreen.tsx`
- [x] `personvern` Personvern, `modules/profile/PrivacyScreen.tsx`
- [x] `hevy-nokkel` Hevy-nøkkel, `modules/hevySync/HevyKeyScreen.tsx`
- [x] `fjern-nokkel` Dialog: fjerne nøkkelen?, `HevyKeyScreen.tsx`
- [x] `import-start` Importer fra Hevy, velg fil, `modules/hevyImport/HevyImportScreen.tsx`
- [x] `import-sjekk` Import: forhåndsvisning og kobling, `ExerciseLinkList.tsx`, `MeasurementsPreview.tsx`
- [x] `import-ferdig` Import: ferdig med høydepunkter, `ImportHighlightsView.tsx`
- [x] `avbryt-import` Dialog: avbryte importen?, `HevyImportScreen.tsx`

## Venner (social.js)
- [x] `finn-folk` Finn folk, `modules/social/UserSearchScreen.tsx`
- [x] `foresporsler` Følgeforespørsler, `modules/social/FollowRequestsScreen.tsx`
- [x] `bruker-okter` Profilen til en annen, økter, `modules/social/UserProfileScreen.tsx`
- [x] `bruker-statistikk` Profilen til en annen, statistikk, `modules/social/ProfileStats.tsx`
- [x] `bruker-privat` Privat profil, `UserProfileScreen.tsx`, `FollowButton.tsx`
- [x] `feed-okt` Økt åpnet fra feeden, `modules/social/FeedWorkoutScreen.tsx`
- [x] `sosial-feil` Får ikke kontakt / økten finnes ikke, `modules/social/LoadFailed.tsx`

## Innlogging (auth.js)
- [x] `logg-inn` Logg inn, `modules/auth/SignInScreen.tsx`
- [x] `opprett-konto` Opprett konto, `SignInScreen.tsx`
- [x] `bekreft-epost` Bekreft e-post med kode, `SignInScreen.tsx`
- [x] `glemt-passord` Glemt passord, `SignInScreen.tsx`
- [x] `nytt-passord` Nytt passord, `SignInScreen.tsx`

## Felles deler (shared.js)
- [x] `bunnark` Felles bunnark, `lib/ui/Sheet.tsx`, `DragSheet.tsx`
- [x] `dialog` Felles dialog, `lib/ui/ConfirmDialog.tsx`
- [x] `melding` Kort melding (toast), `lib/ui/Toast.tsx`
- [x] `tom-tilstand` Tom tilstand, `lib/ui/EmptyState.tsx`
- [x] `feilside` Noe gikk galt, `lib/ErrorView.tsx`, `app/_layout.tsx`
- [x] `ukjent-lenke` Fant ikke siden, `app/+not-found.tsx`
- [x] `lasting` Lasting ved oppstart, `app/_layout.tsx`
