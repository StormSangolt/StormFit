# Oversikt over alle visninger

Avkrysset = «Nå» og fem varianter finnes i `index.html`. Kildene ligger under `apps/mobile/src/`.

## Aktiv økt (workout.js)
- [ ] `aktiv-okt` Aktiv økt, `modules/workout/ActiveWorkoutScreen.tsx` (grenen `feat/calm-active-workout`)
- [ ] `aktiv-okt-tom` Aktiv økt uten øvelser, `modules/workout/ActiveWorkoutScreen.tsx`
- [ ] `tastatur` Talltastatur, `modules/workout/NumberKeypad.tsx`, `KeypadPanel.tsx`
- [ ] `hvilelinje` Hvilelinje, `modules/workout/RestTimerBar.tsx`
- [ ] `hvilevelger` Velg hviletid, `modules/workout/RestPicker.tsx`
- [ ] `ovelsesmeny` Meny for en øvelse, `modules/workout/ExerciseMenu.tsx`
- [ ] `settype` Velg settype, `modules/workout/SetKindPicker.tsx`
- [ ] `flytt-ovelse` Flytte en øvelse (dra), `modules/workout/ExerciseDrag.tsx`
- [ ] `angre-linje` «Sett slettet · Angre», `modules/workout/UndoBar.tsx`
- [ ] `rekord` Ny personlig rekord, `modules/workout/PrNotice.tsx`
- [ ] `okt-boble` Boble for pågående økt, `modules/workout/ResumeBubble.tsx`
- [ ] `slett-ovelse` Dialog: slette øvelsen?, `ActiveWorkoutScreen.tsx`
- [ ] `forkast-okt` Dialog: forkaste økten?, `modules/workout/confirmDiscard.ts`
- [ ] `erstatt-dialog` Dialog: erstatte øvelsen?, `modules/workout/ReplaceLosesSetsDialog.tsx`
- [ ] `tung-vekt` Dialog: uvanlig tung vekt, `modules/workout/SetRow.tsx`
- [ ] `okt-pagar` Dialog: en økt pågår allerede, `modules/workout/askStartOverActive.ts`

## Hjem, Trening, Profil (tabs.js)
- [ ] `hjem` Hjem med feed, `app/(tabs)/index.tsx`, `modules/social/FeedList.tsx`
- [ ] `hjem-tom` Hjem uten økter, `app/(tabs)/index.tsx`
- [ ] `velg-brukernavn` Kort: velg brukernavn, `modules/profile/UsernamePrompt.tsx`
- [ ] `trening` Trening-fanen, `app/(tabs)/workout.tsx`, `modules/routines/RoutineList.tsx`
- [ ] `trening-aktiv` Trening med pågående økt og uten rutiner, `app/(tabs)/workout.tsx`
- [ ] `profil` Profil, `modules/profile/ProfileScreen.tsx`
- [ ] `profil-tom` Profil uten økter, `modules/profile/ProfileScreen.tsx`
- [ ] `profil-varsler` Profil med synk- og Hevy-varsler, `ProfileScreen.tsx`, `WorkoutHistoryCard.tsx`
- [ ] `fanelinje` Fanelinjen, `app/(tabs)/_layout.tsx`
- [ ] `profilbilde` Valg for profilbilde, `modules/social/OwnAvatar.tsx`

## Rutiner (routines.js)
- [ ] `rutine-vis` Se en rutine, `modules/routines/RoutinePreviewScreen.tsx`
- [ ] `rutine-rediger` Lag / rediger rutine, `modules/routines/RoutineEditorScreen.tsx`
- [ ] `rutine-meny` Meny for en rutine, `modules/routines/RoutineMenu.tsx`
- [ ] `ferdiglagde` Ferdiglagde programmer, `modules/routines/RoutineList.tsx`
- [ ] `slett-rutine` Dialog: slette rutinen?, `RoutineEditorScreen.tsx`
- [ ] `forkast-rutine` Dialog: forkaste endringene?, `RoutineEditorScreen.tsx`

## Øvelser (exercises.js)
- [ ] `velg-ovelser` Velg øvelser, `modules/exercises/ExercisePickerScreen.tsx`
- [ ] `erstatt-ovelse` Erstatt øvelse, `ExercisePickerScreen.tsx`
- [ ] `velger-tom` Ingen treff i søket, `ExercisePickerScreen.tsx`
- [ ] `filter-ark` Filter: muskel / utstyr, `modules/exercises/OptionSheet.tsx`
- [ ] `ny-ovelse` Ny øvelse, `modules/exercises/CreateExerciseForm.tsx`
- [ ] `muskelvalg` Velg muskler, `modules/exercises/MusclePickerPage.tsx`
- [ ] `ovelse-side` Øvelsesside, Oversikt, `modules/exercises/ExerciseDetailScreen.tsx`
- [ ] `ovelse-historikk` Øvelsesside, Historikk, `modules/stats/ExerciseHistoryList.tsx`
- [ ] `ovelse-howto` Øvelsesside, Slik gjør du, `ExerciseDetailScreen.tsx`
- [ ] `forkast-ovelse` Dialog: forkaste øvelsen?, `CreateExerciseForm.tsx`

## Fullføre og historikk (history.js)
- [ ] `uferdige-sett` Ark: uferdige sett, `modules/workout/IncompleteSetsSheet.tsx`
- [ ] `ingen-sett` Dialog: ingen fullførte sett, `modules/workout/confirmFinish.ts`
- [ ] `oppsummering` Ark: oppsummering og lagre, `modules/workout/FinishSummarySheet.tsx`, `VisibilityPicker.tsx`
- [ ] `okt-detalj` Se en lagret økt, `modules/workout/WorkoutDetailScreen.tsx`
- [ ] `rediger-okt` Rediger økt, `modules/workout/WorkoutEditScreen.tsx`
- [ ] `slett-okt` Dialog: slette økten?, `WorkoutDetailScreen.tsx`, `WorkoutHistoryCard.tsx`
- [ ] `forkast-endringer` Dialog: forkaste endringene i økten?, `WorkoutEditScreen.tsx`
- [ ] `rett-verdier` Dialog: rett opp verdiene, `WorkoutEditScreen.tsx`

## Statistikk, kalender, kroppsvekt (stats.js)
- [ ] `statistikk` Statistikk, `modules/stats/StatsScreen.tsx`
- [ ] `statistikk-tom` Statistikk uten øvelser, `StatsScreen.tsx`
- [ ] `ovelse-statistikk` Statistikk for en øvelse, `modules/stats/ExerciseStatsScreen.tsx`
- [ ] `periodevelger` Velg periode, `modules/stats/PeriodPicker.tsx`
- [ ] `dagkalender` Velg dato, `modules/stats/DayCalendar.tsx`
- [ ] `kalender-maned` Kalender, måned, `modules/profile/CalendarScreen.tsx`
- [ ] `kalender-ar` Kalender, år, `CalendarYearView.tsx`
- [ ] `kalender-flere` Kalender, flere år, `CalendarMultiYearView.tsx`
- [ ] `kroppsvekt` Kroppsvekt, `modules/profile/BodyWeightScreen.tsx`
- [ ] `slett-maling` Dialog: slette måling?, `BodyWeightScreen.tsx`
- [ ] `slett-kroppsmal` Dialog: slette fettprosent og kroppsmål?, `BodyWeightScreen.tsx`

## Innstillinger og import (settings.js)
- [ ] `innstillinger` Innstillinger, `modules/profile/SettingsScreen.tsx`, `LanguagePicker.tsx`, `UsernameSetting.tsx`
- [ ] `eksport-valg` Valg: lagre eller del filen (Android), `SettingsScreen.tsx`
- [ ] `slett-konto` Dialog: slette kontoen?, `SettingsScreen.tsx`
- [ ] `slett-konto-feil` Dialog: kunne ikke slette (uten nett), `SettingsScreen.tsx`
- [ ] `personvern` Personvern, `modules/profile/PrivacyScreen.tsx`
- [ ] `hevy-nokkel` Hevy-nøkkel, `modules/hevySync/HevyKeyScreen.tsx`
- [ ] `fjern-nokkel` Dialog: fjerne nøkkelen?, `HevyKeyScreen.tsx`
- [ ] `import-start` Importer fra Hevy, velg fil, `modules/hevyImport/HevyImportScreen.tsx`
- [ ] `import-sjekk` Import: forhåndsvisning og kobling, `ExerciseLinkList.tsx`, `MeasurementsPreview.tsx`
- [ ] `import-ferdig` Import: ferdig med høydepunkter, `ImportHighlightsView.tsx`
- [ ] `avbryt-import` Dialog: avbryte importen?, `HevyImportScreen.tsx`

## Venner (social.js)
- [ ] `finn-folk` Finn folk, `modules/social/UserSearchScreen.tsx`
- [ ] `foresporsler` Følgeforespørsler, `modules/social/FollowRequestsScreen.tsx`
- [ ] `bruker-okter` Profilen til en annen, økter, `modules/social/UserProfileScreen.tsx`
- [ ] `bruker-statistikk` Profilen til en annen, statistikk, `modules/social/ProfileStats.tsx`
- [ ] `bruker-privat` Privat profil, `UserProfileScreen.tsx`, `FollowButton.tsx`
- [ ] `feed-okt` Økt åpnet fra feeden, `modules/social/FeedWorkoutScreen.tsx`
- [ ] `sosial-feil` Får ikke kontakt / økten finnes ikke, `modules/social/LoadFailed.tsx`

## Innlogging (auth.js)
- [ ] `logg-inn` Logg inn, `modules/auth/SignInScreen.tsx`
- [ ] `opprett-konto` Opprett konto, `SignInScreen.tsx`
- [ ] `bekreft-epost` Bekreft e-post med kode, `SignInScreen.tsx`
- [ ] `glemt-passord` Glemt passord, `SignInScreen.tsx`
- [ ] `nytt-passord` Nytt passord, `SignInScreen.tsx`

## Felles deler (shared.js)
- [ ] `bunnark` Felles bunnark, `lib/ui/Sheet.tsx`, `DragSheet.tsx`
- [ ] `dialog` Felles dialog, `lib/ui/ConfirmDialog.tsx`
- [ ] `melding` Kort melding (toast), `lib/ui/Toast.tsx`
- [ ] `tom-tilstand` Tom tilstand, `lib/ui/EmptyState.tsx`
- [ ] `feilside` Noe gikk galt, `lib/ErrorView.tsx`, `app/_layout.tsx`
- [ ] `ukjent-lenke` Fant ikke siden, `app/+not-found.tsx`
- [ ] `lasting` Lasting ved oppstart, `app/_layout.tsx`
