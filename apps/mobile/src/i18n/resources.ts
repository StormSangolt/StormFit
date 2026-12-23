import enAuth from './locales/en/auth.json';
import enCommon from './locales/en/common.json';
import enExercises from './locales/en/exercises.json';
import enHevyImport from './locales/en/hevyImport.json';
import enPrivacy from './locales/en/privacy.json';
import enHevySync from './locales/en/hevySync.json';
import enProfile from './locales/en/profile.json';
import enRoutines from './locales/en/routines.json';
import enSocial from './locales/en/social.json';
import enStats from './locales/en/stats.json';
import enWorkout from './locales/en/workout.json';
import nbAuth from './locales/nb/auth.json';
import nbCommon from './locales/nb/common.json';
import nbExercises from './locales/nb/exercises.json';
import nbHevyImport from './locales/nb/hevyImport.json';
import nbPrivacy from './locales/nb/privacy.json';
import nbHevySync from './locales/nb/hevySync.json';
import nbProfile from './locales/nb/profile.json';
import nbRoutines from './locales/nb/routines.json';
import nbSocial from './locales/nb/social.json';
import nbStats from './locales/nb/stats.json';
import nbWorkout from './locales/nb/workout.json';

export const defaultNS = 'common';

export const resources = {
  en: {
    common: enCommon,
    auth: enAuth,
    privacy: enPrivacy,
    profile: enProfile,
    exercises: enExercises,
    workout: enWorkout,
    routines: enRoutines,
    hevyImport: enHevyImport,
    hevySync: enHevySync,
    social: enSocial,
    stats: enStats,
  },
  nb: {
    common: nbCommon,
    auth: nbAuth,
    privacy: nbPrivacy,
    profile: nbProfile,
    exercises: nbExercises,
    workout: nbWorkout,
    routines: nbRoutines,
    hevyImport: nbHevyImport,
    hevySync: nbHevySync,
    social: nbSocial,
    stats: nbStats,
  },
} as const;
