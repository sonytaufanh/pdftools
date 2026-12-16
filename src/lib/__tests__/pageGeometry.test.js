import { describe, expect, test } from 'vitest';
import {
  clampRect,
  cropAreaRatio,
  intersectPdfBox,
  isDegenerateRect,
  normRectToPdfBox,
  normalizeRotation,
  rectFromDisplay,
  rectFromPoints,
  rectRelativeToBase,
  rectToDisplay,
  rectToPixels,
  rectWithinBase
} from '../pageGeometry';

const UNIT = { x: 0, y: 0, width: 100, height: 200 };

describe('pageGeometry', () => {
  test('normalizeRotation snaps to quarter turns', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(90)).toBe(90);
    expect(normalizeRotation(360)).toBe(0);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(89)).toBe(90);
  });

  test('rectFromPoints handles any drag direction', () => {
    const forward = rectFromPoints(0.2, 0.3, 0.6, 0.8);
    const backward = rectFromPoints(0.6, 0.8, 0.2, 0.3);
    for (const rect of [forward, backward]) {
      expect(rect.x).toBeCloseTo(0.2, 10);
      expect(rect.y).toBeCloseTo(0.3, 10);
      expect(rect.w).toBeCloseTo(0.4, 10);
      expect(rect.h).toBeCloseTo(0.5, 10);
    }
  });

  test('clampRect clips a rect that starts outside the page', () => {
    const clamped = clampRect({ x: -0.2, y: 0.9, w: 0.5, h: 0.5 });
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBeCloseTo(0.9, 10);
    expect(clamped.w).toBeCloseTo(0.3, 10);
    expect(clamped.h).toBeCloseTo(0.1, 10);
  });

  test('isDegenerateRect rejects tiny selections', () => {
    expect(isDegenerateRect({ x: 0, y: 0, w: 0.005, h: 0.5 })).toBe(true);
    expect(isDegenerateRect({ x: 0, y: 0, w: 0.2, h: 0.5 })).toBe(false);
  });

  test('rectToDisplay applies clockwise rotation', () => {
    // Top-left quadrant rotated 90deg clockwise lands in the top-right quadrant.
    const rect = { x: 0, y: 0, w: 0.5, h: 0.5 };
    expect(rectToDisplay(rect, 0)).toEqual(rect);
    expect(rectToDisplay(rect, 90)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
    expect(rectToDisplay(rect, 180)).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
    expect(rectToDisplay(rect, 270)).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 });
  });

  test('rectFromDisplay is the inverse of rectToDisplay', () => {
    const rect = { x: 0.1, y: 0.25, w: 0.3, h: 0.4 };
    for (const rotation of [0, 90, 180, 270]) {
      const roundTrip = rectFromDisplay(rectToDisplay(rect, rotation), rotation);
      expect(roundTrip.x).toBeCloseTo(rect.x, 10);
      expect(roundTrip.y).toBeCloseTo(rect.y, 10);
      expect(roundTrip.w).toBeCloseTo(rect.w, 10);
      expect(roundTrip.h).toBeCloseTo(rect.h, 10);
    }
  });

  test('rectToPixels scales to image size', () => {
    expect(rectToPixels({ x: 0.5, y: 0.25, w: 0.25, h: 0.5 }, 800, 400)).toEqual({
      left: 400,
      top: 100,
      width: 200,
      height: 200
    });
  });

  test('normRectToPdfBox flips the y axis', () => {
    const box = normRectToPdfBox({ x: 0, y: 0, w: 0.5, h: 0.5 }, UNIT);
    // Top-left of the page in normalized space = upper half in PDF space.
    expect(box).toEqual({ x: 0, y: 100, width: 50, height: 100 });
  });

  test('normRectToPdfBox returns null for empty rects', () => {
    expect(normRectToPdfBox({ x: 0, y: 0, w: 0, h: 0.5 }, UNIT)).toBeNull();
  });

  test('intersectPdfBox clips overlapping boxes', () => {
    expect(
      intersectPdfBox(
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 50, y: 50, width: 100, height: 100 }
      )
    ).toEqual({ x: 50, y: 50, width: 50, height: 50 });
    expect(
      intersectPdfBox(
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 50, y: 50, width: 10, height: 10 }
      )
    ).toBeNull();
  });

  test('cropAreaRatio reports remaining page area', () => {
    expect(cropAreaRatio(null)).toBe(1);
    expect(cropAreaRatio({ x: 0, y: 0, w: 0.5, h: 0.5 })).toBe(0.25);
  });

  test('rectWithinBase / rectRelativeToBase round-trip', () => {
    const base = { x: 0.25, y: 0.1, w: 0.5, h: 0.4 };
    const rel = { x: 0.2, y: 0.5, w: 0.3, h: 0.25 };

    const full = rectWithinBase(rel, base);
    expect(full.x).toBeCloseTo(0.25 + 0.2 * 0.5);
    expect(full.y).toBeCloseTo(0.1 + 0.5 * 0.4);
    expect(full.w).toBeCloseTo(0.3 * 0.5);
    expect(full.h).toBeCloseTo(0.25 * 0.4);

    const back = rectRelativeToBase(full, base);
    expect(back.x).toBeCloseTo(rel.x);
    expect(back.y).toBeCloseTo(rel.y);
    expect(back.w).toBeCloseTo(rel.w);
    expect(back.h).toBeCloseTo(rel.h);

    // Identity base leaves rects untouched.
    expect(rectWithinBase(rel, { x: 0, y: 0, w: 1, h: 1 })).toEqual(rel);
  });

  test('rectWithinBase maps a crop-relative redact onto the full page', () => {
    // Crop: right half of the page. Redact: top half of the cropped view.
    const crop = { x: 0.5, y: 0, w: 0.5, h: 1 };
    const redactRel = { x: 0, y: 0, w: 1, h: 0.5 };
    expect(rectWithinBase(redactRel, crop)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });
});
