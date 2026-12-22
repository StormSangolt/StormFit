import * as Sentry from '@sentry/react-native';
import { randomUUID } from 'expo-crypto';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { consoleLogSink, setLogSink, type LogEntry } from './log';
import { OFFLINE_MODE } from './offlineMode';
import { APP_ERRORS, codeOf } from './result';

export interface CrashReportingOptions {
  /** Defaults to EXPO_PUBLIC_SENTRY_DSN. */
  dsn?: string | null;
  appVersion?: string;
  platform?: string;
  /** Defaults to EXPO_PUBLIC_APP_ENV, else development in dev and production in release builds. */
  appEnv?: string;
  offline?: boolean;
}

const SESSION_ID = randomUUID();
const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';
const RUNTIME_VERSION = typeof Constants.expoConfig?.runtimeVersion === 'string' ? Constants.expoConfig.runtimeVersion : undefined;
const PLATFORM: string = Platform.OS;
const warnedKeys = new Set<string>();
let reportingEnabled = false;

/** The only keys allowed into Sentry tags, log attributes, breadcrumbs and logs. */
export const ALLOWED_FIELD_KEYS = new Set([
  'code',
  'flow',
  'operation',
  'http_status',
  'offline',
  'error_type',
  'app_version',
  'platform',
  'runtime_version',
  'session_id',
]);

const SAFE_TOKEN = /^[A-Za-z_$][\w$]{0,39}$/;
const SAFE_CODE = /^SP-[A-Z]+-\d{3}$/;
const SAFE_VERSION = /^[A-Za-z0-9._+-]{1,40}$/;
const SAFE_RUNTIME_VERSION = /^[A-Za-z0-9._:-]{1,64}$/;
const SAFE_SESSION_ID = /^[0-9a-fA-F-]{36}$/;
const SAFE_MESSAGE = /^(?:Error SP-[A-Z]+-\d{3}|[a-z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]* failed|App error)$/;
const SENTRY_LOG_ATTRIBUTE_KEYS = new Set(['sentry.release', 'sentry.environment', 'sentry.sdk.name', 'sentry.sdk.version']);

type Primitive = string | number | boolean;

/** Validates values too, not only keys, so a caller cannot smuggle raw text through an allowlisted field. */
function safeFieldValue(key: string, value: unknown): Primitive | undefined {
  switch (key) {
    case 'code':
      return typeof value === 'string' && (SAFE_CODE.test(value) || value === 'unknown') ? value : undefined;
    case 'flow':
    case 'operation':
    case 'error_type':
      return typeof value === 'string' && SAFE_TOKEN.test(value) ? value : undefined;
    case 'http_status':
      return typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599 ? value : undefined;
    case 'offline':
      return typeof value === 'boolean' ? value : undefined;
    case 'app_version':
      return typeof value === 'string' && SAFE_VERSION.test(value) ? value : undefined;
    case 'platform':
      return typeof value === 'string' && /^[a-z]{2,12}$/.test(value) ? value : undefined;
    case 'runtime_version':
      return typeof value === 'string' && SAFE_RUNTIME_VERSION.test(value) ? value : undefined;
    case 'session_id':
      return typeof value === 'string' && SAFE_SESSION_ID.test(value) ? value : undefined;
    default:
      return undefined;
  }
}

function allowlisted(source: Record<string, unknown> | undefined): Record<string, Primitive> {
  const out: Record<string, Primitive> = {};
  for (const [key, value] of Object.entries(source ?? {})) {
    if (!ALLOWED_FIELD_KEYS.has(key)) continue;
    const safe = safeFieldValue(key, value);
    if (safe !== undefined) out[key] = safe;
  }
  return out;
}

/** Event tags are stored as strings by Sentry, so validate their string form. */
function allowlistedTags(source: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source ?? {})) {
    if (typeof value !== 'string') continue;
    if (key === 'http_status') {
      if (/^[1-5]\d{2}$/.test(value)) out[key] = value;
      continue;
    }
    if (key === 'offline') {
      if (value === 'true' || value === 'false') out[key] = value;
      continue;
    }
    const safe = safeFieldValue(key, value);
    if (typeof safe === 'string') out[key] = safe;
  }
  return out;
}

interface ScrubHint {
  originalException?: unknown;
}

function codeFromHint(hint: ScrubHint | undefined): string {
  const candidate = codeOf(hint?.originalException, APP_ERRORS.runtime);
  return SAFE_CODE.test(candidate) ? candidate : APP_ERRORS.runtime.code;
}

/** Safe error type name (never the message or stack). */
export function errorTypeOf(error: unknown): string {
  if (error instanceof Error) {
    const name = error.name || error.constructor?.name || 'Error';
    return SAFE_TOKEN.test(name) ? name : 'Error';
  }
  if (Array.isArray(error)) return 'Array';
  if (error === null) return 'null';
  return typeof error;
}

/** Fixed message derived from code/flow/operation; raw log messages never leave the device. */
export function safeLogMessage(entry: Pick<LogEntry, 'code' | 'flow' | 'operation'>): string {
  if (entry.code) return `Error ${entry.code}`;
  if (entry.flow && entry.operation) return `${entry.flow}.${entry.operation} failed`;
  return 'App error';
}

/**
 * Keeps events free of personal data: no user, extra, request, contexts or
 * arbitrary tags; exception values are replaced with the error code and only
 * our `app` breadcrumbs (with allowlisted data) remain.
 */
export function scrubEvent<T extends Sentry.Event | Sentry.TransactionEvent>(
  event: T,
  hint?: ScrubHint,
  defaults: { appVersion?: string; platform?: string } = {},
): T {
  delete event.user;
  delete event.extra;
  delete event.server_name;
  delete event.modules;
  delete event.request;
  delete event.contexts;
  const record = event as unknown as Record<string, unknown>;
  delete record.logentry;
  delete record.spans;
  delete record.transaction;
  delete record.fingerprint;
  delete record.threads;

  const tags = allowlistedTags(event.tags as Record<string, unknown> | undefined);
  const code = tags.code ?? codeFromHint(hint);
  const safeTitle = `Error ${code}`;
  const appVersion = defaults.appVersion ?? APP_VERSION;
  const platform = defaults.platform ?? PLATFORM;
  const exceptionType = hint?.originalException !== undefined ? tags.error_type ?? errorTypeOf(hint.originalException) : tags.error_type;
  event.tags = {
    ...tags,
    code,
    app_version: tags.app_version ?? appVersion,
    platform: tags.platform ?? platform,
    session_id: tags.session_id ?? SESSION_ID,
    ...(exceptionType ? { error_type: exceptionType } : {}),
  } as typeof event.tags;
  event.message = safeTitle;

  const values = event.exception?.values;
  if (values) {
    for (const value of values) {
      value.value = safeTitle;
      if (typeof value.type !== 'string' || !SAFE_TOKEN.test(value.type)) value.type = 'Error';
      const mechanism = value.mechanism as unknown as Record<string, unknown> | undefined;
      if (mechanism) {
        delete mechanism.data;
        delete mechanism.desc;
        delete mechanism.meta;
      }
      if (value.stacktrace?.frames) {
        for (const frame of value.stacktrace.frames) {
          const raw = frame as unknown as Record<string, unknown>;
          delete raw.vars;
          delete raw.context_line;
          delete raw.pre_context;
          delete raw.post_context;
        }
      }
    }
  }

  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .filter((breadcrumb) => breadcrumb.category === 'app')
      .map((breadcrumb) => {
        const data = allowlisted(breadcrumb.data as Record<string, unknown> | undefined);
        const breadcrumbCode = typeof data.code === 'string' ? data.code : undefined;
        return {
          ...breadcrumb,
          message: breadcrumbCode ? `Error ${breadcrumbCode}` : 'App event',
          data: data as typeof breadcrumb.data,
        };
      });
  }
  return event;
}

function safeSentryLogValue(key: string, value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (key === 'sentry.release') return /^stormfit@[A-Za-z0-9._+-]{1,40}$/.test(value) ? value : undefined;
  if (key === 'sentry.environment') return value === 'production' || value === 'preview' || value === 'development' ? value : undefined;
  if (key === 'sentry.sdk.name') return /^[A-Za-z0-9._-]{1,80}$/.test(value) ? value : undefined;
  if (key === 'sentry.sdk.version') return /^[A-Za-z0-9._+-]{1,40}$/.test(value) ? value : undefined;
  return undefined;
}

/**
 * Defense in depth for Sentry Logs: only allowlisted attributes and fixed safe messages.
 * No app code may set Sentry scope attributes (`setAttribute`/`setAttributes`): core merges
 * them into logs after `beforeSendLog`, outside this allowlist.
 */
export function scrubLog<T extends { message?: unknown; attributes?: Record<string, unknown> }>(log: T): T {
  const message = typeof log.message === 'string' && SAFE_MESSAGE.test(log.message) ? log.message : 'App event';
  const attributes = allowlisted(log.attributes);
  // Keep Sentry's own release/environment metadata, which the SDK adds after our attributes.
  for (const [key, value] of Object.entries(log.attributes ?? {})) {
    if (!SENTRY_LOG_ATTRIBUTE_KEYS.has(key)) continue;
    const safe = safeSentryLogValue(key, value);
    if (safe !== undefined) attributes[key] = safe;
  }
  return { ...log, message, attributes };
}

function baseAttributes(appVersion: string, platform: string): Record<string, Primitive> {
  return {
    app_version: appVersion,
    platform,
    session_id: SESSION_ID,
    ...(RUNTIME_VERSION ? { runtime_version: RUNTIME_VERSION } : {}),
  };
}

/** Allowlisted attributes for Sentry logs; entry.fields stay local unless added to ALLOWED_FIELD_KEYS. */
export function logAttributes(entry: LogEntry, appVersion: string = APP_VERSION, platform: string = PLATFORM): Record<string, Primitive> {
  const attributes = baseAttributes(appVersion, platform);
  if (entry.code) attributes.code = entry.code;
  if (entry.flow) attributes.flow = entry.flow;
  if (entry.operation) attributes.operation = entry.operation;
  if (entry.status !== undefined && entry.status !== null) attributes.http_status = entry.status;
  if (entry.offline !== undefined) attributes.offline = entry.offline;
  if (entry.error !== undefined) attributes.error_type = errorTypeOf(entry.error);
  return allowlisted(attributes);
}

/** Sends one log entry to Sentry: errors become issues, warnings once per key per session, info/debug stay local. */
export function forwardLogEntry(entry: LogEntry, appVersion: string = APP_VERSION, platform: string = PLATFORM): void {
  const attributes = logAttributes(entry, appVersion, platform);
  const message = safeLogMessage(entry);
  switch (entry.level) {
    case 'error': {
      Sentry.logger.error(message, attributes);
      Sentry.withScope((scope) => {
        scope.setLevel('error');
        const tags: Record<string, Primitive> = {
          code: entry.code ?? APP_ERRORS.runtime.code,
          app_version: appVersion,
          platform,
          session_id: SESSION_ID,
          ...(entry.flow ? { flow: entry.flow } : {}),
          ...(entry.operation ? { operation: entry.operation } : {}),
          ...(entry.status !== undefined && entry.status !== null ? { http_status: entry.status } : {}),
          ...(entry.offline !== undefined ? { offline: entry.offline } : {}),
          ...(entry.error !== undefined ? { error_type: errorTypeOf(entry.error) } : {}),
          ...(RUNTIME_VERSION ? { runtime_version: RUNTIME_VERSION } : {}),
        };
        for (const [key, value] of Object.entries(allowlisted(tags))) scope.setTag(key, String(value));
        if (entry.error instanceof Error) Sentry.captureException(entry.error);
        else Sentry.captureMessage(message);
      });
      break;
    }
    case 'warn': {
      // One Sentry log per warning key per app session; breadcrumbs still record each occurrence.
      const key = `${entry.code ?? ''}:${entry.flow ?? ''}:${entry.operation ?? ''}`;
      if (!warnedKeys.has(key)) {
        warnedKeys.add(key);
        Sentry.logger.warn(message, attributes);
      }
      Sentry.addBreadcrumb({ category: 'app', level: 'warning', message, data: attributes });
      break;
    }
    case 'info':
    case 'debug':
      // Local console only (already written by consoleLogSink).
      break;
  }
}

/**
 * Native crash events run through the native allowlist installed by
 * plugins/withSentryNativeScrub.js; native sessions, hangs, ANR, watchdog,
 * screenshots, view hierarchy, logging and breadcrumbs stay off.
 */
const NATIVE_CAPTURE_OPTIONS = {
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
} as const;

/**
 * Starts crash/error reporting and routes `@/lib/log` entries to Sentry.
 * Harmless without a DSN or in offline mode: nothing is initialised or sent.
 * Returns a cleanup that restores the previous log sink.
 */
export function initCrashReporting(options: CrashReportingOptions = {}): () => void {
  const rawDsn = options.dsn !== undefined ? options.dsn : process.env.EXPO_PUBLIC_SENTRY_DSN;
  const dsn = typeof rawDsn === 'string' ? rawDsn.trim() : '';
  const offline = options.offline ?? OFFLINE_MODE;
  if (!dsn || offline) return () => {};
  // Idempotent across Fast Refresh/module re-evaluation: do not wrap the sink twice.
  if (reportingEnabled) return () => {};

  const appVersion = options.appVersion ?? APP_VERSION;
  const platform = options.platform ?? PLATFORM;
  const environment = options.appEnv || process.env.EXPO_PUBLIC_APP_ENV || (__DEV__ ? 'development' : 'production');
  warnedKeys.clear();
  Sentry.init({
    dsn,
    // Native SDK is started before JS by AppDelegate/MainApplication with the
    // same scrubbed options; JS keeps native transport/offline cache for JS envelopes.
    enableNative: true,
    autoInitializeNativeSdk: false,
    ...NATIVE_CAPTURE_OPTIONS,
    sendDefaultPii: false,
    enableLogs: true,
    // Our logger writes console itself; prevent Sentry's console integration from sending raw console arguments.
    enableAutoConsoleLogs: false,
    logsOrigin: 'js',
    environment,
    release: `stormfit@${appVersion}`,
    dist: Constants.nativeBuildVersion ?? undefined,
    // Tracing stays off: network spans would contain PostgREST URLs with user/entity IDs.
    tracesSampleRate: 0,
    beforeSend: (event, hint) => scrubEvent(event, hint, { appVersion, platform }),
    // Transactions/spans are off; never send them if tracing is enabled later.
    beforeSendTransaction: () => null,
    beforeSendLog: scrubLog,
    beforeBreadcrumb: (breadcrumb) => (breadcrumb.category === 'app' ? breadcrumb : null),
  });

  reportingEnabled = true;
  const restore = setLogSink((entry) => {
    consoleLogSink(entry);
    forwardLogEntry(entry, appVersion, platform);
  });
  return () => {
    reportingEnabled = false;
    warnedKeys.clear();
    restore();
  };
}

/** Wraps the root only when reporting is enabled, so Sentry's touch/profiler wrappers stay idle otherwise. */
export function wrapApp<T>(root: T): T {
  return reportingEnabled ? (Sentry.wrap(root as never) as T) : root;
}
