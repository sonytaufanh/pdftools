import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test } from 'vitest';
import {
  __resetSessionLifecycleForTests,
  clearSession,
  initSessionLifecycle,
  loadSession,
  saveSession
} from '../sessionStore';

describe('sessionStore', () => {
  afterEach(async () => {
    __resetSessionLifecycleForTests();
    await saveSession('__heartbeat__', null).catch(() => {});
  });

  test('saves and loads a structured value', async () => {
    await saveSession('roundtrip', { hello: 'world', count: 3 });
    expect(await loadSession('roundtrip')).toEqual({ hello: 'world', count: 3 });
  });

  test('returns null for missing keys', async () => {
    expect(await loadSession('does-not-exist')).toBeNull();
  });

  test('clears a stored value', async () => {
    await saveSession('to-clear', { a: 1 });
    await clearSession('to-clear');
    expect(await loadSession('to-clear')).toBeNull();
  });

  test('stores binary data', async () => {
    const buffer = new Uint8Array([1, 2, 3, 4]).buffer;
    await saveSession('binary', { buffer });
    const loaded = await loadSession('binary');
    expect(new Uint8Array(loaded.buffer)).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  test('first-ever visit does not reset and starts heartbeat', async () => {
    await saveSession('keep-me', { a: 1 });
    const reset = await initSessionLifecycle();
    expect(reset).toBe(false);
    expect(await loadSession('keep-me')).toEqual({ a: 1 });
  });

  test('stale heartbeat from a closed browser wipes sessions', async () => {
    await saveSession('old-session', { a: 1 });
    // Simulate a dead browser: heartbeat written long ago, marked not-alive.
    await saveSession('__heartbeat__', { alive: false, ts: Date.now() - 60_000 });
    const reset = await initSessionLifecycle();
    expect(reset).toBe(true);
    expect(await loadSession('old-session')).toBeNull();
  });

  test('fresh heartbeat from a live tab keeps sessions', async () => {
    await saveSession('live-session', { a: 1 });
    await saveSession('__heartbeat__', { alive: true, ts: Date.now() });
    const reset = await initSessionLifecycle();
    expect(reset).toBe(false);
    expect(await loadSession('live-session')).toEqual({ a: 1 });
  });
});
