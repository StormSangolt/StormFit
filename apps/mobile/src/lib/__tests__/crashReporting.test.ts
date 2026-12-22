import * as Sentry from '@sentry/react-native';
import type { Event } from '@sentry/react-native';

import {
  errorTypeOf,
  forwardLogEntry,
  initCrashReporting,
  logAttributes,
  scrubEvent,
  scrubLog,
  wrapApp,
} from '@/lib/crashReporting';
import { log, setLogSink, type LogEntry } from '@/lib/log';

jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-0000000000aa' }));

const mockScope = { setLevel: jest.fn(), setTag: jest.fn(), setAttribute: jest.fn() };

jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  withScope: jest.fn((callback: (scope: unknown) => void) => callback(mockScope)),
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  addBreadcrumb: jest.fn(),
  wrap: jest.fn((component: unknown) => component),
}));

const sentry = Sentry as unknown as {
  init: jest.Mock;
  logger: Record<'debug' | 'info' | 'warn' | 'error', jest.Mock>;
  withScope: jest.Mock;
  captureException: jest.Mock;
  captureMessage: jest.Mock;
  addBreadcrumb: jest.Mock;
  wrap: jest.Mock;
};

describe('crash reporting sink', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Given no DSN, when crash reporting starts, then Sentry is not initialised and the existing sink stays', () => {
    const received: LogEntry[] = [];
    const restore = setLogSink((entry) => received.push(entry));
    try {
      const cleanup = initCrashReporting({ dsn: null });
      expect(sentry.init).not.toHaveBeenCalled();
      const Root = () => null;
      expect(wrapApp(Root)).toBe(Root);
      expect(sentry.wrap).not.toHaveBeenCalled();
      log.warn('still local', { flow: 'sync', operation: 'push' });
      expect(received).toHaveLength(1);
      cleanup();
    } finally {
      restore();
    }
  });

  test('Given unset or whitespace-only EXPO_PUBLIC_SENTRY_DSN, when crash reporting starts, then logging stays strictly local', () => {
    const originalDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
    const received: LogEntry[] = [];
    const restore = setLogSink((entry) => received.push(entry));
    try {
      for (const value of [undefined, '', '   ']) {
        if (value === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
        else process.env.EXPO_PUBLIC_SENTRY_DSN = value;

        const cleanup = initCrashReporting();
        const Root = () => null;
        expect(sentry.init).not.toHaveBeenCalled();
        expect(wrapApp(Root)).toBe(Root);
        expect(sentry.wrap).not.toHaveBeenCalled();

        log.error('Local error', { code: 'SP-APP-001', flow: 'startup', operation: 'app', error: new Error('local') });
        log.warn('Local warning', { code: 'SP-SYNC-001', flow: 'sync', operation: 'push' });
        cleanup();
      }
      expect(received).toHaveLength(6);
      expect(sentry.logger.error).not.toHaveBeenCalled();
      expect(sentry.logger.warn).not.toHaveBeenCalled();
      expect(sentry.captureException).not.toHaveBeenCalled();
      expect(sentry.captureMessage).not.toHaveBeenCalled();
      expect(sentry.addBreadcrumb).not.toHaveBeenCalled();
    } finally {
      restore();
      if (originalDsn === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
      else process.env.EXPO_PUBLIC_SENTRY_DSN = originalDsn;
    }
  });

  test('Given offline mode with a DSN, when crash reporting starts, then Sentry is not initialised', () => {
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1', offline: true });
    expect(sentry.init).not.toHaveBeenCalled();
    cleanup();
  });

  test('Given APP_ENV=preview, when crash reporting starts, then Sentry uses the preview environment', () => {
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1', appEnv: 'preview' });
    try {
      expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ environment: 'preview' }));
    } finally {
      cleanup();
    }
  });

  test('Given EXPO_PUBLIC_APP_ENV=preview, when crash reporting starts without appEnv, then Sentry uses preview', () => {
    const original = process.env.EXPO_PUBLIC_APP_ENV;
    process.env.EXPO_PUBLIC_APP_ENV = 'preview';
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1' });
    try {
      expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ environment: 'preview' }));
    } finally {
      cleanup();
      if (original === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
      else process.env.EXPO_PUBLIC_APP_ENV = original;
    }
  });

  test('Given no APP_ENV in a dev build, when crash reporting starts, then Sentry uses development', () => {
    const originalEnv = process.env.EXPO_PUBLIC_APP_ENV;
    const originalDev = (globalThis as { __DEV__?: boolean }).__DEV__;
    delete process.env.EXPO_PUBLIC_APP_ENV;
    (globalThis as { __DEV__?: boolean }).__DEV__ = true;
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1' });
    try {
      expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ environment: 'development' }));
    } finally {
      cleanup();
      if (originalEnv === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
      else process.env.EXPO_PUBLIC_APP_ENV = originalEnv;
      (globalThis as { __DEV__?: boolean }).__DEV__ = originalDev;
    }
  });

  test('Given no APP_ENV outside a dev build, when crash reporting starts, then Sentry uses production', () => {
    const originalEnv = process.env.EXPO_PUBLIC_APP_ENV;
    const originalDev = (globalThis as { __DEV__?: boolean }).__DEV__;
    delete process.env.EXPO_PUBLIC_APP_ENV;
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1' });
    try {
      expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ environment: 'production' }));
    } finally {
      cleanup();
      if (originalEnv === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
      else process.env.EXPO_PUBLIC_APP_ENV = originalEnv;
      (globalThis as { __DEV__?: boolean }).__DEV__ = originalDev;
    }
  });

  test('Given reporting is already enabled, when initCrashReporting is called again, then Sentry is not initialised twice', () => {
    const first = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1' });
    try {
      const second = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1' });
      second();
      expect(sentry.init).toHaveBeenCalledTimes(1);
    } finally {
      first();
    }
  });

  test('Given a DSN, when crash reporting starts and stops, then wrapApp wraps the root only while reporting is enabled', () => {
    const Root = () => null;
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1' });
    try {
      expect(wrapApp(Root)).toBe(Root);
      expect(sentry.wrap).toHaveBeenCalledWith(Root);
    } finally {
      cleanup();
    }
    sentry.wrap.mockClear();
    expect(wrapApp(Root)).toBe(Root);
    expect(sentry.wrap).not.toHaveBeenCalled();
  });

  test('Given a DSN, when crash reporting starts, then native crash capture uses the native allowlist and other native sources stay off', () => {
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1', appVersion: '1.2.3', platform: 'ios' });
    try {
      expect(sentry.init).toHaveBeenCalledWith(
        expect.objectContaining({
          enableNative: true,
          autoInitializeNativeSdk: false,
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
        }),
      );
    } finally {
      cleanup();
    }
  });

  test('Given an uncaught-style event without tags, when beforeSend runs, then it gets the runtime code and version', () => {
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1', appVersion: '1.2.3', platform: 'android' });
    try {
      const options = sentry.init.mock.calls[0]![0] as {
        beforeSend: (event: Event, hint?: { originalException?: unknown }) => Event;
      };
      const event = {
        message: 'boom me@example.com',
        exception: { values: [{ type: 'Error', value: 'boom me@example.com' }] },
      } as unknown as Event;
      const scrubbed = options.beforeSend(event, { originalException: new Error('boom me@example.com') });
      expect(scrubbed.tags).toEqual(
        expect.objectContaining({
          code: 'SP-APP-004',
          app_version: '1.2.3',
          platform: 'android',
          session_id: '00000000-0000-4000-8000-0000000000aa',
          error_type: 'Error',
        }),
      );
      expect(scrubbed.message).toBe('Error SP-APP-004');
      expect(scrubbed.exception?.values?.[0]?.value).toBe('Error SP-APP-004');
      expect(JSON.stringify(scrubbed)).not.toContain('me@example.com');
    } finally {
      cleanup();
    }
  });

  test('Given string event tags from Sentry scope, when scrubbed, then allowed http_status and offline tags survive', () => {
    const scrubbed = scrubEvent({
      tags: { code: 'SP-SYNC-001', http_status: '503', offline: 'true', secret: 'x' },
    } as unknown as Event);
    expect(scrubbed.tags).toEqual(
      expect.objectContaining({ code: 'SP-SYNC-001', http_status: '503', offline: 'true' }),
    );
    expect(scrubbed.tags).not.toHaveProperty('secret');
  });

  test('Given a DSN, when crash reporting starts, then Sentry is configured without PII and log entries are allowlisted', () => {
    const cleanup = initCrashReporting({ dsn: 'https://key@o1.ingest.de.sentry.io/1', appVersion: '1.2.3', platform: 'android' });
    try {
      expect(sentry.init).toHaveBeenCalledWith(
        expect.objectContaining({
          dsn: 'https://key@o1.ingest.de.sentry.io/1',
          sendDefaultPii: false,
          enableLogs: true,
          enableAutoConsoleLogs: false,
          logsOrigin: 'js',
          tracesSampleRate: 0,
          release: 'stormfit@1.2.3',
          beforeSend: expect.any(Function),
          beforeSendTransaction: expect.any(Function),
          beforeSendLog: expect.any(Function),
          beforeBreadcrumb: expect.any(Function),
        }),
      );

      const boom = new Error('boom me@example.com token=secret');
      log.error('Sync crashed', {
        code: 'SP-SYNC-004',
        flow: 'sync',
        operation: 'pull',
        status: 503,
        fields: { retry: 2, secret: 'do-not-send' },
        error: boom,
      });

      expect(sentry.logger.error).toHaveBeenCalledWith(
        'Error SP-SYNC-004',
        expect.objectContaining({
          code: 'SP-SYNC-004',
          flow: 'sync',
          operation: 'pull',
          http_status: 503,
          error_type: 'Error',
          app_version: '1.2.3',
          platform: 'android',
          session_id: '00000000-0000-4000-8000-0000000000aa',
        }),
      );
      const attributes = sentry.logger.error.mock.calls[0]![1] as Record<string, unknown>;
      expect(attributes).not.toHaveProperty('retry');
      expect(attributes).not.toHaveProperty('secret');
      expect(JSON.stringify(attributes)).not.toContain('me@example.com');
      expect(JSON.stringify(attributes)).not.toContain('token=secret');
      expect(sentry.withScope).toHaveBeenCalledTimes(1);
      expect(mockScope.setTag).toHaveBeenCalledWith('code', 'SP-SYNC-004');
      expect(mockScope.setTag).toHaveBeenCalledWith('flow', 'sync');
      expect(mockScope.setTag).toHaveBeenCalledWith('http_status', '503');
      expect(mockScope.setTag).not.toHaveBeenCalledWith('secret', expect.anything());
      expect(sentry.captureException).toHaveBeenCalledWith(boom);
      expect(sentry.captureMessage).not.toHaveBeenCalled();

      log.warn('Sync stopped; will retry', { code: 'SP-SYNC-001', flow: 'sync', operation: 'push' });
      expect(sentry.logger.warn).toHaveBeenCalledWith(
        'Error SP-SYNC-001',
        expect.objectContaining({ code: 'SP-SYNC-001' }),
      );
      expect(sentry.addBreadcrumb).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'app', level: 'warning', message: 'Error SP-SYNC-001' }),
      );
      expect(sentry.captureException).toHaveBeenCalledTimes(1);

      log.info('Started', { flow: 'startup', operation: 'app' });
      log.debug('Detail', { fields: { count: 1 } });
      expect(sentry.logger.info).not.toHaveBeenCalled();
      expect(sentry.logger.debug).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  test('Given repeated warnings with the same key, when forwarded, then the Sentry log is sent once and each breadcrumb is kept', () => {
    const warning: LogEntry = {
      level: 'warn',
      message: 'Pull failed; will retry',
      timestamp: '2026-12-14T17:00:00.000Z',
      code: 'SP-ROUTINE-001',
      flow: 'routine',
      operation: 'save',
    };
    forwardLogEntry(warning);
    forwardLogEntry(warning);
    expect(sentry.logger.warn).toHaveBeenCalledTimes(1);
    expect(sentry.addBreadcrumb).toHaveBeenCalledTimes(2);
  });

  test('Given an error log without an Error instance, when forwarded, then only the safe message/type are sent', () => {
    forwardLogEntry({
      level: 'error',
      message: 'Raw server text with id 1234',
      timestamp: '2026-12-14T17:00:00.000Z',
      code: 'SP-AUTH-001',
      flow: 'auth',
      operation: 'startup',
      error: { secret: 'value' },
    });
    expect(sentry.logger.error).toHaveBeenCalledWith(
      'Error SP-AUTH-001',
      expect.objectContaining({ code: 'SP-AUTH-001', error_type: 'object' }),
    );
    expect(sentry.captureMessage).toHaveBeenCalledWith('Error SP-AUTH-001');
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  test('Given an event with personal data and raw exception text, when scrubbed, then only allowlisted fields, code and app breadcrumbs remain', () => {
    const event = {
      user: { email: 'me@example.com' },
      extra: { token: 'secret' },
      server_name: 'phone',
      modules: { secret: '1' },
      request: { method: 'GET', url: 'https://example.supabase.co/rest/v1/workouts?owner_id=abc' },
      contexts: { device: { name: 'phone' } },
      transaction: 'https://example.supabase.co/rest/v1/workouts?owner_id=abc',
      spans: [{ description: 'GET https://example.supabase.co/rest/v1/workouts?owner_id=abc' }],
      fingerprint: ['raw', 'me@example.com'],
      threads: [{ id: 1, name: 'main', stacktrace: { frames: [{ vars: { secret: 'value' } }] } }],
      tags: { code: 'SP-APP-001', flow: 'screen', email: 'me@example.com' },
      message: 'raw message with me@example.com',
      exception: {
        values: [
          {
            type: 'Error with me@example.com',
            value: 'raw message with me@example.com',
            mechanism: { type: 'onerror', handled: false, data: { raw: 'me@example.com' }, desc: 'raw', meta: { error: 'secret' } },
            stacktrace: {
              frames: [
                {
                  filename: 'app.ts',
                  vars: { secret: 'value' },
                  context_line: 'const secret = "x"',
                  pre_context: ['me@example.com'],
                  post_context: ['token=secret'],
                },
              ],
            },
          },
        ],
      },
      breadcrumbs: [
        { category: 'app', message: 'raw message', data: { code: 'SP-APP-001', email: 'me@example.com' } },
        { category: 'console', message: 'me@example.com' },
      ],
    } as unknown as Event;

    const scrubbed = scrubEvent(event);

    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.extra).toBeUndefined();
    expect(scrubbed.server_name).toBeUndefined();
    expect(scrubbed.modules).toBeUndefined();
    expect(scrubbed.request).toBeUndefined();
    expect(scrubbed.contexts).toBeUndefined();
    expect((scrubbed as unknown as Record<string, unknown>).transaction).toBeUndefined();
    expect((scrubbed as unknown as Record<string, unknown>).spans).toBeUndefined();
    expect((scrubbed as unknown as Record<string, unknown>).fingerprint).toBeUndefined();
    expect(scrubbed.tags).toEqual(
      expect.objectContaining({
        code: 'SP-APP-001',
        flow: 'screen',
        app_version: '0.0.0',
        platform: 'ios',
        session_id: '00000000-0000-4000-8000-0000000000aa',
      }),
    );
    expect(scrubbed.tags).not.toHaveProperty('email');
    expect(scrubbed.message).toBe('Error SP-APP-001');
    expect(scrubbed.exception?.values?.[0]?.type).toBe('Error');
    expect(scrubbed.exception?.values?.[0]?.value).toBe('Error SP-APP-001');
    expect(scrubbed.exception?.values?.[0]?.mechanism).toEqual({ type: 'onerror', handled: false });
    expect(scrubbed.exception?.values?.[0]?.stacktrace?.frames?.[0]).not.toHaveProperty('vars');
    expect(scrubbed.exception?.values?.[0]?.stacktrace?.frames?.[0]).not.toHaveProperty('context_line');
    expect(scrubbed.exception?.values?.[0]?.stacktrace?.frames?.[0]).not.toHaveProperty('pre_context');
    expect(scrubbed.exception?.values?.[0]?.stacktrace?.frames?.[0]).not.toHaveProperty('post_context');
    expect((scrubbed as unknown as Record<string, unknown>).threads).toBeUndefined();
    expect((scrubbed.exception?.values?.[0]?.mechanism as unknown as Record<string, unknown>)?.data).toBeUndefined();
    expect(scrubbed.breadcrumbs).toEqual([
      expect.objectContaining({ category: 'app', message: 'Error SP-APP-001', data: { code: 'SP-APP-001' } }),
    ]);
  });

  test('Given an error and log text containing an email address, a user ID and a UUID, when scrubbed, then none appears anywhere in the JSON output', () => {
    const email = 'athlete@example.com';
    const userId = '00000000-0000-4000-8000-000000000777';
    const uuid = '123e4567-e89b-12d3-a456-426614174000';
    const event = {
      message: `Failed for ${email} (${userId}, ${uuid})`,
      exception: {
        values: [
          {
            type: 'Error',
            value: `Failed for ${email} (${userId}, ${uuid})`,
            mechanism: { type: 'onerror', data: { email, userId, uuid } },
            stacktrace: {
              frames: [
                {
                  filename: 'app.ts',
                  context_line: `const user = "${email}"; // ${userId} ${uuid}`,
                  vars: { email, userId, uuid },
                },
              ],
            },
          },
        ],
      },
      user: { email, id: userId },
      extra: { email, userId, uuid },
      request: { url: `https://example.supabase.co/rest/v1/workouts?user_id=${userId}&email=${email}` },
      tags: { code: 'SP-SYNC-004', flow: email, user_id: userId, debug: `${email} ${uuid}` },
      breadcrumbs: [
        { category: 'app', message: `Failed for ${email}`, data: { code: 'SP-SYNC-004', email, userId, uuid } },
        { category: 'console', message: `Failed for ${email} (${userId}, ${uuid})` },
      ],
    } as unknown as Event;
    const scrubbedEvent = scrubEvent(event);
    const scrubbedLog = scrubLog({
      message: `Failed for ${email} (${userId}, ${uuid})`,
      attributes: {
        code: 'SP-SYNC-004',
        email,
        user_id: userId,
        uuid,
        app_version: '1.2.3',
      },
    });

    const output = JSON.stringify({ event: scrubbedEvent, log: scrubbedLog });
    expect(output).not.toContain(email);
    expect(output).not.toContain(userId);
    expect(output).not.toContain(uuid);
    expect(scrubbedEvent.message).toBe('Error SP-SYNC-004');
    expect(scrubbedLog.message).toBe('App event');
  });

  test('Given sentry.environment preview, when scrubLog runs, then it is kept', () => {
    const log = scrubLog({ attributes: { 'sentry.environment': 'preview' } });
    expect(log.attributes).toEqual({ 'sentry.environment': 'preview' });
  });

  test('Given an unknown sentry.environment, when scrubLog runs, then it is stripped', () => {
    for (const value of ['staging', 'Preview', 'preview user@example.com', '', 1]) {
      expect(scrubLog({ attributes: { 'sentry.environment': value } }).attributes).toEqual({});
    }
  });

  test('Given log attributes and Sentry logs, when built, then only allowlisted keys and safe messages pass through', () => {
    const attributes = logAttributes(
      {
        level: 'warn',
        message: 'raw',
        timestamp: 't',
        code: 'SP-SYNC-001',
        flow: 'sync',
        operation: 'push',
        status: 500,
        offline: true,
        fields: { empty: null, ok: true },
        error: new Error('secret'),
      },
      '1.0.0',
      'ios',
    );
    expect(attributes).toMatchObject({
      app_version: '1.0.0',
      platform: 'ios',
      code: 'SP-SYNC-001',
      flow: 'sync',
      operation: 'push',
      http_status: 500,
      offline: true,
      error_type: 'Error',
    });
    expect(attributes).not.toHaveProperty('empty');
    expect(attributes).not.toHaveProperty('ok');

    const log = scrubLog({
      message: 'raw secret value',
      attributes: {
        code: 'SP-APP-001',
        flow: 'sync with secret',
        secret: 'x',
        app_version: '1.0.0',
        'sentry.release': 'stormfit@1.0.0',
        'sentry.environment': 'production',
        'sentry.sdk.name': 'sentry.javascript.react-native',
        'sentry.sdk.version': 'secret version',
      },
    });
    expect(log.message).toBe('App event');
    expect(log.attributes).toEqual({
      code: 'SP-APP-001',
      app_version: '1.0.0',
      'sentry.release': 'stormfit@1.0.0',
      'sentry.environment': 'production',
      'sentry.sdk.name': 'sentry.javascript.react-native',
    });
    expect(errorTypeOf(new RangeError('x'))).toBe('RangeError');
    expect(errorTypeOf(['x'])).toBe('Array');
    expect(errorTypeOf(null)).toBe('null');
  });
});
