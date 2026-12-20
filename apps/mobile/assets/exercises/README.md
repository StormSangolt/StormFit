# Exercise illustrations

- 161 WebP images (384×384 with alpha), named after the Hevy template id (`hevy_template_id`). `src/modules/exercises/exerciseImages.ts` maps ids (and near-identical variants, via aliases) to the files.
- Source and license: AI-generated for StormFit with the Gemini Image API, from a single style reference. No third-party images; the project owns the outputs and nothing needs attribution.
- Exercises without an image (including custom ones) fall back to `MuscleMap` plus `EquipmentIcon`. Everything is bundled, so it works offline.
- After adding or removing images or aliases (`scripts/exercise-image-aliases.json`), run `npm run exercises:images:sync`.
- The image generator (`scripts/generate-exercise-images.mjs`) lives on the branch `feat/exercise-webp-images-167`.
- Muscle paths in `muscleAnatomy.ts` come from react-native-body-highlighter (MIT); the license text is kept in that file.
