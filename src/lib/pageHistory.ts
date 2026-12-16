/**
 * Undo/redo history stack for page-edit operations.
 * Pure functions — no React, no side effects — so it is unit-testable.
 */

export interface PageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Snapshot of one page's editable state. Coordinates are normalized (0–1),
 * relative to the UNROTATED source page (origin top-left). */
export interface PageSnapshot {
  index: number;
  rotationOffset: number;
  redactRects: PageRect[];
  cropRect: PageRect | null;
}

export interface HistoryState {
  past: PageSnapshot[][];
  present: PageSnapshot[];
  future: PageSnapshot[][];
}

const HISTORY_LIMIT = 50;

export function initHistory(present: PageSnapshot[]): HistoryState {
  return { past: [], present, future: [] };
}

export function pushHistory(state: HistoryState, nextPresent: PageSnapshot[]): HistoryState {
  return {
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    present: nextPresent,
    future: []
  };
}

export function undoHistory(state: HistoryState): HistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, HISTORY_LIMIT)
  };
}

export function redoHistory(state: HistoryState): HistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    present: next,
    future: state.future.slice(1)
  };
}

export function canUndo(state: HistoryState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: HistoryState): boolean {
  return state.future.length > 0;
}
