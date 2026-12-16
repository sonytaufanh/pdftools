export interface WatermarkAnchor {
  x: number;
  y: number;
}

/** Default inset from the page edge, as a fraction of the page size. */
const DEFAULT_MARGIN = 0.16;

/**
 * Anchor point for a watermark.
 *
 * `margin` is the distance from the relevant page edge as a fraction of the page
 * size (0.16 matches the historical fixed inset). For `center` it is ignored.
 */
export function getWatermarkAnchor(
  width: number,
  height: number,
  position = 'center',
  margin = DEFAULT_MARGIN
): WatermarkAnchor {
  const inset = Number.isFinite(margin) ? Math.min(0.45, Math.max(0, margin)) : DEFAULT_MARGIN;
  const insetX = width * inset;
  const insetY = height * inset;
  const [vertical, horizontal] = position === 'center' ? ['middle', 'center'] : position.split('-');

  const x = horizontal === 'left' ? insetX : horizontal === 'right' ? width - insetX : width / 2;
  // y is measured from the TOP (screen/canvas coordinates). The PDF path flips it.
  const y = vertical === 'top' ? insetY : vertical === 'bottom' ? height - insetY : height / 2;

  return { x, y };
}

export function rotatePoint(x: number, y: number, degreesValue: number): WatermarkAnchor {
  const radians = degreesValue * (Math.PI / 180);
  return {
    x: x * Math.cos(radians) - y * Math.sin(radians),
    y: x * Math.sin(radians) + y * Math.cos(radians)
  };
}

/**
 * Angle (degrees, canvas convention) used when the user picks "Otomatis":
 * horizontal on landscape pages, diagonal on portrait pages.
 */
export function getWatermarkTextAngle(width: number, height: number): number {
  return width > height ? 0 : -45;
}

export function getPdfWatermarkTextAngle(width: number, height: number): number {
  const canvasAngle = getWatermarkTextAngle(width, height);
  return canvasAngle === 0 ? 0 : Math.abs(canvasAngle);
}

/** True when the stored angle value means "let the page orientation decide". */
export function isAutoWatermarkAngle(angle: unknown): boolean {
  return angle === 'auto' || angle === null || angle === undefined || angle === '';
}

/**
 * Resolve the stored angle setting into a canvas angle.
 * The PDF path negates this value because its y axis points up.
 */
export function resolveWatermarkAngle(width: number, height: number, angle: unknown): number {
  if (isAutoWatermarkAngle(angle)) return getWatermarkTextAngle(width, height);
  const numericAngle = Number(angle);
  if (!Number.isFinite(numericAngle)) return getWatermarkTextAngle(width, height);
  return Math.min(180, Math.max(-180, numericAngle));
}
