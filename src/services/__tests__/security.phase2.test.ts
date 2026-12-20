import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  isSafeAttachmentMime,
  isSafeDataUrl,
} from '../../utils/sanitize';
import { ExcelService, sanitizeExcelCell } from '../excelService';
import type { Animal } from '../../types/animal';

describe('Phase 2 Security Regressions (XSS / Attachments / Excel)', () => {
  it('escapes HTML injection payloads in QR card fields (SEC-04)', () => {
    const payload = '<img src=x onerror="alert(1)">\'&';
    const escaped = escapeHtml(payload);
    expect(escaped).not.toContain('<');
    expect(escaped).not.toContain('>');
    expect(escaped).not.toContain('"');
    expect(escaped).toContain('&lt;img');
    expect(escaped).toContain('&#39;');
    expect(escaped).toContain('&amp;');
  });

  it('blocks SVG and HTML attachments while allowing safe image and PDF MIMEs (SEC-04)', () => {
    expect(isSafeAttachmentMime('image/svg+xml')).toBe(false);
    expect(isSafeAttachmentMime('text/html')).toBe(false);
    expect(isSafeAttachmentMime('application/javascript')).toBe(false);
    expect(isSafeAttachmentMime('image/jpeg')).toBe(true);
    expect(isSafeAttachmentMime('image/png')).toBe(true);
    expect(isSafeAttachmentMime('image/webp')).toBe(true);
    expect(isSafeAttachmentMime('application/pdf')).toBe(true);

    expect(isSafeDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeDataUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(isSafeDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isSafeDataUrl('javascript:alert(1)')).toBe(false);
  });

  it('neutralizes Excel/CSV formula injection while preserving numbers (SEC-11)', () => {
    expect(sanitizeExcelCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeExcelCell('+1+1')).toBe("'+1+1");
    expect(sanitizeExcelCell('-2*3')).toBe("'-2*3");
    expect(sanitizeExcelCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeExcelCell('  =1+1')).toBe("'  =1+1");
    expect(sanitizeExcelCell(452.5)).toBe(452.5);
    expect(sanitizeExcelCell(true)).toBe(true);
    expect(sanitizeExcelCell('Holstein')).toBe('Holstein');
  });

  it('generates and exports valid .xlsx blobs with read-excel-file/write-excel-file and parses CSV safely (SEC-11)', async () => {
    const templateBlob = await ExcelService.generateTemplate();
    expect(templateBlob.size).toBeGreaterThan(500);
    expect(templateBlob.type).toContain('spreadsheetml.sheet');

    const animals: Animal[] = [
      {
        id: 'anm-1',
        earTagCode: 'HLP-900',
        name: '=HYPERLINK("http://evil")',
        species: 'bovine',
        gender: 'female',
        birthDate: '2024-01-10',
        currentWeightKg: 480,
        currentStage: 'adult',
        purpose: 'milk',
        breedComposition: [{ breedId: 'holstein', breedName: 'Holstein', percentage: 100 }],
        farmId: 'farm-1',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
        version: 1,
      },
    ];
    const exportBlob = await ExcelService.exportAnimalsToExcel(animals);
    expect(exportBlob.size).toBeGreaterThan(500);

    const csvFile = new File(
      [
        'Chapeta,Nombre,Chip,Especie,Sexo,Fecha,Peso,Etapa,Proposito,Raza\n' +
          'V-777,Lucero,,bovine,female,2024-03-01,420,adult,milk,Jersey',
      ],
      'ganado.csv',
      { type: 'text/csv' }
    );
    const parsed = await ExcelService.parseSpreadsheet(csvFile, 'farm-1');
    expect(parsed).toHaveLength(1);
    expect(parsed[0].earTagCode).toBe('V-777');
    expect(parsed[0].currentWeightKg).toBe(420);
    expect(parsed[0].isValid).toBe(true);
  });
});
