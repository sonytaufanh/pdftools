import { useEffect, useRef, useState } from 'react';
import { Scissors, X } from 'lucide-react';
import {
  clampRect,
  isDegenerateRect,
  rectFromDisplay,
  rectFromPoints,
  rectRelativeToBase,
  rectToDisplay,
  rectToPixels,
  rectWithinBase
} from '../lib/pageGeometry';

/**
 * Crop / redact region editor rendered on top of the preview image.
 *
 * The editor operates in DISPLAY space (page after rotation, already cropped).
 * Rects handed to the parent are converted back to unrotated FULL-PAGE space,
 * which is the canonical storage space for every edit.
 */
export default function PageRegionEditor({
  imageUrl,
  rotation,
  existingRects,
  cropRect = null,
  onApply,
  onRemoveRedact = null,
  onRemoveCrop = null
}) {
  const frameRef = useRef(null);
  const [draftRect, setDraftRect] = useState(null);
  const [dragStart, setDragStart] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  const imageRotation = ((rotation % 360) + 360) % 360;
  // The preview image shows only the cropped area, so drag coordinates are
  // relative to it. `cropRect` maps them back to the full page.
  const cropDisplayBase = rectToDisplay(cropRect ?? { x: 0, y: 0, w: 1, h: 1 }, imageRotation);

  useEffect(() => {
    setDraftRect(null);
    setDragStart(null);
    setIsEditing(false);
  }, [imageUrl]);

  function getNormalizedPoint(event) {
    const frame = frameRef.current;
    if (!frame) return null;
    const bounds = frame.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    return {
      x: Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)),
      y: Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height))
    };
  }

  function handlePointerDown(event) {
    if (!isEditing) return;
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const point = getNormalizedPoint(event);
    if (!point) return;
    setDragStart(point);
    setDraftRect({ x: point.x, y: point.y, w: 0, h: 0 });
  }

  function handlePointerMove(event) {
    if (!dragStart) return;
    const point = getNormalizedPoint(event);
    if (!point) return;
    setDraftRect(clampRect(rectFromPoints(dragStart.x, dragStart.y, point.x, point.y)));
  }

  function finishDraft() {
    if (!dragStart) return;
    setDragStart(null);
    setDraftRect(current => {
      if (!current || isDegenerateRect(current)) return null;
      return current;
    });
  }

  function commitDraft(mode) {
    if (!draftRect || isDegenerateRect(draftRect)) return;
    // draft (crop-relative display) → full display → unrotated full-page space
    const inFullDisplay = rectWithinBase(draftRect, cropDisplayBase);
    onApply(rectFromDisplay(inFullDisplay, imageRotation), mode);
    setDraftRect(null);
    setIsEditing(false);
  }

  // Existing rects are stored full-page; show them relative to the crop area.
  // Keep the original redact index so a rect can be removed individually.
  const displayedExisting = (existingRects ?? [])
    .map((rect, index) => ({ rect, index }))
    .map(({ rect, index }) => ({
      rect: rectRelativeToBase(rectToDisplay(rect, imageRotation), cropDisplayBase),
      index
    }))
    .filter(({ rect }) => rect.w > 0 && rect.h > 0);

  const hasExistingEdits = displayedExisting.length > 0 || Boolean(cropRect);
  return (
    <>
      <button
        type="button"
        className={`toast-close page-preview-tool region-edit-toggle${isEditing ? ' active' : ''}`}
        onClick={() => setIsEditing(value => !value)}
        aria-pressed={isEditing}
        aria-label="Mode seleksi area"
        title="Seleksi area (crop / timpa)"
      >
        <Scissors size={16} />
      </button>

      {isEditing && (
        <div
          ref={frameRef}
          className="region-editor-overlay"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDraft}
          onPointerLeave={finishDraft}
        >
          {displayedExisting.map(({ rect, index }) => {
            const style = rectToPixels(rect, 100, 100);
            const removable = typeof onRemoveRedact === 'function';
            return (
              <div
                key={index}
                className="region-rect existing"
                style={{
                  left: `${style.left}%`,
                  top: `${style.top}%`,
                  width: `${style.width}%`,
                  height: `${style.height}%`
                }}
              >
                {removable && (
                  <button
                    type="button"
                    className="region-rect-remove"
                    onPointerDown={event => event.stopPropagation()}
                    onClick={event => {
                      event.stopPropagation();
                      onRemoveRedact(index);
                    }}
                    aria-label="Hapus area timpa ini"
                    title="Hapus area timpa"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}

          {cropRect && onRemoveCrop && (
            <div
              className="region-rect crop-outline"
              style={(() => {
                const style = rectToPixels({ x: 0, y: 0, w: 1, h: 1 }, 100, 100);
                return {
                  left: `${style.left}%`,
                  top: `${style.top}%`,
                  width: `${style.width}%`,
                  height: `${style.height}%`
                };
              })()}
            >
              <button
                type="button"
                className="region-rect-remove"
                onPointerDown={event => event.stopPropagation()}
                onClick={event => {
                  event.stopPropagation();
                  onRemoveCrop();
                }}
                aria-label="Hapus crop"
                title="Hapus crop"
              >
                <X size={11} />
              </button>
            </div>
          )}

          {draftRect &&
            (() => {
              const style = rectToPixels(draftRect, 100, 100);
              return (
                <div
                  className="region-rect draft"
                  style={{
                    left: `${style.left}%`,
                    top: `${style.top}%`,
                    width: `${style.width}%`,
                    height: `${style.height}%`
                  }}
                />
              );
            })()}
        </div>
      )}

      {isEditing && (
        <div className="region-editor-actions">
          <button
            type="button"
            className="confirm-button secondary"
            disabled={!draftRect || isDegenerateRect(draftRect)}
            onClick={() => commitDraft('redact')}
          >
            Timpa Putih
          </button>
          <button
            type="button"
            className="confirm-button primary"
            disabled={!draftRect || isDegenerateRect(draftRect)}
            onClick={() => commitDraft('crop')}
          >
            Jadikan Crop
          </button>
          {draftRect && !isDegenerateRect(draftRect) && (
            <span className="region-editor-hint">
              {Math.round(draftRect.w * 100)}% × {Math.round(draftRect.h * 100)}%
            </span>
          )}
          {!draftRect && hasExistingEdits && (
            <span className="region-editor-hint">Klik &times; pada kotak untuk menghapusnya</span>
          )}
        </div>
      )}
    </>
  );
}
