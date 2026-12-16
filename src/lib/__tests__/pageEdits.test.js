import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  applyEditsToCanvas,
  applyEditsToPdfPage,
  getPageEditsSignature,
  hasPageEdits,
  removeRedactRect
} from '../pageEdits';

function createMockContext() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: ''
  };
}

function createMockPdfPage(mediaBox = { x: 0, y: 0, width: 600, height: 800 }) {
  const page = {
    cropBox: { ...mediaBox },
    getMediaBox: () => mediaBox,
    getCropBox: () => page.cropBox,
    setCropBox: vi.fn((x, y, width, height) => {
      page.cropBox = { x, y, width, height };
    }),
    drawRectangle: vi.fn()
  };
  return page;
}

const rgb = (red, green, blue) => ({ red, green, blue });

describe('pageEdits', () => {
  let context;

  beforeEach(() => {
    context = createMockContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context);
  });

  test('hasPageEdits detects crop and redaction presence', () => {
    expect(hasPageEdits(null)).toBe(false);
    expect(hasPageEdits({})).toBe(false);
    expect(hasPageEdits({ redactRects: [] })).toBe(false);
    expect(hasPageEdits({ redactRects: [{ x: 0, y: 0, w: 0.1, h: 0.1 }] })).toBe(true);
    expect(hasPageEdits({ cropRect: { x: 0, y: 0, w: 0.5, h: 0.5 } })).toBe(true);
  });

  test('applyEditsToPdfPage draws white boxes for redactions', () => {
    const page = createMockPdfPage();
    applyEditsToPdfPage(page, { redactRects: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] }, rgb);

    expect(page.drawRectangle).toHaveBeenCalledTimes(1);
    const options = page.drawRectangle.mock.calls[0][0];
    expect(options).toMatchObject({
      x: 0,
      y: 400,
      width: 300,
      height: 400,
      color: { red: 1, green: 1, blue: 1 }
    });
    expect(page.setCropBox).not.toHaveBeenCalled();
  });

  test('applyEditsToPdfPage sets the crop box', () => {
    const page = createMockPdfPage();
    applyEditsToPdfPage(page, { cropRect: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 } }, rgb);

    const [x, y, width, height] = page.setCropBox.mock.calls[0];
    expect(x).toBeCloseTo(60, 6);
    expect(y).toBeCloseTo(240, 6);
    expect(width).toBeCloseTo(300, 6);
    expect(height).toBeCloseTo(400, 6);
  });

  test('applyEditsToPdfPage intersects crop with the existing crop box', () => {
    const page = createMockPdfPage();
    page.cropBox = { x: 100, y: 100, width: 200, height: 200 };
    applyEditsToPdfPage(page, { cropRect: { x: 0, y: 0, w: 1, h: 1 } }, rgb);

    // Full-page crop intersects to the current crop box; nothing shrinks.
    expect(page.setCropBox).toHaveBeenCalledWith(100, 100, 200, 200);
  });

  test('applyEditsToPdfPage is a no-op without edits', () => {
    const page = createMockPdfPage();
    applyEditsToPdfPage(page, null, rgb);
    expect(page.drawRectangle).not.toHaveBeenCalled();
    expect(page.setCropBox).not.toHaveBeenCalled();
  });

  test('applyEditsToCanvas fills redaction rects', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 400;

    const result = applyEditsToCanvas(canvas, { redactRects: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] }, 0);

    expect(result).toBe(canvas);
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 100, 200);
  });

  test('applyEditsToCanvas returns a cropped canvas', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 400;

    const result = applyEditsToCanvas(canvas, { cropRect: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } }, 0);

    expect(result).not.toBe(canvas);
    expect(result.width).toBe(100);
    expect(result.height).toBe(200);
    expect(context.drawImage).toHaveBeenCalledWith(canvas, 100, 200, 100, 200, 0, 0, 100, 200);
  });

  test('applyEditsToCanvas leaves an untouched canvas alone', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 400;

    expect(applyEditsToCanvas(canvas, null, 0)).toBe(canvas);
    expect(applyEditsToCanvas(canvas, { redactRects: [] }, 0)).toBe(canvas);
    expect(context.fillRect).not.toHaveBeenCalled();
  });

  test('removeRedactRect removes only the targeted rect', () => {
    const a = { x: 0, y: 0, w: 0.1, h: 0.1 };
    const b = { x: 0.5, y: 0.5, w: 0.2, h: 0.2 };
    const edits = { redactRects: [a, b] };

    expect(removeRedactRect(edits, 0)).toEqual([b]);
    expect(removeRedactRect(edits, 1)).toEqual([a]);
    expect(edits.redactRects).toEqual([a, b]); // not mutated
    expect(removeRedactRect(edits, 5)).toEqual([a, b]); // out of range
    expect(removeRedactRect(null, 0)).toEqual([]);
  });

  test('getPageEditsSignature changes when edits change', () => {
    const base = { redactRects: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }] };
    const withCrop = { ...base, cropRect: { x: 0, y: 0, w: 0.5, h: 0.5 } };

    expect(getPageEditsSignature(base)).not.toBe(getPageEditsSignature(withCrop));
    expect(getPageEditsSignature(base)).toBe(
      getPageEditsSignature({ redactRects: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }] })
    );
  });
});
