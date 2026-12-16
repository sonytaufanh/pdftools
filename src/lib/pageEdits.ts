/**
 * Applies crop / redact edits to exported pages.
 *
 * Rect coordinates are normalized (0–1), origin top-left, relative to the
 * UNROTATED source page. Two render paths must both honour them:
 *   - pdf-lib vector path (content stream untouched, we draw + crop)
 *   - canvas raster path (we paint, then crop the pixels)
 */
import { intersectPdfBox, normRectToPdfBox, rectToDisplay, rectToPixels } from './pageGeometry';
import type { NormRect, PdfBox } from './pageGeometry';

export interface PageEdits {
  redactRects?: NormRect[];
  cropRect?: NormRect | null;
}

interface LegacyPdfPage {
  getMediaBox(): PdfBox;
  getCropBox(): PdfBox;
  setCropBox(x: number, y: number, width: number, height: number): void;
  drawRectangle(options: {
    x: number;
    y: number;
    width: number;
    height: number;
    color: { red: number; green: number; blue: number } | unknown;
    opacity?: number;
    borderWidth?: number;
  }): void;
}

interface PdfRgbFactory {
  (red: number, green: number, blue: number): unknown;
}

export function hasPageEdits(edits: PageEdits | null | undefined): boolean {
  if (!edits) return false;
  return Boolean(edits.cropRect) || (edits.redactRects?.length ?? 0) > 0;
}

function roundCoord(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Remove one redact rect by index; returns the same array when out of range. */
export function removeRedactRect(edits: PageEdits | null | undefined, index: number): NormRect[] {
  const rects = edits?.redactRects ?? [];
  if (index < 0 || index >= rects.length) return rects;
  return rects.filter((_, i) => i !== index);
}

/** Stable signature for crop/redact state, used to invalidate cached previews. */
export function getPageEditsSignature(edits: PageEdits | null | undefined): string {
  if (!hasPageEdits(edits)) return 'none';
  const crop = edits?.cropRect
    ? `crop:${roundCoord(edits.cropRect.x)},${roundCoord(edits.cropRect.y)},${roundCoord(edits.cropRect.w)},${roundCoord(edits.cropRect.h)}`
    : '';
  const redact = (edits?.redactRects ?? [])
    .map(
      rect =>
        `r:${roundCoord(rect.x)},${roundCoord(rect.y)},${roundCoord(rect.w)},${roundCoord(rect.h)}`
    )
    .join(';');
  return `${crop}|${redact}`;
}

/**
 * Draw opaque white rectangles and shrink the crop box on a pdf-lib page.
 * Drawing is done in the page's media-box space, which is unaffected by the
 * page's /Rotate value, so normalized unrotated coordinates map directly.
 */
export function applyEditsToPdfPage(
  page: LegacyPdfPage,
  edits: PageEdits | null | undefined,
  rgb: PdfRgbFactory
): void {
  if (!hasPageEdits(edits)) return;

  const mediaBox = page.getMediaBox();
  const white = rgb(1, 1, 1);

  (edits?.redactRects ?? []).forEach(rect => {
    const box = normRectToPdfBox(rect, mediaBox);
    if (!box) return;
    page.drawRectangle({
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      color: white,
      opacity: 1,
      borderWidth: 0
    });
  });

  if (edits?.cropRect) {
    const cropBox = normRectToPdfBox(edits.cropRect, mediaBox);
    if (cropBox) {
      const current = page.getCropBox();
      const next = intersectPdfBox(cropBox, current) ?? cropBox;
      if (next.width > 0 && next.height > 0) {
        page.setCropBox(next.x, next.y, next.width, next.height);
      }
    }
  }
}

/**
 * Paint redactions onto a rendered canvas and crop it, honouring the display
 * (already-rotated) orientation of the pixels.
 */
export function applyEditsToCanvas(
  canvas: HTMLCanvasElement,
  edits: PageEdits | null | undefined,
  displayRotation: number
): HTMLCanvasElement {
  if (!hasPageEdits(edits)) return canvas;

  const context = canvas.getContext('2d');
  if (!context) return canvas;

  (edits?.redactRects ?? []).forEach(rect => {
    const displayRect = rectToDisplay(rect, displayRotation);
    const px = rectToPixels(displayRect, canvas.width, canvas.height);
    context.save();
    context.fillStyle = '#ffffff';
    context.fillRect(px.left, px.top, px.width, px.height);
    context.restore();
  });

  if (!edits?.cropRect) return canvas;

  const displayCrop = rectToDisplay(edits.cropRect, displayRotation);
  const px = rectToPixels(displayCrop, canvas.width, canvas.height);
  const sourceX = Math.max(0, Math.round(px.left));
  const sourceY = Math.max(0, Math.round(px.top));
  const sourceWidth = Math.min(canvas.width - sourceX, Math.round(px.width));
  const sourceHeight = Math.min(canvas.height - sourceY, Math.round(px.height));

  if (sourceWidth <= 0 || sourceHeight <= 0) return canvas;
  if (sourceWidth === canvas.width && sourceHeight === canvas.height) return canvas;

  const cropped = document.createElement('canvas');
  cropped.width = sourceWidth;
  cropped.height = sourceHeight;
  const croppedContext = cropped.getContext('2d');
  if (!croppedContext) return canvas;

  croppedContext.drawImage(
    canvas,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    sourceWidth,
    sourceHeight
  );

  canvas.width = 0;
  canvas.height = 0;
  return cropped;
}
