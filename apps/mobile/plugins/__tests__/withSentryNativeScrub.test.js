const fs = require('fs');
const path = require('path');

const appConfig = require('../../app.config');
const plugin = require('../withSentryNativeScrub');

const MOBILE_ROOT = path.resolve(__dirname, '../..');
const DSN = 'https://key@o1.ingest.de.sentry.io/1';

describe('native Sentry scrub plugin', () => {
  test('Given an online build with a DSN, when options are built, then native crash capture stays on and raw native sources are off', () => {
    const options = plugin.sentryOptionsFor({ EXPO_PUBLIC_SENTRY_DSN: DSN, EXPO_PUBLIC_OFFLINE_MODE: '' });
    expect(options).toMatchObject({
      dsn: DSN,
      sendDefaultPii: false,
      enableLogs: false,
      tracesSampleRate: 0,
      enableNativeCrashHandling: true,
      enableNdk: true,
      enableAutoSessionTracking: false,
      enableWatchdogTerminationTracking: false,
      enableAppHangTracking: false,
      enableMetricKit: false,
      enableTombstone: false,
      enableAutoBreadcrumbTracking: false,
      enableNetworkBreadcrumbs: false,
      enableNetworkEventBreadcrumbs: false,
      enableActivityLifecycleBreadcrumbs: false,
      enableAppLifecycleBreadcrumbs: false,
      enableSystemEventBreadcrumbs: false,
      enableAppComponentBreadcrumbs: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
    });
  });

  test('Given offline mode or no DSN, when options are built, then the options file has no DSN', () => {
    expect(plugin.sentryOptionsFor({ EXPO_PUBLIC_SENTRY_DSN: DSN, EXPO_PUBLIC_OFFLINE_MODE: '1' })).toEqual({});
    expect(plugin.sentryOptionsFor({ EXPO_PUBLIC_SENTRY_DSN: '', EXPO_PUBLIC_OFFLINE_MODE: '' })).toEqual({});
  });

  test('Given the iOS AppDelegate, when patched online, then it starts native Sentry with the allowlist scrub and stays idempotent', () => {
    const source = 'import Expo\nimport RNSentry\n\nclass AppDelegate {\n  func application() {\n    RNSentrySDK.start()\n  }\n}\n';
    const patched = plugin.patchAppDelegate(source, true);
    expect(patched).toContain('import Sentry');
    expect(patched).toContain('RNSentrySDK.start(configureOptions:');
    expect(patched).toContain('options.enableCrashHandler = true');
    expect(patched).toContain('options.beforeBreadcrumb = { _ in nil }');
    expect(patched).toContain('static let code = "SP-APP-003"');
    expect(patched).toContain('event.user = nil');
    expect(patched).toContain('event.context = nil');
    expect(patched).toContain('event.breadcrumbs = nil');
    expect(patched).toContain('frame.vars = nil');
    expect(patched).toContain('stacktrace.registers = [:]');
    expect(patched).toContain('exception.value = "Error \\(code)"');
    expect(plugin.patchAppDelegate(patched, true)).toBe(patched);
  });

  test('Given the iOS AppDelegate, when patched offline, then native Sentry is not started', () => {
    const source = 'import RNSentry\n    RNSentrySDK.start()\n';
    const patched = plugin.patchAppDelegate(source, false);
    expect(patched).not.toContain('RNSentrySDK.start');
    expect(patched).not.toContain('NativeSentryScrub');
  });

  test('Given an already patched iOS AppDelegate, when a non-clean prebuild adds a bare start, then only the scrubbed start remains', () => {
    const source = 'import RNSentry\n\nfunc application() {\n  RNSentrySDK.start()\n}\n';
    const online = plugin.patchAppDelegate(source, true);
    const withExtraBare = online.replace(
      '  RNSentrySDK.start(configureOptions:',
      '  RNSentrySDK.start()\n  RNSentrySDK.start(configureOptions:',
    );
    const cleaned = plugin.patchAppDelegate(withExtraBare, true);
    expect(cleaned.match(/RNSentrySDK\.start\(configureOptions:/g)).toHaveLength(1);
    expect(cleaned).not.toMatch(/RNSentrySDK\.start\(\)/);
    expect(cleaned).not.toContain('// Duplicate');
    expect(cleaned).not.toContain('// Native Sentry init disabled');
    expect(cleaned).toBe(plugin.patchAppDelegate(cleaned, true));
    expect(cleaned.match(/NativeSentryScrub/g)).toHaveLength(online.match(/NativeSentryScrub/g).length);
  });

  test('Given an iOS AppDelegate with a configured start but missing helper, when patched again, then the helper and import are restored', () => {
    const source = 'import RNSentry\n\nfunc application() {\n  RNSentrySDK.start()\n}\n';
    const online = plugin.patchAppDelegate(source, true);
    const withoutHelper = online.replace(/\n\n\/\/ BEGIN SentryNativeScrub[\s\S]*$/, '\n');
    expect(withoutHelper).not.toContain('private enum NativeSentryScrub');
    const repaired = plugin.patchAppDelegate(withoutHelper, true);
    expect(repaired).toContain('private enum NativeSentryScrub');
    expect(repaired).toContain('import Sentry');
    expect(repaired).toContain('RNSentrySDK.start(configureOptions:');
  });

  test('Given EXPO_PUBLIC_APP_ENV=preview, when native helpers are generated, then iOS and Android use preview and options include it', () => {
    const options = plugin.sentryOptionsFor({
      EXPO_PUBLIC_SENTRY_DSN: DSN,
      EXPO_PUBLIC_OFFLINE_MODE: '',
      EXPO_PUBLIC_APP_ENV: 'preview',
    });
    expect(options.environment).toBe('preview');
    const iosSource = 'import RNSentry\n\nfunc application() {\n  RNSentrySDK.start()\n}\n';
    const ios = plugin.patchAppDelegate(iosSource, true, 'preview');
    expect(ios).toContain('let configured = "preview"');
    const androidSource = 'import io.sentry.react.RNSentrySDK\n\nfun onCreate() {\n  RNSentrySDK.init(this)\n}\n';
    const android = plugin.patchMainApplication(androidSource, true, 'preview');
    expect(android).toContain('private const val NATIVE_SENTRY_ENV = "preview"');
    expect(android).toContain('options.setEnvironment(nativeSentryEnvironment())');
  });

  test('Given an online iOS AppDelegate, when patched offline without cleaning, then the scrubbed start and helper are removed', () => {
    const source = 'import RNSentry\n\nfunc application() {\n  RNSentrySDK.start()\n}\n';
    const online = plugin.patchAppDelegate(source, true);
    const withExtraBare = online.replace(
      '  RNSentrySDK.start(configureOptions:',
      '  RNSentrySDK.start()\n  RNSentrySDK.start(configureOptions:',
    );
    const offline = plugin.patchAppDelegate(withExtraBare, false);
    expect(offline).not.toContain('RNSentrySDK.start');
    expect(offline).not.toContain('NativeSentryScrub');
    expect(plugin.patchAppDelegate(offline, false)).toBe(offline);
  });

  test('Given an offline iOS AppDelegate, when a non-clean prebuild adds a bare start and the build is online again, then the scrubbed start is restored', () => {
    const source = 'import RNSentry\n\nfunc application() {\n  RNSentrySDK.start()\n}\n';
    const offline = plugin.patchAppDelegate(source, false);
    const withBare = offline.replace('func application() {\n', 'func application() {\n  RNSentrySDK.start()\n');
    const online = plugin.patchAppDelegate(withBare, true);
    expect(online.match(/RNSentrySDK\.start\(configureOptions:/g)).toHaveLength(1);
    expect(online).not.toMatch(/RNSentrySDK\.start\(\)/);
    expect(online).toContain('NativeSentryScrub');
  });

  test('Given the Android MainApplication, when patched online, then it initializes native Sentry with the allowlist scrub and keeps raw native sources off', () => {
    const source = 'package no.stormfit.app\n\nimport io.sentry.react.RNSentrySDK\n\nclass MainApplication {\n  override fun onCreate() {\n    RNSentrySDK.init(this)\n  }\n}\n';
    const patched = plugin.patchMainApplication(source, true);
    expect(patched).toContain('configureNativeSentry(options, BuildConfig.VERSION_NAME)');
    expect(patched).toContain('options.setEnableNdk(true)');
    expect(patched).toContain('options.setTombstoneEnabled(false)');
    expect(patched).toContain('options.setAnrEnabled(false)');
    expect(patched).toContain('options.setEnableAutoSessionTracking(false)');
    expect(patched).toContain('options.setEnableNetworkEventBreadcrumbs(false)');
    expect(patched).toContain('options.setBeforeBreadcrumb { _, _ -> null }');
    expect(patched).toContain('private const val NATIVE_SENTRY_CODE = "SP-APP-003"');
    expect(patched).toContain('event.setUser(null)');
    expect(patched).toContain('event.getContexts().clear()');
    expect(patched).toContain('event.setBreadcrumbs(null)');
    expect(patched).toContain('frame.setVars(null)');
    expect(patched).toContain('stacktrace.setRegisters(null)');
    expect(plugin.patchMainApplication(patched, true)).toBe(patched);
  });

  test('Given an unknown Android SentryException type, when the scrubber normally runs, then the generated token check falls back to Error', () => {
    const source = 'package no.stormfit.app\n\nimport io.sentry.react.RNSentrySDK\n\nfun onCreate() { RNSentrySDK.init(this) }\n';
    const patched = plugin.patchMainApplication(source, true);
    expect(patched).toContain('Regex("[A-Za-z_][A-Za-z0-9_]{0,39}").matches(raw)');
  });

  test('Given the Android MainApplication, when patched offline, then native Sentry is not initialized', () => {
    const source = 'import io.sentry.react.RNSentrySDK\n    RNSentrySDK.init(this)\n';
    const patched = plugin.patchMainApplication(source, false);
    expect(patched).not.toContain('RNSentrySDK.init');
    expect(patched).not.toContain('scrubNativeSentryEvent');
  });

  test('Given an Android MainApplication without the Sentry init insertion point, when patched online, then the build fails', () => {
    const source = 'package no.stormfit.app\n\nclass MainApplication {\n  override fun onCreate() {}\n}\n';
    expect(() => plugin.patchMainApplication(source, true)).toThrow(/could not find RNSentrySDK\.init\(this\)/);
  });

  test('Given an iOS AppDelegate without the Sentry start insertion point, when patched online, then the build fails', () => {
    const source = 'import RNSentry\n\nfunc application() {\n}\n';
    expect(() => plugin.patchAppDelegate(source, true)).toThrow(/could not find RNSentrySDK\.start/);
  });

  test('Given an already patched Android MainApplication, when a non-clean prebuild adds a bare init, then only the scrubbed init remains', () => {
    const source = 'import io.sentry.react.RNSentrySDK\n\nfun onCreate() {\n  RNSentrySDK.init(this)\n}\n';
    const online = plugin.patchMainApplication(source, true);
    const withExtraBare = online.replace(
      '  RNSentrySDK.init(this) { options ->',
      '  RNSentrySDK.init(this)\n  RNSentrySDK.init(this) { options ->',
    );
    const cleaned = plugin.patchMainApplication(withExtraBare, true);
    expect(cleaned.match(/RNSentrySDK\.init\(this\) \{ options ->/g)).toHaveLength(1);
    expect(cleaned).not.toMatch(/RNSentrySDK\.init\(this\)(?!\s*\{)/);
    expect(cleaned).not.toContain('// Duplicate');
    expect(cleaned).not.toContain('// Native Sentry init disabled');
    expect(cleaned).toBe(plugin.patchMainApplication(cleaned, true));
    expect(cleaned.match(/scrubNativeSentryEvent/g)).toHaveLength(online.match(/scrubNativeSentryEvent/g).length);
  });

  test('Given an Android MainApplication with a configured init but missing helper, when patched again, then the helper and imports are restored', () => {
    const source = 'import io.sentry.react.RNSentrySDK\n\nfun onCreate() {\n  RNSentrySDK.init(this)\n}\n';
    const online = plugin.patchMainApplication(source, true);
    const withoutHelper = online.replace(/\n\n\/\/ BEGIN SentryNativeScrub[\s\S]*$/, '\n');
    expect(withoutHelper).not.toContain('scrubNativeSentryEvent');
    const repaired = plugin.patchMainApplication(withoutHelper, true);
    expect(repaired).toContain('scrubNativeSentryEvent');
    expect(repaired).toContain('import io.sentry.SentryEvent');
    expect(repaired).toContain('configureNativeSentry(options, BuildConfig.VERSION_NAME)');
  });

  test('Given an online Android MainApplication, when patched offline without cleaning, then the scrubbed init, imports and helper are removed', () => {
    const source = 'import io.sentry.react.RNSentrySDK\n\nfun onCreate() {\n  RNSentrySDK.init(this)\n}\n';
    const online = plugin.patchMainApplication(source, true);
    const offline = plugin.patchMainApplication(online, false);
    expect(offline).not.toContain('RNSentrySDK.init');
    expect(offline).not.toContain('scrubNativeSentryEvent');
    expect(offline).not.toContain('import io.sentry.SentryEvent');
    expect(plugin.patchMainApplication(offline, false)).toBe(offline);
  });

  test('Given an offline Android MainApplication, when a non-clean prebuild adds a bare init and the build is online again, then the scrubbed init is restored', () => {
    const source = 'import io.sentry.react.RNSentrySDK\n\nfun onCreate() {\n  RNSentrySDK.init(this)\n}\n';
    const offline = plugin.patchMainApplication(source, false);
    const withBare = offline.replace('fun onCreate() {\n', 'fun onCreate() {\n  RNSentrySDK.init(this)\n');
    const online = plugin.patchMainApplication(withBare, true);
    expect(online.match(/RNSentrySDK\.init\(this\) \{ options ->/g)).toHaveLength(1);
    expect(online).not.toMatch(/RNSentrySDK\.init\(this\)(?!\s*\{)/);
    expect(online).toContain('scrubNativeSentryEvent');
  });
});

describe('Sentry opt-in configuration', () => {
  test('Given committed app and EAS configs, then no maintainer Sentry DSN or Sentry org/project default is shipped', () => {
    const easJson = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, 'eas.json'), 'utf8'));
    const appJson = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, 'app.json'), 'utf8'));

    for (const profile of Object.values(easJson.build ?? {})) {
      expect(profile.env?.EXPO_PUBLIC_SENTRY_DSN).toBeUndefined();
    }
    expect(JSON.stringify(easJson)).not.toContain('sentry.io');

    const plugins = appJson.expo?.plugins ?? [];
    const sentryPlugin = plugins.find((entry) => entry === '@sentry/react-native/expo' || entry?.[0] === '@sentry/react-native/expo');
    expect(sentryPlugin).toBeUndefined();
  });

  test('Given no DSN or offline mode, when app.config.js resolves, then the Sentry Expo plugin is omitted', () => {
    const baseConfig = { name: 'StormFit', plugins: ['expo-router', './plugins/withSentryNativeScrub'] };

    expect(appConfig.resolveConfig({ config: baseConfig }, {}).plugins).toEqual(baseConfig.plugins);
    expect(appConfig.resolveConfig({ config: baseConfig }, { EXPO_PUBLIC_SENTRY_DSN: '   ' }).plugins).toEqual(baseConfig.plugins);
    expect(
      appConfig.resolveConfig({ config: baseConfig }, { EXPO_PUBLIC_SENTRY_DSN: DSN, EXPO_PUBLIC_OFFLINE_MODE: '1' }).plugins,
    ).toEqual(baseConfig.plugins);
  });

  test('Given a user DSN without upload credentials, when app.config.js resolves, then Sentry native init is added with auto-upload disabled', () => {
    const baseConfig = { name: 'StormFit', plugins: ['expo-router', './plugins/withSentryNativeScrub'] };
    const resolved = appConfig.resolveConfig({ config: baseConfig }, { EXPO_PUBLIC_SENTRY_DSN: DSN });

    expect(resolved.plugins).toEqual([
      'expo-router',
      './plugins/withSentryNativeScrub',
      [
        '@sentry/react-native/expo',
        {
          url: 'https://sentry.io/',
          useNativeInit: true,
          disableAutoUpload: true,
        },
      ],
    ]);
  });

  test('Given a user DSN and upload credentials, when app.config.js resolves, then Sentry uses the configured org, project and URL with auto-upload enabled', () => {
    const baseConfig = { name: 'StormFit', plugins: ['./plugins/withSentryNativeScrub'] };
    const resolved = appConfig.resolveConfig(
      { config: baseConfig },
      {
        EXPO_PUBLIC_SENTRY_DSN: DSN,
        SENTRY_URL: 'https://sentry.selfhosted.example/',
        SENTRY_ORG: 'my-org',
        SENTRY_PROJECT: 'my-project',
        SENTRY_AUTH_TOKEN: 'sntrys_token',
      },
    );

    expect(resolved.plugins).toEqual([
      './plugins/withSentryNativeScrub',
      [
        '@sentry/react-native/expo',
        {
          url: 'https://sentry.selfhosted.example/',
          project: 'my-project',
          organization: 'my-org',
          useNativeInit: true,
          disableAutoUpload: false,
        },
      ],
    ]);
  });
});
