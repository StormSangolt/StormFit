const { nativeEnabledFor } = require('./plugins/withSentryNativeScrub');

/**
 * Adds `@sentry/react-native/expo` only when a DSN is explicitly configured
 * (and offline mode is off), so self-hosted builds stay Sentry-free by default.
 */
function sentryPluginEntry(env = process.env) {
  if (!nativeEnabledFor(env)) return null;
  const url = (env.SENTRY_URL ?? '').trim() || 'https://sentry.io/';
  const organization = (env.SENTRY_ORG ?? '').trim();
  const project = (env.SENTRY_PROJECT ?? '').trim();
  const authToken = (env.SENTRY_AUTH_TOKEN ?? '').trim();
  const disableAutoUpload = !(authToken && organization && project);
  return [
    '@sentry/react-native/expo',
    {
      url,
      ...(project ? { project } : {}),
      ...(organization ? { organization } : {}),
      useNativeInit: true,
      disableAutoUpload,
    },
  ];
}

function resolveConfig({ config }, env = process.env) {
  const sentryPlugin = sentryPluginEntry(env);
  const basePlugins = Array.isArray(config.plugins) ? config.plugins : [];
  const plugins = sentryPlugin ? [...basePlugins, sentryPlugin] : basePlugins;
  return {
    ...config,
    plugins,
  };
}

function appConfig({ config }) {
  return resolveConfig({ config }, process.env);
}

appConfig.sentryPluginEntry = sentryPluginEntry;
appConfig.resolveConfig = resolveConfig;

module.exports = appConfig;
