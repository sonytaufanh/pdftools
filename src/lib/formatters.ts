const CONTROL_CHARACTERS = /[\p{Cc}]/gu;
const INVISIBLE_SPOOFING_CHARACTERS = /[\u200b\u202a-\u202e\u2066-\u2069\ufeff]/g;
const PATH_SEPARATORS = /[\\/]+/g;
const WINDOWS_ILLEGAL_CHARACTERS = /[<>:"|?*]/g;
const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const MAX_FILE_NAME_LENGTH = 180;

export function sanitizeFileName(value?: string | null, fallback = 'document'): string {
  const raw = value == null ? '' : String(value);
  const cleaned = raw
    .replace(CONTROL_CHARACTERS, '')
    .replace(INVISIBLE_SPOOFING_CHARACTERS, '')
    .replace(PATH_SEPARATORS, '_')
    .replace(/\.\.+/g, '_')
    .replace(WINDOWS_ILLEGAL_CHARACTERS, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, MAX_FILE_NAME_LENGTH)
    .trim();

  if (!cleaned) return fallback;
  return RESERVED_WINDOWS_NAMES.test(cleaned) ? `_${cleaned}` : cleaned;
}

/**
 * Removes the final extension (if any) and returns a name that is safe to use
 * as a download name or as an entry inside a ZIP archive.
 */
export function getPdfBaseName(fileName?: string | null, fallback = 'document'): string {
  return sanitizeFileName((fileName || '').replace(/\.pdf$/i, ''), fallback);
}

export function getFileBaseName(fileName?: string | null, fallback = 'document'): string {
  return sanitizeFileName((fileName || '').replace(/\.[^.]+$/i, ''), fallback);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';

  const units = ['B', 'KB', 'MB', 'GB'];
  const unitIndex = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** unitIndex;
  return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}
