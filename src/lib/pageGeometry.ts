/**
 * Coordinate math for crop / redact rectangles.
 *
 * Canonical rect space: normalized (0–1), origin TOP-LEFT, relative to the
 * UNROTATED source page (the PDF MediaBox space, before any /Rotate is applied
 * by the viewer).
 *
 * The preview UI works in "display" space: the page after its total rotation
 * (original + user offset) has been applied clockwise. These helpers convert
 * between the two.
 */

export interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function normalizeRotation(rotation: number): number {
  return (((Math.round(rotation / 90) * 90) % 360) + 360) % 360;
}

/** Build a normalized rect from two corner points (any drag direction). */
export function rectFromPoints(ax: number, ay: number, bx: number, by: number): NormRect {
  const x = Math.min(ax, bx);
  const y = Math.min(ay, by);
  return { x, y, w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function clampRect(rect: NormRect): NormRect {
  const left = clamp01(rect.x);
  const top = clamp01(rect.y);
  const right = clamp01(rect.x + rect.w);
  const bottom = clamp01(rect.y + rect.h);
  return {
    x: left,
    y: top,
    w: Math.max(0, right - left),
    h: Math.max(0, bottom - top)
  };
}

/** True when the rect is too small to be a meaningful selection. */
export function isDegenerateRect(rect: NormRect, minimum = 0.01): boolean {
  return rect.w < minimum || rect.h < minimum;
}

function rotatePointClockwise(u: number, v: number, rotation: number): [number, number] {
  switch (normalizeRotation(rotation)) {
    case 90:
      return [1 - v, u];
    case 180:
      return [1 - u, 1 - v];
    case 270:
      return [v, 1 - u];
    default:
      return [u, v];
  }
}

function rotatePointCounterClockwise(u: number, v: number, rotation: number): [number, number] {
  switch (normalizeRotation(rotation)) {
    case 90:
      return [v, 1 - u];
    case 180:
      return [1 - u, 1 - v];
    case 270:
      return [1 - v, u];
    default:
      return [u, v];
  }
}

function mapRect(rect: NormRect, mapper: (u: number, v: number) => [number, number]): NormRect {
  const corners: Array<[number, number]> = [
    [rect.x, rect.y],
    [rect.x + rect.w, rect.y],
    [rect.x, rect.y + rect.h],
    [rect.x + rect.w, rect.y + rect.h]
  ].map(([u, v]) => mapper(u, v));

  const xs = corners.map(([u]) => u);
  const ys = corners.map(([, v]) => v);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    w: Math.max(...xs) - minX,
    h: Math.max(...ys) - minY
  };
}

/** Unrotated normalized rect → display (rotated) normalized rect. */
export function rectToDisplay(rect: NormRect, rotation: number): NormRect {
  return mapRect(clampRect(rect), (u, v) => rotatePointClockwise(u, v, rotation));
}

/** Display (rotated) normalized rect → unrotated normalized rect. */
export function rectFromDisplay(rect: NormRect, rotation: number): NormRect {
  return mapRect(clampRect(rect), (u, v) => rotatePointCounterClockwise(u, v, rotation));
}

export function rectToPixels(
  rect: NormRect,
  width: number,
  height: number
): { left: number; top: number; width: number; height: number } {
  return {
    left: rect.x * width,
    top: rect.y * height,
    width: rect.w * width,
    height: rect.h * height
  };
}

/**
 * Convert an unrotated normalized rect into a PDF box (points) inside `base`
 * (the page's existing crop/media box, origin bottom-left, y up).
 *
 * Returns null when the result would be empty.
 */
export function normRectToPdfBox(rect: NormRect, base: PdfBox): PdfBox | null {
  const safe = clampRect(rect);
  if (safe.w <= 0 || safe.h <= 0) return null;

  const width = safe.w * base.width;
  const height = safe.h * base.height;
  if (width <= 0 || height <= 0) return null;

  return {
    x: base.x + safe.x * base.width,
    y: base.y + (1 - safe.y - safe.h) * base.height,
    width,
    height
  };
}

/** Intersect two PDF boxes; null when they do not overlap. */
export function intersectPdfBox(a: PdfBox, b: PdfBox): PdfBox | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const top = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || top <= y) return null;
  return { x, y, width: right - x, height: top - y };
}

/** Human-readable fraction of the page area still visible after cropping. */
export function cropAreaRatio(rect: NormRect | null): number {
  if (!rect) return 1;
  const safe = clampRect(rect);
  return Math.max(0, Math.min(1, safe.w * safe.h));
}

/**
 * Map a rect from `base`-relative space into the space `base` lives in
 * (component-wise affine: full = base.pos + rel * base.size).
 */
export function rectWithinBase(rect: NormRect, base: NormRect): NormRect {
  return {
    x: base.x + rect.x * base.w,
    y: base.y + rect.y * base.h,
    w: rect.w * base.w,
    h: rect.h * base.h
  };
}

/** Inverse of rectWithinBase: express `rect` relative to `base` (0–1). */
export function rectRelativeToBase(rect: NormRect, base: NormRect): NormRect {
  if (base.w <= 0 || base.h <= 0) return { x: 0, y: 0, w: 0, h: 0 };
  return {
    x: (rect.x - base.x) / base.w,
    y: (rect.y - base.y) / base.h,
    w: rect.w / base.w,
    h: rect.h / base.h
  };
}
