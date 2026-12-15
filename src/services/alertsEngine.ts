import type { Animal, Pasture } from '../types/animal';
import type { HealthRecord, MilkingRecord } from '../types/production';
import type { ReproductionEvent } from '../types/reproduction';
import type { HealthSchedule, InventoryItem } from '../types/operations';
import type { RainfallRecord } from '../types/financePro';
import type { SmartAlertItem } from '../components/alerts/SmartAlertsModal';
import type { StageTransitionCandidate } from './stageTransitionEngine';
import { computePastureAlerts } from './pastureEngine';
import { computeInventoryAlerts } from './inventoryService';
import {
  detectMilkDropAnomalies,
  detectTargetWeightAlerts,
  evaluateClimateAlert,
} from './herdIntelligenceService';

export interface SmartAlertsInput {
  healthRecords: HealthRecord[];
  reproEvents: ReproductionEvent[];
  stageCandidates: StageTransitionCandidate[];
  animalMap: Map<string, Animal>;
  pastures?: Pasture[];
  inventoryItems?: InventoryItem[];
  healthSchedules?: HealthSchedule[];
  milkings?: MilkingRecord[];
  rainfallLogs?: RainfallRecord[];
  todayStr?: string;
  next15DaysStr?: string;
}

/**
 * Computes unified farm alerts (pharmacological withdrawals, mandatory dry-off,
 * imminent calvings, and life-stage transitions) as a pure deterministic function.
 */
export function computeSmartAlerts(input: SmartAlertsInput): SmartAlertItem[] {
  const todayStr = input.todayStr ?? new Date().toISOString().split('T')[0];
  const next15DaysStr =
    input.next15DaysStr ??
    (() => {
      const d = new Date(todayStr + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + 15);
      return d.toISOString().split('T')[0];
    })();

  const list: SmartAlertItem[] = [];

  // 1. Health / Withdrawal alerts (including unknown withdrawal lock)
  for (const h of input.healthRecords) {
    const a = input.animalMap.get(h.animalId);
    if (h.withdrawalUnknown && h.episodeStatus !== 'closed') {
      list.push({
        id: 'alt_unk_' + h.id,
        category: 'withdrawal',
        severity: 'critical',
        title: 'Retiro Farmacológico Desconocido',
        subtitle: `${h.treatmentName}: No apta para tanque ni beneficio hasta validar ficha o cerrar episodio.`,
        animalTag: a?.earTagCode || h.animalId,
        animalName: a?.name,
        dateOrDays: `Aplicado: ${h.date}`,
        targetTab: 'health'
      });
    }
    if (h.safeMilkDate && h.safeMilkDate >= todayStr) {
      list.push({
        id: 'alt_milk_' + h.id,
        category: 'withdrawal',
        severity: 'critical',
        title: 'Leche en Retiro Farmacológico',
        subtitle: `Tratamiento con ${h.treatmentName}. No enviar al tanque comunal.`,
        animalTag: a?.earTagCode || h.animalId,
        animalName: a?.name,
        dateOrDays: `Libre de fármaco el: ${h.safeMilkDate}`,
        targetTab: 'health'
      });
    }
    if (h.safeMeatDate && h.safeMeatDate >= todayStr) {
      list.push({
        id: 'alt_meat_' + h.id,
        category: 'withdrawal',
        severity: 'critical',
        title: 'Restricción de Faena para Carne',
        subtitle: `Tratamiento con ${h.treatmentName}. Tiempo de carencia activo para beneficio.`,
        animalTag: a?.earTagCode || h.animalId,
        animalName: a?.name,
        dateOrDays: `Apta el: ${h.safeMeatDate}`,
        targetTab: 'health'
      });
    }
  }

  // 2. Dry-off alerts
  for (const r of input.reproEvents) {
    if (r.pregnancyResult === 'pregnant' && r.mandatoryDryOffDate && r.mandatoryDryOffDate <= next15DaysStr) {
      const a = input.animalMap.get(r.animalId);
      const isOverdue = r.mandatoryDryOffDate < todayStr;
      list.push({
        id: 'alt_dry_' + r.id,
        category: 'dry_off',
        severity: isOverdue ? 'critical' : 'warning',
        title: isOverdue ? '¡Secado de Vaca Vencido!' : 'Secado Obligatorio Próximo',
        subtitle: 'Vaca preñada debe cesar ordeño y recibir terapia intramamaria (60 días preparto).',
        animalTag: a?.earTagCode || r.animalId,
        animalName: a?.name,
        dateOrDays: `Fecha límite: ${r.mandatoryDryOffDate}`,
        targetTab: 'reproduction'
      });
    }
  }

  // 3. Calving alerts
  for (const r of input.reproEvents) {
    if (r.pregnancyResult === 'pregnant' && r.projectedCalvingDate && r.projectedCalvingDate <= next15DaysStr) {
      const a = input.animalMap.get(r.animalId);
      list.push({
        id: 'alt_calv_' + r.id,
        category: 'calving',
        severity: 'warning',
        title: 'Parto Inminente (< 15 días)',
        subtitle: 'Trasladar a potrero de maternidad para asistencia 24h y suplementación preparto.',
        animalTag: a?.earTagCode || r.animalId,
        animalName: a?.name,
        dateOrDays: `Parto proyectado: ${r.projectedCalvingDate}`,
        targetTab: 'reproduction'
      });
    }
  }

  // 4. Life stage transitions
  for (const c of input.stageCandidates) {
    list.push({
      id: 'alt_trans_' + c.animal.id,
      category: 'transition',
      severity: 'info',
      title: 'Transición de Etapa Lista',
      subtitle: c.reason,
      animalTag: c.animal.earTagCode,
      animalName: c.animal.name,
      dateOrDays: `${c.ageMonths} meses cumplidos`,
      targetTab: 'animals'
    });
  }

  // 5. Pasture rotation alerts (ready to graze / overdue occupation)
  if (input.pastures && input.pastures.length > 0) {
    list.push(...computePastureAlerts(input.pastures, todayStr));
  }

  // 6. Post-service pregnancy check reminder (TASK-139: 30-60 days after service with no later check)
  const servicesByAnimal = new Map<string, ReproductionEvent>();
  for (const r of input.reproEvents) {
    if (r.eventType === 'insemination' || r.eventType === 'bull_service') {
      const prev = servicesByAnimal.get(r.animalId);
      if (!prev || r.date > prev.date) servicesByAnimal.set(r.animalId, r);
    }
  }
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  for (const [animalId, svc] of servicesByAnimal.entries()) {
    const svcMs = Date.parse(`${svc.date}T00:00:00Z`);
    if (!Number.isFinite(svcMs) || !Number.isFinite(todayMs)) continue;
    const daysSinceSvc = Math.floor((todayMs - svcMs) / 86_400_000);
    if (daysSinceSvc >= 30 && daysSinceSvc <= 60) {
      const hasLaterCheckOrEnd = input.reproEvents.some(
        r =>
          r.animalId === animalId &&
          r.date >= svc.date &&
          (r.eventType === 'pregnancy_check' || r.eventType === 'calving' || r.eventType === 'abortion')
      );
      if (!hasLaterCheckOrEnd) {
        const a = input.animalMap.get(animalId);
        list.push({
          id: `alt_palp_${svc.id}`,
          category: 'heat',
          severity: 'warning',
          title: 'Palpación / Ecografía Pendiente Post-Servicio',
          subtitle: `Han pasado ${daysSinceSvc} días desde el servicio (${svc.date}) sin diagnóstico registrado.`,
          animalTag: a?.earTagCode || animalId,
          animalName: a?.name,
          dateOrDays: `${daysSinceSvc} días post-servicio`,
          targetTab: 'reproduction'
        });
      }
    }
  }

  // 7. Health schedules due within 15 days or overdue (TASK-142)
  if (input.healthSchedules && input.healthSchedules.length > 0) {
    for (const sch of input.healthSchedules) {
      if (!sch.active) continue;
      if (sch.nextDueDate <= next15DaysStr) {
        const overdue = sch.nextDueDate < todayStr;
        list.push({
          id: `alt_sch_${sch.id}`,
          category: 'schedule',
          severity: overdue ? 'critical' : 'warning',
          title: overdue ? `Calendario Vencido: ${sch.name}` : `Próxima Jornada Sanitaria: ${sch.name}`,
          subtitle: `Grupo: ${sch.targetCategory}${sch.productSuggestion ? ` · Sugerido: ${sch.productSuggestion}` : ''}`,
          animalTag: sch.targetCategory,
          dateOrDays: `Programada: ${sch.nextDueDate}`,
          targetTab: 'health'
        });
      }
    }
  }

  // 8. Inventory low-stock and expiration alerts
  if (input.inventoryItems && input.inventoryItems.length > 0) {
    list.push(...computeInventoryAlerts(input.inventoryItems, todayStr));
  }

  // 9. Milk drop anomalies & target sale weight alerts (TASK-144, TASK-145)
  const animalsList = Array.from(input.animalMap.values());
  if (input.milkings && input.milkings.length > 0) {
    for (const drop of detectMilkDropAnomalies(animalsList, input.milkings)) {
      list.push({
        id: `alt_drop_${drop.animalId}_${drop.latestDate}`,
        category: 'production',
        severity: 'warning',
        title: `Caída de leche (-${drop.dropPct}%): ${drop.earTagCode}`,
        subtitle: `Bajó a ${drop.latestLiters} L/día frente a promedio de ${drop.baselineLiters} L. Revisar mastitis o nutrición.`,
        animalTag: drop.earTagCode,
        animalName: drop.name,
        dateOrDays: drop.latestDate,
        targetTab: 'milking',
      });
    }
  }

  for (const tw of detectTargetWeightAlerts(animalsList)) {
    list.push({
      id: `alt_tw_${tw.animalId}`,
      category: 'production',
      severity: 'info',
      title: tw.reached ? `Meta de venta alcanzada (${tw.earTagCode})` : `Próximo a peso de venta (${tw.earTagCode})`,
      subtitle: `Peso actual: ${tw.currentWeightKg} kg / Meta: ${tw.targetSaleWeightKg} kg.`,
      animalTag: tw.earTagCode,
      animalName: tw.name,
      targetTab: 'weights',
    });
  }

  // 10. Climate / rainfall alert (TASK-089)
  const climate = evaluateClimateAlert(input.rainfallLogs, todayStr);
  if (climate?.hasAlert) {
    list.push({
      id: 'alt_climate_7d',
      category: 'climate',
      severity: climate.severity,
      title: climate.title,
      subtitle: climate.detail,
      animalTag: `${climate.rain7dMm} mm / 7d`,
      targetTab: 'pastures',
    });
  }

  return list;
}
