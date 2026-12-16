import { describe, expect, test } from 'vitest';
import { formatBytes, getFileBaseName, getPdfBaseName, sanitizeFileName } from '../formatters';

describe('formatBytes', () => {
  test('handles empty and invalid values', () => {
    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(-10)).toBe('0 KB');
    expect(formatBytes(Number.NaN)).toBe('0 KB');
  });

  test('formats bytes, kilobytes and megabytes', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024)).toBe('10 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});

describe('sanitizeFileName', () => {
  test('neutralises path separators and traversal segments', () => {
    const windowsTraversal = sanitizeFileName('..\\..\\evil.pdf');
    const posixTraversal = sanitizeFileName('../../evil.pdf');

    expect(windowsTraversal).not.toMatch(/[\\/]/);
    expect(posixTraversal).not.toMatch(/[\\/]/);
    expect(windowsTraversal).not.toContain('..');
    expect(posixTraversal).not.toContain('..');
  });

  test('removes control and Windows-illegal characters', () => {
    expect(sanitizeFileName('a\u0000b\u001fc<d>e:f"g|h?i*j.pdf')).toBe('abc_d_e_f_g_h_i_j.pdf');
  });

  test('removes invisible bidi/zero-width spoofing characters', () => {
    expect(sanitizeFileName('invoice\u202Etxt.exe.pdf')).toBe('invoicetxt.exe.pdf');
    expect(sanitizeFileName('a\u200bb\ufeffc.pdf')).toBe('abc.pdf');
  });

  test('falls back for empty values and escapes reserved device names', () => {
    expect(sanitizeFileName('   ')).toBe('document');
    expect(sanitizeFileName(null)).toBe('document');
    expect(sanitizeFileName('CON')).toBe('_CON');
    expect(sanitizeFileName('aux.pdf')).toBe('_aux.pdf');
  });

  test('keeps normal names unchanged', () => {
    expect(sanitizeFileName('Laporan Bulanan.pdf')).toBe('Laporan Bulanan.pdf');
    expect(sanitizeFileName('archive.tar.gz')).toBe('archive.tar.gz');
  });
});

describe('getPdfBaseName', () => {
  test('strips the pdf extension', () => {
    expect(getPdfBaseName('report.pdf')).toBe('report');
    expect(getPdfBaseName('report.PDF')).toBe('report');
  });

  test('falls back when empty', () => {
    expect(getPdfBaseName('')).toBe('document');
    expect(getPdfBaseName(null)).toBe('document');
    expect(getPdfBaseName('', 'fallback')).toBe('fallback');
  });
});

describe('getFileBaseName', () => {
  test('strips any extension', () => {
    expect(getFileBaseName('photo.jpeg')).toBe('photo');
    expect(getFileBaseName('archive.tar.gz')).toBe('archive.tar');
    expect(getFileBaseName('no-extension')).toBe('no-extension');
  });

  test('falls back when empty', () => {
    expect(getFileBaseName('')).toBe('document');
  });
});
