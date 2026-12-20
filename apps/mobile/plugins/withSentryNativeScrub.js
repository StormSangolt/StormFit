// Native Sentry events (crashes, hangs) never pass through JS `beforeSend`.
// This plugin initializes the native SDK from `sentry.options.json` and installs
// a native allowlist scrubber that mirrors lib/crashReporting.ts, so native
// crash reports carry SP-APP-003 + version without user/context/breadcrumb data.
// Stack traces, frame symbols and debugMeta stay for symbolication (no user data).
const fs = require('fs');
const path = require('path');
const { withAppDelegate, withDangerousMod, withMainApplication } = require('expo/config-plugins');

const NATIVE_CRASH_CODE = 'SP-APP-003';
const OFFLINE_FLAG = '1';

function readEnv(env = process.env) {
  return {
    dsn: (env.EXPO_PUBLIC_SENTRY_DSN ?? '').trim(),
    offline: env.EXPO_PUBLIC_OFFLINE_MODE === OFFLINE_FLAG,
    appEnv: (env.EXPO_PUBLIC_APP_ENV ?? '').trim(),
  };
}

function nativeEnabledFor(env = process.env) {
  const { dsn, offline } = readEnv(env);
  return Boolean(dsn) && !offline;
}

function sentryOptionsFor(env = process.env) {
  const { dsn, offline, appEnv } = readEnv(env);
  if (!dsn || offline) return {};
  return {
    dsn,
    ...(appEnv ? { environment: appEnv } : {}),
    sendDefaultPii: false,
    enableLogs: false,
    tracesSampleRate: 0,
    enableNativeCrashHandling: true,
    enableAutoSessionTracking: false,
    enableWatchdogTerminationTracking: false,
    enableAppHangTracking: false,
    enableMetricKit: false,
    enableMetricKitRawPayload: false,
    enableNdk: true,
    enableTombstone: false,
    enableAutoPerformanceTracing: false,
    enableNetworkBreadcrumbs: false,
    enableNetworkEventBreadcrumbs: false,
    enableAutoBreadcrumbTracking: false,
    enableActivityLifecycleBreadcrumbs: false,
    enableAppLifecycleBreadcrumbs: false,
    enableSystemEventBreadcrumbs: false,
    enableAppComponentBreadcrumbs: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
  };
}

function writeSentryOptions(projectRoot, env = process.env) {
  const optionsPath = path.join(projectRoot, 'sentry.options.json');
  fs.writeFileSync(optionsPath, `${JSON.stringify(sentryOptionsFor(env), null, 2)}\n`);
}

const IOS_START_CALL = String.raw`RNSentrySDK.start(configureOptions: { options in
    let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0"
    options.releaseName = "stormfit@\(version)"
    options.environment = nativeSentryEnvironment()
    if let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String {
      options.dist = build
    }
    options.sendDefaultPii = false
    options.enableLogs = false
    options.enableAutoSessionTracking = false
    options.enableWatchdogTerminationTracking = false
    options.enableAppHangTracking = false
    options.enableMetricKit = false
    options.enableMetricKitRawPayload = false
    options.enableAutoBreadcrumbTracking = false
    options.enableNetworkBreadcrumbs = false
    options.enableAutoPerformanceTracing = false
    options.enableCaptureFailedRequests = false
    options.attachScreenshot = false
    options.attachViewHierarchy = false
    options.enableCrashHandler = true
    options.beforeBreadcrumb = { _ in nil }
    options.beforeSend = { event in NativeSentryScrub.scrub(event, appVersion: version) }
  })`;

function swiftStringLiteral(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
}

function iosHelper(appEnv = '') {
  const configuredEnvironment = swiftStringLiteral(appEnv);
  return String.raw`

// BEGIN SentryNativeScrub
private func nativeSentryEnvironment() -> String {
  let configured = ${configuredEnvironment}
  if !configured.isEmpty { return configured }
#if DEBUG
  return "development"
#else
  return "production"
#endif
}

private enum NativeSentryScrub {
  static let code = "${NATIVE_CRASH_CODE}"

  static func scrub(_ event: Event, appVersion: String) -> Event {
    let safeType = sanitizeToken(event.exceptions?.first?.type)
    event.message = nil
    event.error = nil
    event.user = nil
    event.extra = nil
    event.serverName = nil
    event.modules = nil
    event.request = nil
    event.context = nil
    event.fingerprint = nil
    event.breadcrumbs = nil
    event.transaction = nil
    event.logger = nil
    event.tags = [
      "code": code,
      "app_version": appVersion,
      "platform": "ios",
      "error_type": safeType,
    ]

    event.exceptions?.forEach { exception in
      exception.type = safeType
      exception.value = "Error \(code)"
      exception.module = nil
      exception.mechanism?.desc = nil
      exception.mechanism?.data = nil
      exception.mechanism?.meta = nil
      if let stacktrace = exception.stacktrace {
        stacktrace.registers = [:]
        stacktrace.frames.forEach { frame in scrub(frame) }
      }
    }
    event.threads?.forEach { thread in
      thread.name = nil
      if let stacktrace = thread.stacktrace {
        stacktrace.registers = [:]
        stacktrace.frames.forEach { frame in scrub(frame) }
      }
    }
    if let stacktrace = event.stacktrace {
      stacktrace.registers = [:]
      stacktrace.frames.forEach { frame in scrub(frame) }
    }
    return event
  }

  private static func scrub(_ frame: Frame) {
    frame.vars = nil
    frame.contextLine = nil
    frame.preContext = nil
    frame.postContext = nil
  }

  private static func sanitizeToken(_ raw: String?) -> String {
    guard let raw = raw,
          raw.range(of: "\\A[A-Za-z_][A-Za-z0-9_]{0,39}\\z", options: .regularExpression) != nil
    else { return "Error" }
    return raw
  }
}
// END SentryNativeScrub
`;
}

const IOS_BARE_START = /RNSentrySDK\.start\(\)/g;
const IOS_BARE_START_LINE = /^[ \t]*RNSentrySDK\.start\(\)[ \t]*\r?\n/gm;
const IOS_CONFIGURED_START = /^[ \t]*RNSentrySDK\.start\(configureOptions: \{[\s\S]*?\n  \}\)[ \t]*\r?\n?/gm;
const IOS_HELPER_BLOCK = /\n\n\/\/ BEGIN SentryNativeScrub[\s\S]*?\/\/ END SentryNativeScrub\n?/g;
const IOS_LEGACY_HELPER = /\n\nprivate func nativeSentryEnvironment\(\) -> String \{[\s\S]*$/;

function stripIosHelper(contents) {
  return contents.replace(IOS_HELPER_BLOCK, '').replace(IOS_LEGACY_HELPER, '');
}

function ensureIosImport(contents) {
  if (contents.includes('import Sentry\n')) return contents;
  if (!contents.includes('import RNSentry\n')) {
    throw new Error(
      'withSentryNativeScrub: could not find import RNSentry in AppDelegate; refusing to build without the native Sentry allowlist scrubber.',
    );
  }
  return contents.replace(/(import RNSentry\n)/, '$1import Sentry\n');
}

function patchAppDelegate(contents, nativeEnabled, appEnv = readEnv().appEnv) {
  if (!nativeEnabled) {
    return stripIosHelper(contents.replace(IOS_BARE_START_LINE, '').replace(IOS_CONFIGURED_START, ''));
  }

  if (contents.includes('RNSentrySDK.start(configureOptions:')) {
    // Non-clean prebuild: Sentry re-inserts a bare start because the configured call does not match its check.
    let patched = stripIosHelper(contents.replace(IOS_BARE_START_LINE, ''));
    patched = ensureIosImport(patched);
    return `${patched}${iosHelper(appEnv)}`;
  }

  let inserted = false;
  let patched = contents.replace(IOS_BARE_START, () => {
    if (inserted) return '';
    inserted = true;
    return IOS_START_CALL;
  });
  if (!inserted) {
    throw new Error(
      'withSentryNativeScrub: could not find RNSentrySDK.start() in AppDelegate; refusing to build without the native Sentry allowlist scrubber.',
    );
  }
  patched = stripIosHelper(patched);
  patched = ensureIosImport(patched);
  return `${patched}${iosHelper(appEnv)}`;
}

const KOTLIN_IMPORTS = [
  'import io.sentry.SentryEvent',
  'import io.sentry.android.core.SentryAndroidOptions',
  'import io.sentry.protocol.SentryStackTrace',
].join('\n');

const KOTLIN_START_CALL = `RNSentrySDK.init(this) { options ->
      configureNativeSentry(options, BuildConfig.VERSION_NAME)
    }`;

function kotlinStringLiteral(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
}

function kotlinHelper(appEnv = '') {
  const configuredEnvironment = kotlinStringLiteral(appEnv);
  return String.raw`

// BEGIN SentryNativeScrub
private const val NATIVE_SENTRY_CODE = "${NATIVE_CRASH_CODE}"
private const val NATIVE_SENTRY_ENV = ${configuredEnvironment}

private fun nativeSentryEnvironment(): String {
  if (NATIVE_SENTRY_ENV.isNotEmpty()) return NATIVE_SENTRY_ENV
  return if (BuildConfig.DEBUG) "development" else "production"
}

private fun configureNativeSentry(options: SentryAndroidOptions, appVersion: String) {
  options.setRelease("stormfit@" + appVersion)
  options.setEnvironment(nativeSentryEnvironment())
  options.setDist(BuildConfig.VERSION_CODE.toString())
  options.setSendDefaultPii(false)
  options.getLogs().setEnabled(false)
  options.setEnableAutoSessionTracking(false)
  options.setAnrEnabled(false)
  options.setEnableNdk(true)
  options.setTombstoneEnabled(false)
  options.setEnableNdkAppHangTracking(false)
  options.setEnableNetworkEventBreadcrumbs(false)
  options.setEnableActivityLifecycleBreadcrumbs(false)
  options.setEnableAppLifecycleBreadcrumbs(false)
  options.setEnableSystemEventBreadcrumbs(false)
  options.setEnableAppComponentBreadcrumbs(false)
  options.setAttachScreenshot(false)
  options.setAttachViewHierarchy(false)
  options.setBeforeBreadcrumb { _, _ -> null }
  options.setBeforeSend { event, _ -> scrubNativeSentryEvent(event, appVersion) }
}

private fun scrubNativeSentryEvent(event: SentryEvent, appVersion: String): SentryEvent {
  event.setUser(null)
  event.setRequest(null)
  event.setServerName(null)
  event.setExtras(null)
  event.setBreadcrumbs(null)
  event.setFingerprints(null)
  event.setTransaction(null)
  event.setLogger(null)
  event.setMessage(null)
  event.setModules(null)
  event.setUnknown(null)
  event.getContexts().clear()

  val exceptions = event.getExceptions()
  val safeType = sanitizeNativeToken(exceptions?.firstOrNull()?.getType())
  val tags = HashMap<String, String>()
  tags["code"] = NATIVE_SENTRY_CODE
  tags["app_version"] = appVersion
  tags["platform"] = "android"
  tags["error_type"] = safeType
  event.setTags(tags)

  exceptions?.forEach { exception ->
    exception.setType(safeType)
    exception.setValue("Error " + NATIVE_SENTRY_CODE)
    exception.setModule(null)
    exception.setUnknown(null)
    exception.getMechanism()?.let { mechanism ->
      mechanism.setDescription(null)
      mechanism.setData(null)
      mechanism.setMeta(null)
      mechanism.setUnknown(null)
    }
    scrubNativeStacktrace(exception.getStacktrace())
  }
  event.getThreads()?.forEach { thread ->
    thread.setName(null)
    thread.setState(null)
    thread.setHeldLocks(null)
    thread.setUnknown(null)
    scrubNativeStacktrace(thread.getStacktrace())
  }
  return event
}

private fun scrubNativeStacktrace(stacktrace: SentryStackTrace?) {
  if (stacktrace == null) return
  stacktrace.setRegisters(null)
  stacktrace.setUnknown(null)
  stacktrace.getFrames()?.forEach { frame ->
    frame.setVars(null)
    frame.setContextLine(null)
    frame.setPreContext(null)
    frame.setPostContext(null)
    frame.setUnknown(null)
  }
}

private fun sanitizeNativeToken(raw: String?): String {
  return if (raw != null && Regex("[A-Za-z_][A-Za-z0-9_]{0,39}").matches(raw)) raw else "Error"
}
// END SentryNativeScrub
`;
}

const ANDROID_BARE_INIT = /RNSentrySDK\.init\(this\)(?!\s*\{)/g;
const ANDROID_BARE_INIT_LINE = /^[ \t]*RNSentrySDK\.init\(this\)[ \t]*\r?\n/gm;
const ANDROID_CONFIGURED_INIT = /^[ \t]*RNSentrySDK\.init\(this\)\s*\{\s*options\s*->\s*configureNativeSentry\(options, BuildConfig\.VERSION_NAME\)\s*\}[ \t]*\r?\n?/gm;
const KOTLIN_HELPER_BLOCK = /\n\n\/\/ BEGIN SentryNativeScrub[\s\S]*?\/\/ END SentryNativeScrub\n?/g;
const KOTLIN_LEGACY_HELPER = /\n\nprivate const val NATIVE_SENTRY_CODE = "SP-APP-003"[\s\S]*$/;

function stripKotlinHelper(contents) {
  return contents.replace(KOTLIN_HELPER_BLOCK, '').replace(KOTLIN_LEGACY_HELPER, '');
}

function ensureKotlinImports(contents) {
  if (contents.includes('import io.sentry.SentryEvent')) return contents;
  if (!contents.includes('import io.sentry.react.RNSentrySDK\n')) {
    throw new Error(
      'withSentryNativeScrub: could not find RNSentrySDK import in MainApplication; refusing to build without the Android native Sentry allowlist scrubber.',
    );
  }
  return contents.replace(
    'import io.sentry.react.RNSentrySDK\n',
    `import io.sentry.react.RNSentrySDK\n${KOTLIN_IMPORTS}\n`,
  );
}

function patchMainApplication(contents, nativeEnabled, appEnv = readEnv().appEnv) {
  if (!nativeEnabled) {
    let patched = stripKotlinHelper(
      contents.replace(ANDROID_BARE_INIT_LINE, '').replace(ANDROID_CONFIGURED_INIT, ''),
    );
    if (patched.includes(KOTLIN_IMPORTS)) patched = patched.replace(`${KOTLIN_IMPORTS}\n`, '');
    return patched;
  }

  if (contents.includes('configureNativeSentry(options, BuildConfig.VERSION_NAME)')) {
    // Non-clean prebuild must not leave a second bare init next to the configured one.
    let patched = stripKotlinHelper(contents.replace(ANDROID_BARE_INIT_LINE, ''));
    patched = ensureKotlinImports(patched);
    return `${patched}${kotlinHelper(appEnv)}`;
  }

  let inserted = false;
  let patched = contents.replace(ANDROID_BARE_INIT, () => {
    if (inserted) return '';
    inserted = true;
    return KOTLIN_START_CALL;
  });
  if (!inserted) {
    throw new Error(
      'withSentryNativeScrub: could not find RNSentrySDK.init(this) in MainApplication; refusing to build without the Android native Sentry allowlist scrubber.',
    );
  }
  patched = stripKotlinHelper(patched);
  patched = ensureKotlinImports(patched);
  return `${patched}${kotlinHelper(appEnv)}`;
}

function withSentryNativeScrub(config) {
  const nativeEnabled = nativeEnabledFor(process.env);
  config = withDangerousMod(config, [
    'ios',
    async (cfg) => {
      writeSentryOptions(cfg.modRequest.projectRoot, process.env);
      return cfg;
    },
  ]);
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      writeSentryOptions(cfg.modRequest.projectRoot, process.env);
      return cfg;
    },
  ]);
  config = withAppDelegate(config, (cfg) => {
    if (cfg.modResults?.contents) {
      cfg.modResults.contents = patchAppDelegate(cfg.modResults.contents, nativeEnabled);
    }
    return cfg;
  });
  config = withMainApplication(config, (cfg) => {
    if (cfg.modResults?.contents) {
      cfg.modResults.contents = patchMainApplication(cfg.modResults.contents, nativeEnabled);
    }
    return cfg;
  });
  return config;
}

module.exports = withSentryNativeScrub;
module.exports.nativeEnabledFor = nativeEnabledFor;
module.exports.sentryOptionsFor = sentryOptionsFor;
module.exports.patchAppDelegate = patchAppDelegate;
module.exports.patchMainApplication = patchMainApplication;
