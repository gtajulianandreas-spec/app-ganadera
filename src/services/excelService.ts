import type { Row } from 'write-excel-file/browser';
import type { Animal, LifeStage, Gender, Species, AnimalPurpose, Pasture } from '../types/animal';
import { isBulkTankMilking, type MilkingRecord, type WeightRecord, type HealthRecord } from '../types/production';
import type { FinancialRecord } from '../types/finance';
import { computeWeightMetrics } from './productionAnalytics';
import { db } from '../db';
import {
  isWriteBlockedByLicense,
  ReadOnlyLicenseError,
  triggerReadOnlyReminder,
} from './billingService';
import { syncEngine } from '../sync/engine';
import { generateId } from '../utils/id';

const loadReadExcel = () => import('read-excel-file/browser');
const loadWriteExcel = () => import('write-excel-file/browser');

export const MAX_SPREADSHEET_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_SPREADSHEET_ROWS = 10_000;

/**
 * Neutralizes Excel / CSV Formula Injection (DDE / CWE-1236) on text cells.
 * Preserves numeric and boolean primitives as typed spreadsheet values.
 */
export function sanitizeExcelCell(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  const str = String(value);
  if (/^\s*[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length === 0) return [];
  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  return lines.slice(0, MAX_SPREADSHEET_ROWS + 1).map(l => parseCsvLine(l, delimiter));
}

async function readSpreadsheetRows(file: File): Promise<unknown[][]> {
  if (file.size > MAX_SPREADSHEET_BYTES) {
    throw new Error('El archivo supera el límite máximo permitido de 10 MB.');
  }
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    return parseCsvRows(text);
  }
  const { readSheet } = await loadReadExcel();
  const rows = await readSheet(file);
  if (rows.length > MAX_SPREADSHEET_ROWS + 1) {
    throw new Error(`El archivo supera el límite máximo de ${MAX_SPREADSHEET_ROWS} filas.`);
  }
  return rows as unknown[][];
}

async function buildXlsxBlob(
  sheetName: string,
  headers: string[],
  rows: unknown[][],
  columnWidths?: number[]
): Promise<Blob> {
  const { default: writeXlsxFile } = await loadWriteExcel();
  const data: Row[] = [
    headers.map(h => sanitizeExcelCell(h)),
    ...rows.map(r => r.map(cell => sanitizeExcelCell(cell))),
  ];
  const columns = columnWidths?.map(width => ({ width }));
  return writeXlsxFile(data, {
    sheet: sheetName.slice(0, 31),
    ...(columns ? { columns } : {}),
  }).toBlob();
}

export interface ImportPreviewRow {
  earTagCode: string;
  name?: string;
  electronicId?: string;
  species: Species;
  gender: Gender;
  birthDate: string;
  currentWeightKg?: number;
  currentStage: LifeStage;
  purpose: AnimalPurpose;
  breedName: string;
  isValid: boolean;
  errors: string[];
}

export function parseExcelDate(raw: unknown): string {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().split('T')[0];
  }
  if (typeof raw === 'number') {
    // Número de serie Excel (días desde 1899-12-30)
    const date = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return !isNaN(date.getTime()) ? date.toISOString().split('T')[0] : '2022-01-01';
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const num = Number(trimmed);
    if (!isNaN(num) && num > 10000 && num < 60000) {
      const date = new Date(Math.round((num - 25569) * 86400 * 1000));
      if (!isNaN(date.getTime())) return date.toISOString().split('T')[0];
    }
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }
  }
  return '2022-01-01';
}

export class ExcelService {
  // Generate a starter template Excel file for farmers
  public static async generateTemplate(): Promise<Blob> {
    const headers = [
      'Chapeta / Codigo (Obligatorio)',
      'Nombre',
      'Chip / RFID',
      'Especie (bovine/buffalo/equine/porcine/ovine)',
      'Sexo (female/male/castrated)',
      'Fecha Nacimiento (AAAA-MM-DD)',
      'Peso Actual (Kg)',
      'Etapa (calf/weaned/juvenile/adult)',
      'Proposito (milk/beef/dual_purpose/breeding)',
      'Raza Principal',
    ];

    const sampleRows = [
      ['HLP-501', 'Estrella', '982000412891501', 'bovine', 'female', '2022-04-10', 510, 'adult', 'milk', 'Holstein'],
      ['HLP-502', 'Gitano', '982000412891502', 'bovine', 'male', '2021-08-15', 750, 'adult', 'breeding', 'Brahman'],
      ['HLP-503', 'Novillo 503', '', 'bovine', 'castrated', '2025-01-20', 390, 'juvenile', 'beef', 'Angus Cross'],
      ['HLP-504', 'Princesa', '', 'bovine', 'female', '2023-02-12', 460, 'adult', 'dual_purpose', 'Girolando'],
    ];

    return buildXlsxBlob(
      'Plantilla Ganado',
      headers,
      sampleRows,
      [25, 18, 20, 22, 18, 25, 16, 18, 24, 20]
    );
  }

  // Parse uploaded Excel or CSV file
  public static async parseSpreadsheet(file: File, farmId?: string): Promise<ImportPreviewRow[]> {
    const rawData = await readSpreadsheetRows(file);
    if (rawData.length < 2) return [];

    const allAnimals = await db.animals.toArray();
    const farmAnimals = farmId && farmId !== 'all'
      ? allAnimals.filter(a => a.farmId === farmId)
      : allAnimals;

    const existingTags = new Set(farmAnimals.map(a => a.earTagCode.toLowerCase()));
    const existingRfids = new Set(
      allAnimals.filter(a => a.electronicId).map(a => a.electronicId!.toLowerCase())
    );

    const previewRows: ImportPreviewRow[] = [];

    // Skip header row
    for (let i = 1; i < rawData.length; i++) {
      const row = rawData[i];
      if (!row || row.length === 0 || !row[0]) continue;

      const earTagCode = String(row[0] || '').trim();
      const name = row[1] ? String(row[1]).trim() : undefined;
      const electronicId = row[2] ? String(row[2]).trim() : undefined;
      const speciesRaw = String(row[3] || 'bovine').toLowerCase().trim();
      const genderRaw = String(row[4] || 'female').toLowerCase().trim();
      const birthDateRaw = row[5];
      const weightRaw = row[6] !== null && row[6] !== undefined && row[6] !== '' ? Number(row[6]) : undefined;
      const stageRaw = String(row[7] || 'adult').toLowerCase().trim();
      const purposeRaw = String(row[8] || 'dual_purpose').toLowerCase().trim();
      const breedName = row[9] ? String(row[9]).trim() : 'Mestizo';

      const errors: string[] = [];

      if (!earTagCode) {
        errors.push('El chapeta o código es obligatorio.');
      } else if (existingTags.has(earTagCode.toLowerCase())) {
        errors.push(`El chapeta ${earTagCode} ya existe en esta finca.`);
      }

      if (electronicId && existingRfids.has(electronicId.toLowerCase())) {
        errors.push(`El chip RFID ${electronicId} ya está registrado en la base de datos.`);
      }

      // Map gender
      let gender: Gender = 'female';
      if (genderRaw.includes('macho') || genderRaw.includes('male') || genderRaw === 'm') gender = 'male';
      else if (genderRaw.includes('castrad') || genderRaw.includes('buey') || genderRaw === 'c') gender = 'castrated';

      // Map species
      let species: Species = 'bovine';
      if (speciesRaw.includes('bufal') || speciesRaw.includes('buffalo')) species = 'buffalo';
      else if (speciesRaw.includes('equin') || speciesRaw.includes('caball')) species = 'equine';
      else if (speciesRaw.includes('cerd') || speciesRaw.includes('porcin')) species = 'porcine';
      else if (speciesRaw.includes('oveja') || speciesRaw.includes('ovin')) species = 'ovine';
      else if (speciesRaw.includes('cabra') || speciesRaw.includes('caprin')) species = 'caprine';

      // Map stage
      let currentStage: LifeStage = 'adult';
      if (stageRaw.includes('terner') || stageRaw.includes('calf')) currentStage = 'calf';
      else if (stageRaw.includes('destet') || stageRaw.includes('wean')) currentStage = 'weaned';
      else if (stageRaw.includes('levant') || stageRaw.includes('juvenil') || stageRaw.includes('novill')) currentStage = 'juvenile';

      // Map purpose
      let purpose: AnimalPurpose = 'dual_purpose';
      if (purposeRaw.includes('leche') || purposeRaw.includes('milk')) purpose = 'milk';
      else if (purposeRaw.includes('carne') || purposeRaw.includes('ceba') || purposeRaw.includes('beef')) purpose = 'beef';
      else if (purposeRaw.includes('reprod') || purposeRaw.includes('cria') || purposeRaw.includes('breed')) purpose = 'breeding';

      // Parse birth date using resilient serial + ISO converter
      const birthDate = parseExcelDate(birthDateRaw);

      previewRows.push({
        earTagCode,
        name,
        electronicId,
        species,
        gender,
        birthDate,
        currentWeightKg: weightRaw,
        currentStage,
        purpose,
        breedName,
        isValid: errors.length === 0,
        errors,
      });
    }

    return previewRows;
  }

  // Commit verified rows into Dexie database
  public static async commitImport(rows: ImportPreviewRow[], farmId: string = 'default_farm', lotId?: string) {
    if (isWriteBlockedByLicense()) {
      triggerReadOnlyReminder();
      throw new ReadOnlyLicenseError();
    }
    const validRows = rows.filter(r => r.isValid);
    if (validRows.length === 0) return 0;

    const animals: Animal[] = validRows.map(r => ({
      id: generateId('anm'),
      earTagCode: r.earTagCode,
      electronicId: r.electronicId,
      name: r.name || `Animal ${r.earTagCode}`,
      species: r.species,
      gender: r.gender,
      birthDate: r.birthDate,
      currentWeightKg: r.currentWeightKg,
      currentStage: r.currentStage,
      purpose: r.purpose,
      breedComposition: [{ breedId: 'custom', breedName: r.breedName, percentage: 100 }],
      farmId,
      lotId,
      status: 'active',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
    }));

    await db.animals.bulkPut(animals);

    // Queue all imported animals in a single outbox transaction
    await syncEngine.bulkQueueActions(
      animals.map(a => ({
        entityType: 'animal' as const,
        actionType: 'create' as const,
        entityId: a.id,
        payload: a,
      }))
    );

    return animals.length;
  }

  // Export current animal database to Excel
  public static async exportAnimalsToExcel(animals: Animal[]): Promise<Blob> {
    const headers = [
      'Chapeta / Código',
      'Nombre',
      'Chip / RFID',
      'Especie',
      'Sexo',
      'Fecha Nacimiento',
      'Peso Actual (Kg)',
      'Etapa',
      'Propósito',
      'Raza',
      'Estado',
      'Notas',
    ];
    const rows = animals.map(a => [
      a.earTagCode,
      a.name || '',
      a.electronicId || '',
      a.species,
      a.gender,
      a.birthDate,
      a.currentWeightKg ?? '',
      a.currentStage,
      a.purpose,
      a.breedComposition.map(b => `${b.percentage}% ${b.breedName}`).join(', '),
      a.status,
      a.notes || '',
    ]);
    return buildXlsxBlob('Inventario Ganado', headers, rows);
  }

  public static async downloadExcelSheet(
    rows: Array<Record<string, unknown>>,
    sheetName: string,
    fileName: string
  ): Promise<void> {
    const headers = rows.length > 0 ? Object.keys(rows[0]) : ['Datos'];
    const matrix = rows.map(r => headers.map(h => r[h]));
    const blob = await buildXlsxBlob(sheetName, headers, matrix);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  public static async exportMilkRecordsToExcel(
    records: MilkingRecord[],
    animalMap: Map<string, Animal>
  ): Promise<void> {
    const rows = records.map(r => {
      const isTank = isBulkTankMilking(r);
      const a = isTank ? undefined : animalMap.get(r.animalId);
      const discarded = r.discardedLiters || 0;
      return {
        Fecha: r.date,
        Tipo: isTank ? 'Tanque general' : 'Por vaca',
        Turno: r.shift === 'AM' ? 'Mañana' : r.shift === 'NOON' ? 'Mediodía' : 'Tarde',
        Chapeta: isTank ? 'TANQUE GENERAL' : (a?.earTagCode || r.animalId),
        Nombre: isTank ? 'Pesaje general del hato' : (a?.name || ''),
        'Vacas ordeñadas': isTank ? (r.milkedCowsCount ?? '') : '',
        'Litros totales': r.liters,
        'Leche descartada (L)': discarded,
        'Comercializable (L)': Number(Math.max(0, r.liters - discarded).toFixed(2)),
        'Grasa (%)': r.fatPercentage ?? '',
        'Proteína (%)': r.proteinPercentage ?? '',
        'RCS (x1000)': r.somaticCellCount ?? '',
        Muestra: r.sampleOrigin === 'tanque' || isTank ? 'Tanque' : 'Individual',
      };
    });
    await this.downloadExcelSheet(
      rows,
      'Ordeño',
      `Ordeno_${new Date().toISOString().split('T')[0]}.xlsx`
    );
  }

  public static async exportWeightRecordsToExcel(
    records: WeightRecord[],
    animalMap: Map<string, Animal>
  ): Promise<void> {
    const rows = records.map(r => {
      const a = animalMap.get(r.animalId);
      return {
        Fecha: r.date,
        Chapeta: a?.earTagCode || r.animalId,
        Nombre: a?.name || '',
        'Peso (kg)': r.weightKg,
        'GDP (kg/día)': r.averageDailyGainKg ?? '',
        Hito: r.milestone || 'Periódico',
        'Condición Corporal': r.bodyConditionScore ?? '',
        Evaluador: r.evaluatorName || '',
      };
    });
    await this.downloadExcelSheet(
      rows,
      'Pesajes',
      `Pesajes_${new Date().toISOString().split('T')[0]}.xlsx`
    );
  }

  public static async exportHealthRecordsToExcel(
    records: HealthRecord[],
    animalMap: Map<string, Animal>
  ): Promise<void> {
    const rows = records.map(r => {
      const a = animalMap.get(r.animalId);
      const qList = [
        r.affectedQuarters?.leftFront && 'AI',
        r.affectedQuarters?.rightFront && 'AD',
        r.affectedQuarters?.leftRear && 'PI',
        r.affectedQuarters?.rightRear && 'PD',
      ].filter(Boolean);
      const doseText = r.doseAmount
        ? `${r.doseAmount} ${r.doseUnit || 'ml'}`
        : r.doseMl
        ? `${r.doseMl} ml`
        : '';
      return {
        Fecha: r.date,
        Chapeta: a?.earTagCode || r.animalId,
        Nombre: a?.name || '',
        Tipo: r.type,
        Producto: r.treatmentName,
        Dosis: doseText,
        Cuartos: qList.join(', '),
        'Retiro leche hasta': r.safeMilkDate || 'Libre',
        'Retiro carne hasta': r.safeMeatDate || 'Libre',
        Veterinario: r.veterinarianName || '',
      };
    });
    await this.downloadExcelSheet(
      rows,
      'Sanidad',
      `Sanidad_${new Date().toISOString().split('T')[0]}.xlsx`
    );
  }

  public static async exportFinancialRecordsToExcel(
    records: FinancialRecord[],
    currency: string
  ): Promise<void> {
    const rows = records.map(r => ({
      Fecha: r.date,
      Tipo: r.type === 'income' ? 'Ingreso' : 'Egreso',
      Categoría: r.category,
      Descripción: r.description,
      Contraparte: r.counterpartyName || '',
      Estado: r.accountingStatus || 'pagado',
      [`Monto (${currency})`]: r.amount,
    }));
    await this.downloadExcelSheet(
      rows,
      'Finanzas',
      `Finanzas_${new Date().toISOString().split('T')[0]}.xlsx`
    );
  }

  public static async exportPasturesToExcel(pastures: Pasture[]): Promise<void> {
    const rows = pastures.map(p => ({
      Nombre: p.name,
      'Área (ha)': p.areaHectares,
      Cerca: p.fencingType || 'fixed',
      Forraje: p.grassType,
      Estado: p.status,
      'Capacidad (UGG)': p.capacityAnimalUnits,
      'Días descanso': p.restingDays,
      'Última rotación': p.lastRotatedDate || '',
    }));
    await this.downloadExcelSheet(
      rows,
      'Potreros',
      `Potreros_${new Date().toISOString().split('T')[0]}.xlsx`
    );
  }

  public static async generateHistoricalEventsTemplate(
    kind: 'weights' | 'milkings'
  ): Promise<Blob> {
    const headers =
      kind === 'weights'
        ? ['Chapeta (Obligatorio)', 'Fecha (AAAA-MM-DD)', 'Peso (Kg)', 'Hito (periodico/destete/inicial)', 'CC (1-5)']
        : ['Chapeta (Obligatorio)', 'Fecha (AAAA-MM-DD)', 'Turno (AM/NOON/PM)', 'Litros totales', 'Descartada (L)', 'Grasa (%)'];
    const samples =
      kind === 'weights'
        ? [['HLP-101', '2026-12-01', 505, 'periodico', 3.5]]
        : [['HLP-101', '2026-12-01', 'AM', 16.5, 0, 3.9]];

    return buildXlsxBlob(
      kind === 'weights' ? 'Plantilla Pesajes' : 'Plantilla Leche',
      headers,
      samples
    );
  }

  public static async parseHistoricalEventsSpreadsheet(
    file: File,
    kind: 'weights' | 'milkings',
    animals: Animal[]
  ): Promise<
    Array<{
      earTagCode: string;
      animalId?: string;
      date: string;
      value: number;
      secondary?: string | number;
      tertiary?: number;
      isValid: boolean;
      error?: string;
    }>
  > {
    const rawData = await readSpreadsheetRows(file);
    if (rawData.length < 2) return [];

    const byTag = new Map(animals.map(a => [a.earTagCode.toLowerCase(), a]));
    const parsed = [];

    for (let i = 1; i < rawData.length; i++) {
      const row = rawData[i];
      if (!row || !row[0]) continue;
      const earTagCode = String(row[0]).trim();
      const animal = byTag.get(earTagCode.toLowerCase());
      const date = parseExcelDate(row[1]);
      const value = kind === 'weights' ? Number(row[2]) : Number(row[3]);

      let error: string | undefined;
      if (!animal) error = `Chapeta "${earTagCode}" no encontrada en este predio.`;
      else if (!Number.isFinite(value) || value <= 0) error = 'Valor numérico inválido (<= 0).';

      parsed.push({
        earTagCode,
        animalId: animal?.id,
        date,
        value: Number.isFinite(value) ? value : 0,
        secondary: kind === 'weights' ? (row[3] ? String(row[3]) : 'periodico') : String(row[2] || 'AM').toUpperCase(),
        tertiary: kind === 'weights' ? (row[4] ? Number(row[4]) : undefined) : (row[4] ? Number(row[4]) : 0),
        isValid: !error,
        error,
      });
    }
    return parsed;
  }

  public static async commitHistoricalEventsImport(
    rows: Array<{
      animalId?: string;
      date: string;
      value: number;
      secondary?: string | number;
      tertiary?: number;
      isValid: boolean;
    }>,
    kind: 'weights' | 'milkings',
    farmId: string
  ): Promise<number> {
    const valid = rows.filter(r => r.isValid && r.animalId);
    if (valid.length === 0) return 0;

    const now = Date.now();
    if (kind === 'weights') {
      const allAnimals = await db.animals.toArray();
      const animalMap = new Map(allAnimals.map(a => [a.id, a]));
      const created: WeightRecord[] = [];
      for (const r of valid) {
        const animal = animalMap.get(r.animalId!);
        if (!animal) continue;
        const prev = await db.weightRecords.where('animalId').equals(animal.id).toArray();
        const metrics = computeWeightMetrics(
          [
            ...prev,
            {
              id: 'tmp',
              farmId: animal.farmId || farmId,
              animalId: animal.id,
              date: r.date,
              weightKg: r.value,
              source: 'manual',
              createdAt: now,
            },
          ],
          animal.targetSaleWeightKg
        );
        const rec: WeightRecord = {
          id: generateId('wgt'),
          farmId: animal.farmId || farmId,
          animalId: animal.id,
          date: r.date,
          weightKg: r.value,
          milestone: 'periodico',
          bodyConditionScore: r.tertiary,
          averageDailyGainKg: metrics.points[metrics.points.length - 1]?.adgKg,
          source: 'manual',
          notes: 'Importación masiva Excel',
          createdAt: now,
        };
        created.push(rec);
      }
      await db.weightRecords.bulkPut(created);
      await syncEngine.bulkQueueActions(
        created.map(w => ({ entityType: 'weight', actionType: 'create', entityId: w.id, payload: w }))
      );
      return created.length;
    }

    const milkCreated: MilkingRecord[] = valid.map(r => ({
      id: generateId('mlk'),
      farmId,
      animalId: r.animalId!,
      date: r.date,
      shift: r.secondary === 'PM' ? 'PM' : r.secondary === 'NOON' ? 'NOON' : 'AM',
      liters: r.value,
      discardedLiters: r.tertiary || 0,
      notes: 'Importación masiva Excel',
      createdAt: now,
    }));
    await db.milkingRecords.bulkPut(milkCreated);
    await syncEngine.bulkQueueActions(
      milkCreated.map(m => ({ entityType: 'milking', actionType: 'create', entityId: m.id, payload: m }))
    );
    return milkCreated.length;
  }
}
