import type { Animal } from '../types/animal';

export function calculateTapeWeightKg(
  heartGirthCm: number,
  bodyLengthCm?: number
): { schaefferKg: number; crevatKg: number; recommendedKg: number } {
  const ptMeters = Math.max(0, heartGirthCm) / 100;
  // Crevat formula: P = PT^3 * 80
  const crevatKg = ptMeters > 0 ? Math.round(Math.pow(ptMeters, 3) * 80) : 0;

  // Schaeffer formula: P (lb) = (PT_in^2 * L_in) / 300 -> kg
  let schaefferKg = crevatKg;
  if (heartGirthCm > 0 && bodyLengthCm && bodyLengthCm > 0) {
    const ptIn = heartGirthCm / 2.54;
    const lenIn = bodyLengthCm / 2.54;
    const lbs = (ptIn * ptIn * lenIn) / 300;
    schaefferKg = Math.round(lbs * 0.453592);
  }

  const recommendedKg = bodyLengthCm && bodyLengthCm > 0 ? schaefferKg : crevatKg;
  return { schaefferKg, crevatKg, recommendedKg };
}

/**
 * Temperature-Humidity Index (THI) for bovine heat stress assessment (NRC 1971).
 * THI = (1.8 * T + 32) - ((0.55 - 0.0055 * RH) * (1.8 * T - 26))
 */
export function calculateThi(
  tempCelsius: number,
  relativeHumidityPct: number
): { thi: number; level: 'confort' | 'alerta' | 'moderado' | 'severo'; advice: string } {
  const rh = Math.min(100, Math.max(1, relativeHumidityPct));
  const tF = 1.8 * tempCelsius + 32;
  const rawThi = tF - (0.55 - 0.0055 * rh) * (1.8 * tempCelsius - 26);
  const thi = Number(rawThi.toFixed(1));

  if (thi < 72) {
    return {
      thi,
      level: 'confort',
      advice: 'Zona termoneutral óptima. Mantener manejo y agua fresca habitual.',
    };
  }
  if (thi < 79) {
    return {
      thi,
      level: 'alerta',
      advice: 'Estrés leve: asegurar sombra en potrero y bebederos limpios.',
    };
  }
  if (thi < 89) {
    return {
      thi,
      level: 'moderado',
      advice: 'Estrés moderado: evitar arreos en horas pico, mover franjas al amanecer/tarde.',
    };
  }
  return {
    thi,
    level: 'severo',
    advice: 'Estrés calórico severo: riesgo en fertilidad y consumo. Riego/ventilación y sales electrolíticas.',
  };
}

export function calculateDryMatterRequirement(
  weightKg: number,
  milkLiters: number,
  stage: 'lactante' | 'seca_preparto' | 'levante_ceba'
): { dmKgDay: number; waterLitersDay: number } {
  const w = Math.max(0, weightKg);
  const milk = Math.max(0, milkLiters);
  let dmKgDay = 0;

  if (stage === 'lactante') {
    dmKgDay = w * 0.024 + milk * 0.32;
  } else if (stage === 'seca_preparto') {
    dmKgDay = w * 0.02;
  } else {
    dmKgDay = w * 0.025;
  }

  const waterLitersDay = dmKgDay * 4 + milk * 3;
  return {
    dmKgDay: Number(dmKgDay.toFixed(2)),
    waterLitersDay: Math.round(waterLitersDay),
  };
}

/**
 * Calculates pharmacological withdrawal release date starting from the LAST dose day.
 */
export function calculateMultiDayWithdrawalDate(
  startDateIso: string,
  durationDays: number = 1,
  withdrawalDays: number = 0
): string | undefined {
  if (!withdrawalDays || withdrawalDays <= 0) return undefined;
  const base = new Date(`${startDateIso}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return undefined;
  const treatmentOffset = Math.max(0, Math.round(durationDays) - 1);
  base.setUTCDate(base.getUTCDate() + treatmentOffset + Math.round(withdrawalDays));
  return base.toISOString().split('T')[0];
}

function collectAncestorGenerations(
  rootId: string | undefined,
  animalMap: Map<string, Animal>,
  maxGen: number = 3
): Map<string, number[]> {
  const paths = new Map<string, number[]>();
  if (!rootId) return paths;

  const visit = (id: string | undefined, depth: number) => {
    if (!id || depth > maxGen) return;
    const prev = paths.get(id) || [];
    prev.push(depth);
    paths.set(id, prev);
    const node = animalMap.get(id);
    if (!node) return;
    visit(node.fatherId, depth + 1);
    visit(node.motherId, depth + 1);
  };

  visit(rootId, 0);
  return paths;
}

/**
 * Estimates Wright's inbreeding coefficient F (%) up to 3 ancestral generations.
 */
export function calculateInbreedingEstimate(
  sireId: string | undefined,
  damId: string | undefined,
  animals: Animal[]
): {
  coefficientPct: number;
  sharedAncestors: Array<{ id: string; label: string }>;
  riskLevel: 'ninguno' | 'bajo' | 'alto';
} {
  if (!sireId || !damId) {
    return { coefficientPct: 0, sharedAncestors: [], riskLevel: 'ninguno' };
  }
  if (sireId === damId) {
    return {
      coefficientPct: 50,
      sharedAncestors: [{ id: sireId, label: sireId }],
      riskLevel: 'alto',
    };
  }

  const animalMap = new Map(animals.map(a => [a.id, a]));
  const sireAnc = collectAncestorGenerations(sireId, animalMap, 3);
  const damAnc = collectAncestorGenerations(damId, animalMap, 3);

  let f = 0;
  const sharedAncestors: Array<{ id: string; label: string }> = [];

  for (const [ancId, sireDepths] of sireAnc.entries()) {
    const damDepths = damAnc.get(ancId);
    if (!damDepths) continue;
    const node = animalMap.get(ancId);
    sharedAncestors.push({
      id: ancId,
      label: node ? `${node.earTagCode}${node.name ? ` (${node.name})` : ''}` : ancId,
    });
    for (const n1 of sireDepths) {
      for (const n2 of damDepths) {
        f += Math.pow(0.5, n1 + n2 + 1);
      }
    }
  }

  const coefficientPct = Number(Math.min(50, f * 100).toFixed(2));
  const riskLevel =
    coefficientPct >= 6.25 ? 'alto' : coefficientPct > 0 ? 'bajo' : 'ninguno';

  return { coefficientPct, sharedAncestors, riskLevel };
}
