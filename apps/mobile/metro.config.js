const fs = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const { getSentryExpoConfig } = require('@sentry/react-native/metro');
const { nativeEnabledFor } = require('./plugins/withSentryNativeScrub');

const config = nativeEnabledFor(process.env)
  ? getSentryExpoConfig(__dirname)
  : getDefaultConfig(__dirname);
config.resolver.sourceExts.push('sql');

const starterExercisesPath = path.resolve(__dirname, 'assets/data/starter-exercises.json');
const localHevyExercisesPath = path.resolve(__dirname, 'assets/data/hevy-exercises.json');
const bundledExercisesOriginSuffix = path.join('modules', 'exercises', 'bundledExercises.ts');
const defaultResolveRequest = config.resolver.resolveRequest;

// Use the locally fetched Hevy catalog when present; otherwise keep starter-exercises.json.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolved = defaultResolveRequest
    ? defaultResolveRequest(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
  if (
    resolved &&
    resolved.type === 'sourceFile' &&
    resolved.filePath === starterExercisesPath &&
    typeof context.originModulePath === 'string' &&
    context.originModulePath.endsWith(bundledExercisesOriginSuffix) &&
    fs.existsSync(localHevyExercisesPath)
  ) {
    return { type: 'sourceFile', filePath: localHevyExercisesPath };
  }
  return resolved;
};

module.exports = config;
