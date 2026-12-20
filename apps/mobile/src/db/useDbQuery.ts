import { addDatabaseChangeListener } from 'expo-sqlite';
import { createContext, useContext, useEffect, useRef, useState } from 'react';

import { BATCH_MS, createDbChanges, type DbChanges } from './dbChanges';

let shared: DbChanges | null = null;

/** The app's one change feed, started the first time a screen reads (or sync listens). */
export function dbChanges(): DbChanges {
  if (!shared) {
    const changes = createDbChanges((flush) => setTimeout(flush, BATCH_MS));
    addDatabaseChangeListener((event) => changes.onChange(event.tableName));
    shared = changes;
  }
  return shared;
}

/**
 * True for a screen that is not showing (a tab behind another tab or behind
 * the workout screen). Its reads wait and run once when it shows again.
 */
export const DbQueryPausedContext = createContext(false);

/**
 * Structural sharing for synchronous SQLite query results (#180):
 * reuses references from `prev` wherever `next` is deeply equal so standard
 * `React.memo` keeps unchanged exercise cards and set rows from re-rendering.
 */
export function reuseUnchanged<T>(prev: T, next: T): T {
  if (Object.is(prev, next)) return prev;
  if (prev === null || next === null || typeof prev !== 'object' || typeof next !== 'object') {
    return next;
  }
  if (prev instanceof Date && next instanceof Date) {
    return prev.getTime() === next.getTime() ? prev : next;
  }
  if (Array.isArray(prev) && Array.isArray(next)) {
    let same = prev.length === next.length;
    const merged = next.map((item, idx) => {
      if (idx >= prev.length) {
        same = false;
        return item;
      }
      const reused = reuseUnchanged(prev[idx], item);
      if (!Object.is(reused, prev[idx])) same = false;
      return reused;
    });
    return (same ? prev : merged) as T;
  }
  if (Object.getPrototypeOf(prev) === Object.prototype && Object.getPrototypeOf(next) === Object.prototype) {
    const prevRec = prev as Record<string, unknown>;
    const nextRec = next as Record<string, unknown>;
    const prevKeys = Object.keys(prevRec);
    const nextKeys = Object.keys(nextRec);
    let same = prevKeys.length === nextKeys.length;
    const merged: Record<string, unknown> = {};
    for (const key of nextKeys) {
      if (Object.prototype.hasOwnProperty.call(prevRec, key)) {
        const reused = reuseUnchanged(prevRec[key], nextRec[key]);
        if (!Object.is(reused, prevRec[key])) same = false;
        merged[key] = reused;
      } else {
        same = false;
        merged[key] = nextRec[key];
      }
    }
    return (same ? prev : merged) as T;
  }
  return next;
}

/**
 * Runs a synchronous read and re-runs it after the local database changes
 * (the app's connection has `enableChangeListener`): once per batch of
 * changes, and only while the screen is showing. Pass `tables` when the query
 * only reads a subset of tables so unrelated writes skip re-running it.
 */
export function useDbQuery<T>(read: () => T, deps: readonly unknown[], tables?: readonly string[]): T {
  const paused = useContext(DbQueryPausedContext);
  // Capture the DB change version right before the initial read so the mount effect
  // can skip a redundant second synchronous SQLite query when nothing changed in between.
  const [mountVersion] = useState(() => dbChanges().version());
  const [value, setValue] = useState(read);
  const readRef = useRef(read);
  const pausedRef = useRef(paused);
  const tablesRef = useRef(tables);
  const lastVersionRef = useRef(mountVersion);
  const prevDepsRef = useRef(deps);
  const stale = useRef(false);
  useEffect(() => {
    readRef.current = read;
    pausedRef.current = paused;
    tablesRef.current = tables;
  });

  useEffect(() => {
    const refresh = () => {
      if (pausedRef.current) {
        stale.current = true;
        return;
      }
      stale.current = false;
      lastVersionRef.current = dbChanges().version();
      setValue((prev) => reuseUnchanged(prev, readRef.current()));
    };
    const onDbChange = (changed: ReadonlySet<string>) => {
      const watched = tablesRef.current;
      if (watched && !watched.some((t) => changed.has(t))) return;
      refresh();
    };
    const unsubscribe = dbChanges().subscribe(onDbChange);
    const depsChanged =
      prevDepsRef.current.length !== deps.length ||
      deps.some((d, i) => !Object.is(d, prevDepsRef.current[i]));
    prevDepsRef.current = deps;
    // Re-read on mount only if a write landed between initial render and subscribing,
    // or whenever query dependencies changed.
    if (depsChanged || dbChanges().version() !== lastVersionRef.current) {
      refresh();
    }
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (paused || !stale.current) return;
    stale.current = false;
    lastVersionRef.current = dbChanges().version();
    setValue((prev) => reuseUnchanged(prev, readRef.current()));
  }, [paused]);

  return value;
}
