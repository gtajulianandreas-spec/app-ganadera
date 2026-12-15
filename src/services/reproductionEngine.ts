import type { Animal } from '../types/animal';
import type { ReproductionEvent } from '../types/reproduction';

export interface ReproductionKpisSummary {
  eligibleFemalesCount: number;
  pregnantCount: number;
  servicesCount: number;
  confirmedPregnanciesCount: number;
  abortionsCount: number;
  strawsUsedTotal: number;
  pregnancyRatePercent: number | null;
  conceptionRatePercent: number | null;
  abortionRatePercent: number | null;
  servicesPerConception: number | null;
  strawsPerConception: number | null;
  avgCalvingIntervalDays: number | null;
  avgDaysOpen: number | null;
  avgCalvingToFirstServiceDays: number | null;
  avgAgeAtFirstCalvingMonths: number | null;
}

export class ReproductionEngine {
  public static readonly DEFAULT_BOVINE_GESTATION_DAYS = 285;
  public static readonly DEFAULT_DRY_OFF_BEFORE_CALVING_DAYS = 60;

  /**
   * Returns a breed/species suggested gestation duration (Bos taurus ~283d, Bos indicus ~292d)
   * when the farmer opts into breed-specific values instead of the 285-day farm baseline.
   */
  public static getSuggestedBreedGestationDays(
    species: string,
    breedComposition?: Animal['breedComposition']
  ): number {
    if (species === 'buffalo') return 310;
    if (species === 'ovine' || species === 'caprine') return 150;
    if (species === 'porcine') return 114;
    if (species === 'equine') return 335;

    if (breedComposition && breedComposition.length > 0) {
      const zebuBreeds = ['brahman', 'gyr', 'guzerat', 'nelore', 'indubrasil', 'sindi'];
      const hasZebu = breedComposition.some(
        (b) =>
          zebuBreeds.some((z) => b.breedName.toLowerCase().includes(z)) &&
          b.percentage >= 50
      );
      if (hasZebu) return 292;

      const taurusBreeds = ['holstein', 'jersey', 'angus', 'simmental', 'normando', 'charolais', 'pardo', 'brown swiss'];
      const hasTaurus = breedComposition.some(
        (b) =>
          taurusBreeds.some((t) => b.breedName.toLowerCase().includes(t)) &&
          b.percentage >= 50
      );
      if (hasTaurus) return 283;
    }

    return ReproductionEngine.DEFAULT_BOVINE_GESTATION_DAYS;
  }

  /**
   * Returns gestation days using the farmer's explicit override (or farm default 285d for bovines).
   */
  public static getGestationPeriodDays(
    species: string,
    _breedComposition?: Animal['breedComposition'],
    overrideDays?: number
  ): number {
    if (
      typeof overrideDays === 'number' &&
      Number.isFinite(overrideDays) &&
      overrideDays >= 100 &&
      overrideDays <= 400
    ) {
      return Math.round(overrideDays);
    }

    if (species === 'buffalo') return 310;
    if (species === 'ovine' || species === 'caprine') return 150;
    if (species === 'porcine') return 114;
    if (species === 'equine') return 335;

    return ReproductionEngine.DEFAULT_BOVINE_GESTATION_DAYS;
  }

  /**
   * Calculates estimated calving and mandatory dry-off dates.
   */
  public static calculateDates(
    inseminationDateStr: string,
    species: string = 'bovine',
    breedComposition?: Animal['breedComposition'],
    overrideDays?: number
  ): { projectedCalvingDate: string; mandatoryDryOffDate: string; gestationDaysUsed: number } {
    const baseDate = new Date(`${inseminationDateStr}T00:00:00Z`);
    const gestationDaysUsed = this.getGestationPeriodDays(species, breedComposition, overrideDays);

    const calvingDate = new Date(baseDate);
    calvingDate.setUTCDate(calvingDate.getUTCDate() + gestationDaysUsed);

    const dryOffDate = new Date(calvingDate);
    dryOffDate.setUTCDate(
      dryOffDate.getUTCDate() - ReproductionEngine.DEFAULT_DRY_OFF_BEFORE_CALVING_DAYS
    );

    return {
      projectedCalvingDate: calvingDate.toISOString().split('T')[0],
      mandatoryDryOffDate: dryOffDate.toISOString().split('T')[0],
      gestationDaysUsed,
    };
  }

  // Check if a female is in the window for potential recurrent heat (18-24 days post-insemination)
  public static isHeatAlertWindow(lastInseminationDateStr: string): { inWindow: boolean; daysAgo: number } {
    const lastDate = new Date(lastInseminationDateStr);
    const today = new Date();
    const diffTime = Math.abs(today.getTime() - lastDate.getTime());
    const daysAgo = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    const inWindow = daysAgo >= 18 && daysAgo <= 24;
    return { inWindow, daysAgo };
  }

  // Calculate Calving Interval (IEP - Intervalo Entre Partos) in days
  public static calculateCalvingIntervalDays(calvingDates: string[]): number | null {
    if (calvingDates.length < 2) return null;
    const sorted = [...calvingDates].sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    const d1 = new Date(sorted[0]);
    const d2 = new Date(sorted[1]);
    const diffTime = Math.abs(d1.getTime() - d2.getTime());
    return Math.floor(diffTime / (1000 * 60 * 60 * 24));
  }

  /**
   * Computes herd reproductive KPIs with explicit denominators and null-safe intervals.
   */
  public static computeReproductionKpis(
    animals: Animal[],
    reproEvents: ReproductionEvent[]
  ): ReproductionKpisSummary {
    const eligibleFemales = animals.filter(
      (a) =>
        a.status === 'active' &&
        a.gender === 'female' &&
        (a.currentStage === 'adult' || a.currentStage === 'juvenile')
    );
    const eligibleIds = new Set(eligibleFemales.map((a) => a.id));

    const services = reproEvents.filter(
      (r) => r.eventType === 'insemination' || r.eventType === 'bull_service'
    );
    const positiveChecks = reproEvents.filter(
      (r) => r.eventType === 'pregnancy_check' && r.pregnancyResult === 'pregnant'
    );
    const calvings = reproEvents.filter((r) => r.eventType === 'calving');
    const abortions = reproEvents.filter((r) => r.eventType === 'abortion');

    const pregnantAnimalIds = new Set(
      eligibleFemales
        .filter((a) => a.reproductiveStatus === 'prenada_confirmada')
        .map((a) => a.id)
    );
    for (const chk of positiveChecks) {
      if (eligibleIds.has(chk.animalId)) {
        const hasLaterClose = reproEvents.some(
          (e) =>
            e.animalId === chk.animalId &&
            (e.eventType === 'calving' || e.eventType === 'abortion') &&
            e.date >= chk.date
        );
        if (!hasLaterClose) {
          pregnantAnimalIds.add(chk.animalId);
        }
      }
    }

    const strawsUsedTotal = services.reduce((sum, s) => {
      if (s.eventType === 'insemination' || s.serviceProtocol === 'ia_convencional' || s.serviceProtocol === 'iatf') {
        return sum + (typeof s.strawsUsed === 'number' && s.strawsUsed > 0 ? s.strawsUsed : 1);
      }
      return sum + (typeof s.strawsUsed === 'number' ? s.strawsUsed : 0);
    }, 0);

    const confirmedPregnanciesCount = positiveChecks.length;
    const servicesCount = services.length;

    const pregnancyRatePercent =
      eligibleFemales.length > 0
        ? Number(((pregnantAnimalIds.size / eligibleFemales.length) * 100).toFixed(1))
        : null;
    const conceptionRatePercent =
      servicesCount > 0
        ? Number((Math.min(100, (confirmedPregnanciesCount / servicesCount) * 100)).toFixed(1))
        : null;
    const abortionRatePercent =
      confirmedPregnanciesCount > 0
        ? Number(((abortions.length / confirmedPregnanciesCount) * 100).toFixed(1))
        : null;
    const servicesPerConception =
      confirmedPregnanciesCount > 0 && servicesCount > 0
        ? Number((servicesCount / confirmedPregnanciesCount).toFixed(2))
        : null;
    const strawsPerConception =
      confirmedPregnanciesCount > 0 && strawsUsedTotal > 0
        ? Number((strawsUsedTotal / confirmedPregnanciesCount).toFixed(2))
        : null;

    // Intervalos por animal
    const iepList: number[] = [];
    const daysOpenList: number[] = [];
    const calvingToFirstServiceList: number[] = [];
    const firstCalvingAgeMonthsList: number[] = [];

    const byAnimal = new Map<string, ReproductionEvent[]>();
    for (const ev of reproEvents) {
      const list = byAnimal.get(ev.animalId) || [];
      list.push(ev);
      byAnimal.set(ev.animalId, list);
    }

    const animalMap = new Map(animals.map((a) => [a.id, a]));
    const diffDays = (a: string, b: string) =>
      Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000);

    for (const [animalId, evs] of byAnimal.entries()) {
      const sorted = [...evs].sort((a, b) => a.date.localeCompare(b.date));
      const animalCalvings = sorted.filter((e) => e.eventType === 'calving');
      const animalServices = sorted.filter(
        (e) => e.eventType === 'insemination' || e.eventType === 'bull_service'
      );
      const animalPositives = sorted.filter(
        (e) => e.eventType === 'pregnancy_check' && e.pregnancyResult === 'pregnant'
      );

      for (let i = 1; i < animalCalvings.length; i++) {
        const interval = diffDays(animalCalvings[i - 1].date, animalCalvings[i].date);
        if (interval >= 250 && interval <= 900) {
          iepList.push(interval);
        }
      }

      if (animalCalvings.length > 0) {
        const lastCalvDate = animalCalvings[0].date;
        const firstSrvAfter = animalServices.find((s) => s.date > lastCalvDate);
        if (firstSrvAfter) {
          const d = diffDays(lastCalvDate, firstSrvAfter.date);
          if (d >= 15 && d <= 400) calvingToFirstServiceList.push(d);
        }

        const firstPosAfter = animalPositives.find((p) => p.date > lastCalvDate);
        const fertileSrv = firstPosAfter
          ? [...animalServices].reverse().find((s) => s.date > lastCalvDate && s.date <= firstPosAfter.date)
          : undefined;
        if (fertileSrv) {
          const openDays = diffDays(lastCalvDate, fertileSrv.date);
          if (openDays >= 15 && openDays <= 500) daysOpenList.push(openDays);
        }

        const animal = animalMap.get(animalId);
        if (animal?.birthDate) {
          const ageDays = diffDays(animal.birthDate, animalCalvings[0].date);
          if (ageDays >= 450 && ageDays <= 2200) {
            firstCalvingAgeMonthsList.push(Number((ageDays / 30.4375).toFixed(1)));
          }
        }
      }
    }

    const avg = (arr: number[]) =>
      arr.length > 0 ? Number((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(1)) : null;

    return {
      eligibleFemalesCount: eligibleFemales.length,
      pregnantCount: pregnantAnimalIds.size,
      servicesCount,
      confirmedPregnanciesCount,
      abortionsCount: abortions.length,
      strawsUsedTotal,
      pregnancyRatePercent,
      conceptionRatePercent,
      abortionRatePercent,
      servicesPerConception,
      strawsPerConception,
      avgCalvingIntervalDays: avg(iepList),
      avgDaysOpen: avg(daysOpenList),
      avgCalvingToFirstServiceDays: avg(calvingToFirstServiceList),
      avgAgeAtFirstCalvingMonths: avg(firstCalvingAgeMonthsList),
    };
  }
}
