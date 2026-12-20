/**
 * The one logger. Everything goes through here, so crash reporting and logs
 * can be plugged in later with `setLogSink`. Never log secrets or personal data.
 *
 * Each entry answers:
 * - when: `timestamp` (ISO)
 * - where: `flow` + `operation` (e.g. sync/pull, auth/startup)
 * - what: `message` + `code` + optional safe scalar `fields`
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogFieldValue = string | number | boolean | null | undefined;

export interface LogEntry {
  level: LogLevel;
  message: string;
  /** ISO timestamp when the entry was written. */
  timestamp: string;
  /** App error code, e.g. `SP-SYNC-004`. */
  code?: string;
  /** Stable area of the app, e.g. `auth`, `sync`, `startup`, `hevyImport`, `restTimer`, `screen`. */
  flow?: string;
  /** Operation inside the flow, e.g. `startup`, `signIn`, `push`, `pull`, `readFile`. */
  operation?: string;
  /** HTTP status when an operation failed with a server answer. */
  status?: number | null;
  offline?: boolean;
  /** Extra safe scalar fields. Never put PII, tokens or payloads here. */
  fields?: Record<string, LogFieldValue>;
  error?: unknown;
}

export type LogSink = (entry: LogEntry) => void;

export const consoleLogSink: LogSink = ({ level, message, code, flow, operation, status, offline, fields, error, timestamp }) => {
  const where = flow && operation ? `${flow}.${operation}` : (flow ?? operation);
  const meta = [
    code ? `[${code}]` : null,
    where ? `[${where}]` : null,
    status !== undefined && status !== null ? `[http ${status}]` : null,
    offline ? '[offline]' : null,
  ]
    .filter(Boolean)
    .join(' ');
  const text = `${timestamp} ${level.toUpperCase()}${meta ? ` ${meta}` : ''} ${message}`;
  const extra = fields && Object.keys(fields).length > 0 ? [fields] : [];
  // The only place allowed to use console (see eslint.config.js).
  // eslint-disable-next-line no-console
  console[level === 'debug' ? 'log' : level](text, ...extra, ...(error === undefined ? [] : [error]));
};

let sink: LogSink = consoleLogSink;

/** Replaces where log entries go. Returns a function that restores the previous sink. */
export function setLogSink(next: LogSink): () => void {
  const previous = sink;
  sink = next;
  return () => {
    sink = previous;
  };
}

type Extra = Omit<LogEntry, 'level' | 'message' | 'timestamp'>;
const write = (level: LogLevel) => (message: string, extra: Extra = {}) =>
  sink({ level, message, timestamp: new Date().toISOString(), ...extra });

export const log = {
  debug: write('debug'),
  info: write('info'),
  warn: write('warn'),
  error: write('error'),
};
