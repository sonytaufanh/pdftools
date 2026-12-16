import { describe, expect, test } from 'vitest';
import {
  getPdfWatermarkTextAngle,
  getWatermarkAnchor,
  getWatermarkTextAngle,
  isAutoWatermarkAngle,
  resolveWatermarkAngle,
  rotatePoint
} from '../watermark';

describe('getWatermarkAnchor', () => {
  const width = 1000;
  const height = 500;

  test('uses screen coordinates with y measured from the top', () => {
    // "top" must be a small y (near the top), not near the bottom.
    expect(getWatermarkAnchor(width, height, 'top').y).toBe(height * 0.16);
    // "bottom" must be a large y (near the bottom).
    expect(getWatermarkAnchor(width, height, 'bottom').y).toBe(height - height * 0.16);
    expect(getWatermarkAnchor(width, height, 'center').y).toBe(height / 2);
  });

  test('places left, right and center horizontally', () => {
    expect(getWatermarkAnchor(width, height, 'top-left').x).toBe(width * 0.16);
    expect(getWatermarkAnchor(width, height, 'top-right').x).toBe(width - width * 0.16);
    expect(getWatermarkAnchor(width, height, 'top').x).toBe(width / 2);
  });

  test('supports all four corners', () => {
    const topLeft = getWatermarkAnchor(width, height, 'top-left');
    const bottomRight = getWatermarkAnchor(width, height, 'bottom-right');

    expect(topLeft.x).toBeLessThan(bottomRight.x);
    expect(topLeft.y).toBeLessThan(bottomRight.y);
  });
});

describe('rotatePoint', () => {
  test('rotates a point around the origin', () => {
    const rotated = rotatePoint(1, 0, 90);
    expect(rotated.x).toBeCloseTo(0);
    expect(rotated.y).toBeCloseTo(1);
  });
});

describe('watermark text angle', () => {
  test('is diagonal for portrait pages and flat for landscape', () => {
    expect(getWatermarkTextAngle(400, 800)).toBe(-45);
    expect(getWatermarkTextAngle(800, 400)).toBe(0);
  });

  test('converts to a positive PDF angle', () => {
    expect(getPdfWatermarkTextAngle(400, 800)).toBe(45);
    expect(getPdfWatermarkTextAngle(800, 400)).toBe(0);
  });

  test('honours an explicit angle, and auto keeps the orientation rule', () => {
    expect(isAutoWatermarkAngle('auto')).toBe(true);
    expect(isAutoWatermarkAngle(null)).toBe(true);
    expect(isAutoWatermarkAngle(0)).toBe(false);

    expect(resolveWatermarkAngle(400, 800, 'auto')).toBe(-45);
    expect(resolveWatermarkAngle(800, 400, 'auto')).toBe(0);
    expect(resolveWatermarkAngle(800, 400, -30)).toBe(-30);
    expect(resolveWatermarkAngle(800, 400, 45)).toBe(45);
    expect(resolveWatermarkAngle(800, 400, 'nonsense')).toBe(0);
    // Clamped to a sane range.
    expect(resolveWatermarkAngle(800, 400, 999)).toBe(180);
    expect(resolveWatermarkAngle(800, 400, -999)).toBe(-180);
  });
});

describe('getWatermarkAnchor margin', () => {
  const width = 1000;
  const height = 500;

  test('margin controls the distance from the edge', () => {
    expect(getWatermarkAnchor(width, height, 'top-left', 0.05)).toEqual({
      x: 50,
      y: 25
    });
    expect(getWatermarkAnchor(width, height, 'bottom-right', 0.1)).toEqual({
      x: 900,
      y: 450
    });
    // Center ignores the margin.
    expect(getWatermarkAnchor(width, height, 'center', 0.4)).toEqual({
      x: 500,
      y: 250
    });
  });

  test('margin is clamped to a usable range', () => {
    expect(getWatermarkAnchor(width, height, 'top-left', 9).x).toBe(width * 0.45);
    expect(getWatermarkAnchor(width, height, 'top-left', -9).x).toBe(0);
  });
});
