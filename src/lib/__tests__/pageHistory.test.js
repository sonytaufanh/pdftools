import { describe, expect, test } from 'vitest';
import {
  canRedo,
  canUndo,
  initHistory,
  pushHistory,
  redoHistory,
  undoHistory
} from '../pageHistory';

function makePages(count) {
  return Array.from({ length: count }, (_, index) => ({
    index,
    rotationOffset: 0,
    redactRects: [],
    cropRect: null
  }));
}

describe('pageHistory', () => {
  test('initHistory sets present with empty past and future', () => {
    const pages = makePages(3);
    const state = initHistory(pages);
    expect(state.present).toBe(pages);
    expect(state.past).toEqual([]);
    expect(state.future).toEqual([]);
    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(false);
  });

  test('pushHistory moves current present to past and clears future', () => {
    const initial = initHistory(makePages(2));
    const modified = makePages(2).map(p => ({ ...p, rotationOffset: 90 }));
    const next = pushHistory(initial, modified);

    expect(next.present).toBe(modified);
    expect(next.past).toEqual([initial.present]);
    expect(next.future).toEqual([]);
    expect(canUndo(next)).toBe(true);
    expect(canRedo(next)).toBe(false);
  });

  test('undo then redo restores both directions', () => {
    const initial = initHistory(makePages(2));
    const modified = makePages(2).map(p => ({ ...p, rotationOffset: 90 }));
    let state = pushHistory(initial, modified);

    state = undoHistory(state);
    expect(state.present).toEqual(initial.present);
    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(true);

    state = redoHistory(state);
    expect(state.present).toEqual(modified);
    expect(canUndo(state)).toBe(true);
    expect(canRedo(state)).toBe(false);
  });

  test('undo on empty history is a no-op', () => {
    const state = initHistory(makePages(1));
    expect(undoHistory(state)).toBe(state);
    expect(redoHistory(state)).toBe(state);
  });

  test('new edit after undo discards the redo branch', () => {
    const initial = initHistory(makePages(2));
    const first = makePages(2).map(p => ({ ...p, rotationOffset: 90 }));
    let state = pushHistory(initial, first);

    state = undoHistory(state);
    const second = makePages(2).map(p => ({ ...p, rotationOffset: 180 }));
    state = pushHistory(state, second);

    expect(state.past).toEqual([initial.present]);
    expect(state.present).toEqual(second);
    expect(state.future).toEqual([]);
    expect(canRedo(state)).toBe(false);
  });

  test('history is capped at 50 entries', () => {
    let state = initHistory(makePages(1));
    for (let i = 0; i < 60; i += 1) {
      state = pushHistory(state, [{ ...state.present[0], rotationOffset: i * 90 }]);
    }
    expect(state.past.length).toBe(50);
  });
});
