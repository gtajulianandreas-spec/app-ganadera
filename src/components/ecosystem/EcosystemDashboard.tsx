import React, { useMemo, useState } from 'react';
import {
  Leaf,
  Satellite,
  Radio,
  MessageSquare,
  Check,
  Upload,
  ExternalLink,
} from 'lucide-react';
import type { Animal, Farm, Pasture } from '../../types/animal';
import type { MilkingRecord, WeightRecord } from '../../types/production';
import type {
  CollarTelemetryRecord,
  ManureManagementSystem,
  NdviPastureRecord,
  SustainabilityProfile,
  WhatsAppNotificationConfig,
} from '../../types/ecosystem';
import type { SmartAlertItem } from '../alerts/SmartAlertsModal';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { parseIotTelemetryCsv } from '../../services/hardwareAdapterService';
import {
  buildWhatsAppDailyBrief,
  calculateEnvironmentalFootprint,
  evaluateNdviAndPastureForecast,
} from '../../services/sustainabilityEngine';
import { generateId } from '../../utils/id';

interface EcosystemDashboardProps {
  farm?: Farm;
  animals: Animal[];
  pastures: Pasture[];
  milkings: MilkingRecord[];
  weights: WeightRecord[];
  smartAlerts: SmartAlertItem[];
  onRefresh: () => void;
}

const SAMPLE_COLLAR_CSV = `deviceId,animalTag,timestamp,activityIndex,ruminationMinutesDay
COL-101,HLP-101,2026-12-15T06:00:00,158,410
COL-102,HLP-102,2026-12-15T06:00:00,92,265`;

const SAMPLE_MILKING_CSV = `deviceId,animalTag,date,shift,liters
PARL-01,HLP-101,2026-12-15,AM,19.4
PARL-01,HLP-102,2026-12-15,AM,16.8`;

const SAMPLE_WEATHER_CSV = `deviceId,date,rainMm,tempC,humidityPct
WS-UBATE,2026-12-14,18.5,17.2,78
WS-UBATE,2026-12-15,6.0,18.0,74`;

export const EcosystemDashboard: React.FC<EcosystemDashboardProps> = ({
  farm,
  animals,
  pastures,
  milkings,
  weights,
  smartAlerts,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<'sustainability' | 'ndvi' | 'iot_wa'>('sustainability');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Sustainability profile form
  const [silvoHa, setSilvoHa] = useState(
    String(farm?.sustainabilityProfile?.silvopastoralHa ?? 4)
  );
  const [treeCoverPct, setTreeCoverPct] = useState(
    String(farm?.sustainabilityProfile?.treeCoverPct ?? 18)
  );
  const [manureSystem, setManureSystem] = useState<ManureManagementSystem>(
    farm?.sustainabilityProfile?.manureSystem || 'pastoreo_directo'
  );
  const [washWater, setWashWater] = useState(
    String(farm?.sustainabilityProfile?.dailyWashWaterLiters ?? 450)
  );

  // NDVI form
  const [ndviPastureName, setNdviPastureName] = useState(
    pastures[0]?.name || 'Potrero 1 - El Rodeo'
  );
  const [ndviValue, setNdviValue] = useState('0.68');
  const [ndviDate, setNdviDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [ndviSource, setNdviSource] = useState<NdviPastureRecord['source']>('sentinel2');

  // IoT CSV importer state
  const [iotKind, setIotKind] = useState<'collar' | 'milking_meter' | 'weather'>('collar');
  const [iotCsvText, setIotCsvText] = useState(SAMPLE_COLLAR_CSV);
  const [iotWeatherPreview, setIotWeatherPreview] = useState<string | null>(null);

  // WhatsApp Opt-In state
  const [waOptIn, setWaOptIn] = useState<boolean>(Boolean(farm?.whatsappConfig?.optIn));
  const [waPhone, setWaPhone] = useState<string>(farm?.whatsappConfig?.phoneE164 || '+573001234567');
  const [waCritical, setWaCritical] = useState<boolean>(
    farm?.whatsappConfig?.notifyCriticalAlerts ?? true
  );
  const [waDaily, setWaDaily] = useState<boolean>(
    farm?.whatsappConfig?.notifyDailySummary ?? true
  );

  const todayStr = new Date().toISOString().split('T')[0];

  const footprint = useMemo(
    () =>
      calculateEnvironmentalFootprint({
        animals,
        milkings,
        weights,
        farm: farm
          ? {
              ...farm,
              sustainabilityProfile: {
                silvopastoralHa: Number(silvoHa) || 0,
                treeCoverPct: Number(treeCoverPct) || 0,
                manureSystem,
                dailyWashWaterLiters: Number(washWater) || 0,
              },
            }
          : undefined,
      }),
    [animals, milkings, weights, farm, silvoHa, treeCoverPct, manureSystem, washWater]
  );

  const ndviForecasts = useMemo(
    () =>
      evaluateNdviAndPastureForecast({
        ndviRecords: farm?.ndviRecords || [],
        rainfallLogs: farm?.rainfallLogs,
        pastures,
        todayStr,
      }),
    [farm?.ndviRecords, farm?.rainfallLogs, pastures, todayStr]
  );

  const milkTodayLiters = useMemo(
    () =>
      Number(
        milkings
          .filter(m => m.date === todayStr)
          .reduce((s, m) => s + Math.max(0, m.liters), 0)
          .toFixed(1)
      ),
    [milkings, todayStr]
  );

  const waBrief = useMemo(
    () =>
      buildWhatsAppDailyBrief({
        farmName: farm?.name || 'Mi Hacienda',
        activeAnimals: animals.filter(a => a.status === 'active').length,
        alertsCount: smartAlerts.length,
        criticalAlerts: smartAlerts
          .filter(a => a.severity === 'critical')
          .map(a => `${a.title} (${a.animalTag || ''})`),
        milkTodayLiters,
        config: {
          optIn: waOptIn,
          phoneE164: waPhone,
          notifyCriticalAlerts: waCritical,
          notifyDailySummary: waDaily,
          updatedAt: Date.now(),
        },
      }),
    [farm?.name, animals, smartAlerts, milkTodayLiters, waOptIn, waPhone, waCritical, waDaily]
  );

  const handleSaveSustainability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm) return;
    const profile: SustainabilityProfile = {
      silvopastoralHa: Math.max(0, Number(silvoHa) || 0),
      treeCoverPct: Math.min(100, Math.max(0, Number(treeCoverPct) || 0)),
      manureSystem,
      dailyWashWaterLiters: Math.max(0, Number(washWater) || 0),
    };
    await saveEntityWithOutbox(db.farms, 'farm', 'update', {
      ...farm,
      sustainabilityProfile: profile,
      updatedAt: Date.now(),
    });
    setFeedback(`Perfil ambiental guardado (Balance neto: ${footprint.netCo2EqTonsYr} t CO₂eq/año · Calificación ${footprint.grade}).`);
    onRefresh();
  };

  const handleAddNdvi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm) return;
    const val = Math.min(1, Math.max(0, Number(ndviValue) || 0));
    const rec: NdviPastureRecord = {
      id: generateId('ndvi'),
      date: ndviDate,
      pastureName: ndviPastureName.trim() || 'Predio',
      ndviValue: Number(val.toFixed(2)),
      source: ndviSource,
    };
    await saveEntityWithOutbox(db.farms, 'farm', 'update', {
      ...farm,
      ndviRecords: [...(farm.ndviRecords || []), rec],
      updatedAt: Date.now(),
    });
    setFeedback(`Lectura NDVI (${rec.ndviValue}) registrada para ${rec.pastureName}.`);
    onRefresh();
  };

  const handleImportIotCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm) return;
    setIotWeatherPreview(null);

    if (iotKind === 'collar') {
      const existing = new Set(
        (farm.iotCollarReadings || []).map(c => `${c.deviceId}::${c.timestamp}`)
      );
      const { rows, skippedDuplicates } = parseIotTelemetryCsv(iotCsvText, 'collar', existing);
      const cleanRows: CollarTelemetryRecord[] = rows.map(
        ({ dedupKey: _k, ...rest }) => rest
      );
      await saveEntityWithOutbox(db.farms, 'farm', 'update', {
        ...farm,
        iotCollarReadings: [...(farm.iotCollarReadings || []), ...cleanRows],
        updatedAt: Date.now(),
      });
      setFeedback(
        `Telemetría collares importada: ${cleanRows.length} nuevas lecturas (${skippedDuplicates} duplicadas omitidas).`
      );
      onRefresh();
    } else if (iotKind === 'milking_meter') {
      const existing = new Set(
        milkings
          .filter(m => m.notes?.startsWith('IoT:'))
          .map(m => m.notes!.replace('IoT:', ''))
      );
      const { rows, skippedDuplicates } = parseIotTelemetryCsv(
        iotCsvText,
        'milking_meter',
        existing
      );
      const byTag = new Map(animals.map(a => [a.earTagCode.toLowerCase(), a]));
      let inserted = 0;
      for (const r of rows) {
        const animal = byTag.get(r.animalTag.toLowerCase());
        if (!animal) continue;
        await saveEntityWithOutbox(db.milkingRecords, 'milking', 'create', {
          id: generateId('mlk'),
          farmId: animal.farmId,
          animalId: animal.id,
          date: r.date,
          shift: r.shift,
          liters: r.liters,
          notes: `IoT:${r.dedupKey}`,
          createdAt: Date.now(),
        });
        inserted += 1;
      }
      setFeedback(
        `Ordeño automático importado: ${inserted} pesajes (${skippedDuplicates} duplicados omitidos).`
      );
      onRefresh();
    } else {
      const existing = new Set(
        (farm.rainfallLogs || [])
          .filter(r => r.notes?.startsWith('IoT:'))
          .map(r => r.notes!.split(' ')[0].replace('IoT:', ''))
      );
      const { rows, skippedDuplicates } = parseIotTelemetryCsv(iotCsvText, 'weather', existing);
      const newRain = rows.map(r => ({
        id: generateId('rain'),
        date: r.date,
        millimeters: r.rainMm,
        notes: `IoT:${r.dedupKey} · Temp ${r.tempC}°C · THI ${r.thi}`,
      }));
      await saveEntityWithOutbox(db.farms, 'farm', 'update', {
        ...farm,
        rainfallLogs: [...(farm.rainfallLogs || []), ...newRain],
        updatedAt: Date.now(),
      });
      if (rows.length > 0) {
        const last = rows[rows.length - 1];
        setIotWeatherPreview(
          `Última estación (${last.deviceId}): ${last.tempC}°C · ${last.humidityPct}% HR · THI ${last.thi}`
        );
      }
      setFeedback(
        `Estación meteorológica importada: ${newRain.length} días (${skippedDuplicates} duplicados omitidos).`
      );
      onRefresh();
    }
  };

  const handleSaveWhatsAppConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm) return;
    const cfg: WhatsAppNotificationConfig = {
      optIn: waOptIn,
      phoneE164: waPhone.trim(),
      notifyCriticalAlerts: waCritical,
      notifyDailySummary: waDaily,
      updatedAt: Date.now(),
    };
    await saveEntityWithOutbox(db.farms, 'farm', 'update', {
      ...farm,
      whatsappConfig: cfg,
      updatedAt: Date.now(),
    });
    setFeedback(
      waOptIn
        ? 'Notificaciones WhatsApp autorizadas (opt-in guardado).'
        : 'Notificaciones WhatsApp desactivadas.'
    );
    onRefresh();
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h2 className="font-display text-lg sm:text-xl font-bold text-[#173B33] flex items-center gap-2">
          <Leaf className="w-5 h-5 text-[#2F5D3A]" />
          <span>IoT, Satélite NDVI y Sostenibilidad</span>
        </h2>
        <p className="text-xs text-[#6B7A74]">
          Huella de carbono/hídrica, silvopastoreo, vigor NDVI de praderas, telemetría IoT idempotente y alertas WhatsApp opt-in
        </p>
      </div>

      {feedback && (
        <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-[#2F5D3A] font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'sustainability' as const, label: 'Sostenibilidad y Carbono', icon: Leaf },
          { id: 'ndvi' as const, label: `Satélite NDVI y Predicción (${(farm?.ndviRecords || []).length})`, icon: Satellite },
          { id: 'iot_wa' as const, label: 'IoT, Telemetría y WhatsApp', icon: Radio },
        ].map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] font-bold border ${
                subTab === t.id
                  ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
                  : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Sustainability */}
      {subTab === 'sustainability' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
              <span className="text-[11px] font-semibold text-[#6B7A74]">Emisiones Brutas</span>
              <p className="font-display text-xl font-bold text-[#173B33] mt-1 tabular-nums">
                {footprint.grossCo2EqTonsYr} t CO₂eq/año
              </p>
              <span className="text-[10px] text-[#6B7A74]">
                Reducción estiércol: -{footprint.manureReductionTonsYr} t
              </span>
            </div>

            <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
              <span className="text-[11px] font-semibold text-[#6B7A74]">Captura Silvopastoril</span>
              <p className="font-display text-xl font-bold text-[#2F5D3A] mt-1 tabular-nums">
                -{footprint.silvopastoralCaptureTonsYr} t CO₂/año
              </p>
              <span className="text-[10px] text-[#6B7A74]">
                {silvoHa} ha arborizadas ({treeCoverPct}% cob.)
              </span>
            </div>

            <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
              <span className="text-[11px] font-semibold text-[#6B7A74]">Balance Neto & Grado</span>
              <p className="font-display text-xl font-bold text-[#173B33] mt-1 tabular-nums">
                {footprint.netCo2EqTonsYr} t · Grado {footprint.grade}
              </p>
              <span className="text-[10px] text-[#6B7A74]">
                {footprint.kgCo2PerLiterMilk !== null
                  ? `${footprint.kgCo2PerLiterMilk} kg CO₂/L leche`
                  : footprint.kgCo2PerKgBeef !== null
                  ? `${footprint.kgCo2PerKgBeef} kg CO₂/kg carne`
                  : 'Sin datos productivos'}
              </span>
            </div>

            <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
              <span className="text-[11px] font-semibold text-[#6B7A74]">Huella Hídrica Estimada</span>
              <p className="font-display text-xl font-bold text-[#0F3D36] mt-1 tabular-nums">
                {footprint.waterM3PerYear.toLocaleString('es-CO')} m³/año
              </p>
              <span className="text-[10px] text-[#6B7A74]">Bebida hato + lavado establo</span>
            </div>
          </div>

          <form
            onSubmit={handleSaveSustainability}
            className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 sm:p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-bold text-[#173B33]">
              Configuración Ambiental y Manejo de Estiércol del Predio
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold mb-1">Área silvopastoril (ha)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={silvoHa}
                  onChange={e => setSilvoHa(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">% Cobertura arbórea</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={treeCoverPct}
                  onChange={e => setTreeCoverPct(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Manejo de estiércol</label>
                <select
                  value={manureSystem}
                  onChange={e => setManureSystem(e.target.value as ManureManagementSystem)}
                  className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
                >
                  <option value="pastoreo_directo">Pastoreo directo en potrero</option>
                  <option value="compostaje">Compostaje sólido</option>
                  <option value="biodigestor">Biodigestor (biogás/biol)</option>
                  <option value="laguna">Laguna de estabilización</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Agua lavado establo (L/día)</label>
                <input
                  type="number"
                  min="0"
                  value={washWater}
                  onChange={e => setWashWater(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
              >
                Guardar perfil ambiental
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 2: NDVI & Forecast */}
      {subTab === 'ndvi' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddNdvi}
            className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
          >
            <div>
              <label className="block font-semibold mb-1">Potrero</label>
              <input
                type="text"
                value={ndviPastureName}
                onChange={e => setNdviPastureName(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
                required
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Índice NDVI (0.00 - 1.00)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={ndviValue}
                onChange={e => setNdviValue(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Fecha satélite</label>
              <input
                type="date"
                value={ndviDate}
                onChange={e => setNdviDate(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Fuente</label>
              <select
                value={ndviSource}
                onChange={e => setNdviSource(e.target.value as NdviPastureRecord['source'])}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              >
                <option value="sentinel2">Sentinel-2</option>
                <option value="landsat">Landsat</option>
                <option value="dron">Dron multiespectral</option>
                <option value="manual">Manual / Índice campo</option>
              </select>
            </div>
            <button
              type="submit"
              className="py-2 px-3 rounded-[10px] bg-[#C8602F] text-[#FFFDF9] font-bold"
            >
              Registrar NDVI
            </button>
          </form>

          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-2">
            <h3 className="font-bold text-[#173B33]">Pronóstico de Vigor Forrajero y Recuperación</h3>
            {ndviForecasts.length === 0 ? (
              <p className="text-[#6B7A74] italic py-4 text-center">
                Registra lecturas NDVI para estimar vigor de pradera y días al próximo pastoreo.
              </p>
            ) : (
              ndviForecasts.map(f => (
                <div
                  key={f.pastureName}
                  className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-bold text-[#173B33]">{f.pastureName}</span>{' '}
                    <span className="px-2 py-0.5 rounded bg-[#EEF4E3] text-[#2F5D3A] font-bold">
                      NDVI {f.latestNdvi} · {f.vigorLabel}
                    </span>
                    <span className="block text-[11px] text-[#6B7A74] mt-0.5">
                      Fecha: {f.latestDate} · Lluvia últimos 30d: {f.rain30dMm} mm
                    </span>
                  </div>
                  <span className="font-bold text-[#0F3D36] tabular-nums">
                    {f.recommendedDaysToGraze === 0
                      ? 'Listo para entrada'
                      : `Próximo pastoreo en ~${f.recommendedDaysToGraze} días`}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 3: IoT Telemetry & WhatsApp Opt-in */}
      {subTab === 'iot_wa' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* IoT CSV Importer */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-[#0F3D36]" />
                <span>Importador IoT Idempotente (CSV)</span>
              </h3>
              <button
                type="button"
                onClick={() =>
                  setIotCsvText(
                    iotKind === 'collar'
                      ? SAMPLE_COLLAR_CSV
                      : iotKind === 'milking_meter'
                      ? SAMPLE_MILKING_CSV
                      : SAMPLE_WEATHER_CSV
                  )
                }
                className="px-2.5 py-1 rounded-[8px] bg-[#FAF6EF] border border-[#E8E0D0] font-semibold"
              >
                Cargar ejemplo CSV
              </button>
            </div>

            <form onSubmit={handleImportIotCsv} className="space-y-2.5">
              <select
                value={iotKind}
                onChange={e => {
                  const next = e.target.value as typeof iotKind;
                  setIotKind(next);
                  setIotCsvText(
                    next === 'collar'
                      ? SAMPLE_COLLAR_CSV
                      : next === 'milking_meter'
                      ? SAMPLE_MILKING_CSV
                      : SAMPLE_WEATHER_CSV
                  );
                }}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              >
                <option value="collar">Collares de actividad / rumia</option>
                <option value="milking_meter">Medidores de ordeño automático</option>
                <option value="weather">Estación meteorológica (Lluvia / Temp / HR)</option>
              </select>

              <textarea
                rows={4}
                value={iotCsvText}
                onChange={e => setIotCsvText(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] font-mono text-[11px]"
              />

              <button
                type="submit"
                className="w-full py-2 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
              >
                Importar telemetría
              </button>
            </form>

            {iotWeatherPreview && (
              <div className="p-2.5 rounded-[10px] bg-[#EEF4E3] text-[#2F5D3A] font-semibold">
                {iotWeatherPreview}
              </div>
            )}

            {(farm?.iotCollarReadings || []).length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
                <span className="font-bold text-[#173B33] block">
                  Últimas lecturas de collares ({farm!.iotCollarReadings!.length})
                </span>
                {[...farm!.iotCollarReadings!].reverse().slice(0, 5).map(c => (
                  <div
                    key={c.id}
                    className="p-2 rounded-[9px] bg-[#FAF6EF] border border-[#E8E0D0] flex justify-between"
                  >
                    <span>
                      <strong>{c.animalTag}</strong> ({c.deviceId}) · Act {c.activityIndex} · Rumia {c.ruminationMinutesDay}m
                    </span>
                    <span
                      className={`font-bold ${
                        c.alertFlag === 'normal' ? 'text-[#2F5D3A]' : 'text-[#C8602F]'
                      }`}
                    >
                      {c.alertFlag === 'posible_celo'
                        ? 'Posible celo'
                        : c.alertFlag === 'baja_rumia'
                        ? 'Baja rumia'
                        : 'Normal'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* WhatsApp Opt-in */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-[#2F5D3A]" />
              <span>Notificaciones WhatsApp (Opt-In Explícito)</span>
            </h3>

            <form onSubmit={handleSaveWhatsAppConfig} className="space-y-3">
              <label className="flex items-start gap-2 p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] cursor-pointer">
                <input
                  type="checkbox"
                  checked={waOptIn}
                  onChange={e => setWaOptIn(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="font-semibold text-[#173B33]">
                  Autorizo generar y enviar resúmenes diarios y alertas críticas por WhatsApp (Opt-In)
                </span>
              </label>

              <div>
                <label className="block font-semibold mb-1">Número WhatsApp (E.164)</label>
                <input
                  type="text"
                  value={waPhone}
                  onChange={e => setWaPhone(e.target.value)}
                  placeholder="+573001234567"
                  className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] font-mono"
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={waCritical}
                    onChange={e => setWaCritical(e.target.checked)}
                  />
                  <span>Alertas críticas</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={waDaily}
                    onChange={e => setWaDaily(e.target.checked)}
                  />
                  <span>Resumen diario</span>
                </label>
              </div>

              <button
                type="submit"
                className="w-full py-2 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
              >
                Guardar preferencias WhatsApp
              </button>
            </form>

            <div className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-2">
              <span className="text-[10px] font-bold uppercase text-[#6B7A74] block">
                Vista previa del mensaje diario
              </span>
              <pre className="whitespace-pre-wrap font-sans text-[11px] text-[#173B33]">
                {waBrief.text}
              </pre>
              {waBrief.waMeUrl ? (
                <a
                  href={waBrief.waMeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-[#2F5D3A] text-white font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir resumen en WhatsApp</span>
                </a>
              ) : (
                <span className="block text-[11px] text-[#9B3321] font-semibold">
                  Activa la casilla Opt-In e ingresa un teléfono válido para habilitar el enlace WhatsApp.
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
