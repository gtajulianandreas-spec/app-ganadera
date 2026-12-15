import type { CollarTelemetryRecord } from '../types/ecosystem';
import { calculateThi } from './calculatorsEngine';
import { generateId } from '../utils/id';

export interface ScaleReadResult {
  ok: boolean;
  weightKg?: number;
  rawFrame?: string;
  error?: string;
}

/**
 * Parses livestock scale frames such as "ST,GS,+  452.5 kg", "W 480.2", or "415.0".
 * Rejects implausible values (<= 0 or > 2500 kg).
 */
export function parseScaleWeightFrame(rawFrame: string): number | null {
  if (!rawFrame || typeof rawFrame !== 'string') return null;
  const cleaned = rawFrame.replace(/,/g, '.').trim();
  const match = cleaned.match(/([+-]?\s*\d+(?:\.\d+)?)\s*(kg|lb)?/i);
  if (!match) return null;

  let value = Number(match[1].replace(/\s+/g, ''));
  if (!Number.isFinite(value) || value <= 0) return null;

  if (match[2]?.toLowerCase() === 'lb') {
    value = value * 0.453592;
  }

  const rounded = Number(value.toFixed(1));
  if (rounded <= 0 || rounded > 2500) return null;
  return rounded;
}

/**
 * Connects to a real Web Bluetooth (GATT 0x181D / Nordic UART) or Web Serial livestock scale.
 * Never fabricates a mock weight if hardware/API is unavailable.
 */
export async function readWeightFromHardwareScale(
  mode: 'bluetooth' | 'serial'
): Promise<ScaleReadResult> {
  if (typeof navigator === 'undefined') {
    return { ok: false, error: 'Entorno sin navegador disponible para hardware.' };
  }

  const nav = navigator as unknown as {
    bluetooth?: {
      requestDevice: (opts: unknown) => Promise<{
        gatt?: {
          connect: () => Promise<{
            getPrimaryService: (uuid: number | string) => Promise<{
              getCharacteristic: (uuid: number | string) => Promise<{
                readValue: () => Promise<DataView>;
              }>;
            }>;
          }>;
        };
      }>;
    };
    serial?: {
      requestPort: (opts?: unknown) => Promise<{
        open: (opts: { baudRate: number }) => Promise<void>;
        close: () => Promise<void>;
        readable?: ReadableStream<Uint8Array>;
      }>;
    };
  };

  if (mode === 'bluetooth') {
    if (!nav.bluetooth?.requestDevice) {
      return {
        ok: false,
        error:
          'Web Bluetooth no está disponible en este navegador o contexto. Usa Chrome/Edge HTTPS o ingresa el peso manualmente.',
      };
    }

    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [0x181d, '6e400001-b5a3-f393-e0a9-e50e24dcca9e'],
      });
      const server = await device.gatt?.connect();
      if (!server) {
        return { ok: false, error: 'No se pudo establecer conexión GATT con la báscula.' };
      }

      try {
        const weightSvc = await server.getPrimaryService(0x181d);
        const char = await weightSvc.getCharacteristic(0x2a9d);
        const dv = await char.readValue();
        // Standard BLE Weight Measurement: flags (uint8) + weight (uint16 * 0.005 kg)
        const flags = dv.getUint8(0);
        const raw = dv.getUint16(1, true);
        const multiplier = (flags & 0x01) === 0 ? 0.005 : 0.01 * 0.453592;
        const kg = Number((raw * multiplier).toFixed(1));
        if (kg > 0 && kg <= 2500) {
          return { ok: true, weightKg: kg, rawFrame: `BLE-0x2A9D:${kg}` };
        }
      } catch {
        // Fallback to Nordic UART text characteristic if available
        const uartSvc = await server.getPrimaryService('6e400001-b5a3-f393-e0a9-e50e24dcca9e');
        const rx = await uartSvc.getCharacteristic('6e400003-b5a3-f393-e0a9-e50e24dcca9e');
        const dv = await rx.readValue();
        const text = new TextDecoder().decode(dv.buffer);
        const kg = parseScaleWeightFrame(text);
        if (kg !== null) {
          return { ok: true, weightKg: kg, rawFrame: text };
        }
      }

      return { ok: false, error: 'La báscula conectada no envió una lectura válida de peso.' };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Conexión Bluetooth cancelada o sin respuesta de la báscula.',
      };
    }
  }

  // Serial mode
  if (!nav.serial?.requestPort) {
    return {
      ok: false,
      error:
        'Web Serial no está soportado en este navegador. Usa Chrome/Edge de escritorio para conectar cable RS-232/USB.',
    };
  }

  let port: Awaited<ReturnType<NonNullable<typeof nav.serial>['requestPort']>> | null = null;
  try {
    port = await nav.serial.requestPort();
    await port.open({ baudRate: 9600 });
    const reader = port.readable?.getReader();
    if (!reader) {
      return { ok: false, error: 'El puerto serial no expone flujo de lectura.' };
    }

    const decoder = new TextDecoder();
    let buffer = '';
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseScaleWeightFrame(buffer);
        if (parsed !== null) {
          reader.releaseLock();
          await port.close();
          return { ok: true, weightKg: parsed, rawFrame: buffer.trim() };
        }
      }
    }
    reader.releaseLock();
    await port.close();
    return { ok: false, error: 'Tiempo de espera agotado leyendo trama del puerto serial.' };
  } catch (err: any) {
    try {
      await port?.close();
    } catch {
      // ignore
    }
    return {
      ok: false,
      error: err?.message || 'Selección de puerto serial cancelada o fallida.',
    };
  }
}

export interface ParsedMilkingMeterRow {
  dedupKey: string;
  deviceId: string;
  animalTag: string;
  date: string;
  shift: 'AM' | 'NOON' | 'PM';
  liters: number;
}

export interface ParsedWeatherStationRow {
  dedupKey: string;
  deviceId: string;
  date: string;
  rainMm: number;
  tempC: number;
  humidityPct: number;
  thi: number;
}

export function parseIotTelemetryCsv(
  csvText: string,
  kind: 'collar',
  existingKeys?: Set<string>
): { rows: Array<CollarTelemetryRecord & { dedupKey: string }>; skippedDuplicates: number };
export function parseIotTelemetryCsv(
  csvText: string,
  kind: 'milking_meter',
  existingKeys?: Set<string>
): { rows: ParsedMilkingMeterRow[]; skippedDuplicates: number };
export function parseIotTelemetryCsv(
  csvText: string,
  kind: 'weather',
  existingKeys?: Set<string>
): { rows: ParsedWeatherStationRow[]; skippedDuplicates: number };
export function parseIotTelemetryCsv(
  csvText: string,
  kind: 'collar' | 'milking_meter' | 'weather',
  existingKeys: Set<string> = new Set()
): { rows: any[]; skippedDuplicates: number } {
  const lines = csvText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return { rows: [], skippedDuplicates: 0 };

  const seen = new Set(existingKeys);
  const rows: any[] = [];
  let skippedDuplicates = 0;

  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[;,]/).map(p => p.trim());
    // Skip header row automatically
    if (
      i === 0 &&
      (parts[0].toLowerCase().includes('device') || parts[0].toLowerCase().includes('dispositivo'))
    ) {
      continue;
    }

    if (kind === 'collar' && parts.length >= 5) {
      const [deviceId, animalTag, timestamp, actRaw, rumRaw] = parts;
      const dedupKey = `${deviceId}::${timestamp}`;
      if (seen.has(dedupKey)) {
        skippedDuplicates += 1;
        continue;
      }
      seen.add(dedupKey);
      const activityIndex = Number(actRaw) || 0;
      const ruminationMinutesDay = Number(rumRaw) || 0;
      const alertFlag: CollarTelemetryRecord['alertFlag'] =
        activityIndex >= 140
          ? 'posible_celo'
          : ruminationMinutesDay > 0 && ruminationMinutesDay < 300
          ? 'baja_rumia'
          : 'normal';
      rows.push({
        id: generateId('col'),
        dedupKey,
        deviceId,
        animalTag,
        timestamp,
        activityIndex,
        ruminationMinutesDay,
        alertFlag,
      });
    } else if (kind === 'milking_meter' && parts.length >= 5) {
      const [deviceId, animalTag, date, shiftRaw, litersRaw] = parts;
      const shiftUpper = shiftRaw.toUpperCase();
      const shift: 'AM' | 'NOON' | 'PM' =
        shiftUpper === 'PM' ? 'PM' : shiftUpper === 'NOON' ? 'NOON' : 'AM';
      const liters = Number(litersRaw);
      if (!Number.isFinite(liters) || liters <= 0) continue;
      const dedupKey = `${deviceId}::${date}::${shift}`;
      if (seen.has(dedupKey)) {
        skippedDuplicates += 1;
        continue;
      }
      seen.add(dedupKey);
      rows.push({ dedupKey, deviceId, animalTag, date, shift, liters });
    } else if (kind === 'weather' && parts.length >= 5) {
      const [deviceId, date, rainRaw, tempRaw, humRaw] = parts;
      const dedupKey = `${deviceId}::${date}`;
      if (seen.has(dedupKey)) {
        skippedDuplicates += 1;
        continue;
      }
      seen.add(dedupKey);
      const rainMm = Math.max(0, Number(rainRaw) || 0);
      const tempC = Number(tempRaw) || 18;
      const humidityPct = Number(humRaw) || 70;
      const thi = calculateThi(tempC, humidityPct).thi;
      rows.push({ dedupKey, deviceId, date, rainMm, tempC, humidityPct, thi });
    }
  }

  return { rows, skippedDuplicates };
}

/**
 * Generates a deterministic offline 21x21 QR-like identification SVG badge
 * containing the canonical finder squares and deterministic hash modules for `code`.
 */
export function buildAnimalQrSvg(code: string): string {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = border || inner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < code.length; i++) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      hash ^= (r * 31 + c * 17 + (code.charCodeAt((r + c) % Math.max(1, code.length)) || 7)) >>> 0;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (hash & 1) === 1;
    }
  }

  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c]) {
        rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#173B33"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 4} ${size + 4}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#FFFDF9"/>${rects.join('')}</svg>`;
}
