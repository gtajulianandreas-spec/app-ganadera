import type { Animal, BreedComposition } from '../types/animal';

export interface BreedValidationResult {
  valid: boolean;
  totalPercentage: number;
  error?: string;
}

export interface PedigreeNode {
  relationLabel: string;
  animalId?: string;
  earTagCode?: string;
  displayName: string;
  breedSummary?: string;
  isExternal: boolean;
  parents?: {
    mother?: PedigreeNode;
    father?: PedigreeNode;
  };
}

/**
 * Validates that breed composition entries have non-empty names, positive percentages,
 * and sum to 100% (within 0.01 rounding tolerance).
 */
export function validateBreedComposition(breeds: BreedComposition[]): BreedValidationResult {
  if (!breeds || breeds.length === 0) {
    return { valid: false, totalPercentage: 0, error: 'Debe registrar al menos una raza.' };
  }

  let total = 0;
  for (const b of breeds) {
    if (!b.breedName || !b.breedName.trim()) {
      return { valid: false, totalPercentage: 0, error: 'Todas las razas deben tener nombre.' };
    }
    if (!Number.isFinite(b.percentage) || b.percentage <= 0 || b.percentage > 100) {
      return {
        valid: false,
        totalPercentage: 0,
        error: `El porcentaje de ${b.breedName} debe ser mayor a 0% y máximo 100%.`,
      };
    }
    total += b.percentage;
  }

  const rounded = Number(total.toFixed(2));
  if (Math.abs(rounded - 100) > 0.01) {
    return {
      valid: false,
      totalPercentage: rounded,
      error: `La composición racial suma ${rounded}%. Debe sumar exactamente 100%.`,
    };
  }

  return { valid: true, totalPercentage: 100 };
}

/**
 * Prevents circular pedigree graphs (A cannot be ancestor of A).
 * Returns true if linking `candidateParentId` as mother/father of `animalId` creates a cycle.
 */
export function wouldCreateGenealogyCycle(
  animalId: string,
  candidateParentId: string | undefined,
  animals: Animal[]
): boolean {
  if (!candidateParentId || !animalId) return false;
  if (candidateParentId === animalId) return true;

  const byId = new Map(animals.map((a) => [a.id, a]));
  const visited = new Set<string>();
  const queue: string[] = [candidateParentId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (currentId === animalId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const curr = byId.get(currentId);
    if (!curr) continue;
    if (curr.motherId) queue.push(curr.motherId);
    if (curr.fatherId) queue.push(curr.fatherId);
  }

  return false;
}

/**
 * Builds up to `maxDepth` (default 3) generations of ancestry for display in AnimalDetailModal.
 */
export function buildPedigreeTree(
  animalId: string,
  animals: Animal[],
  maxDepth: number = 3
): { mother?: PedigreeNode; father?: PedigreeNode } {
  const byId = new Map(animals.map((a) => [a.id, a]));
  const root = byId.get(animalId);
  if (!root || maxDepth <= 0) return {};

  const buildNode = (
    targetId: string | undefined,
    externalName: string | undefined,
    relationLabel: string,
    depthRemaining: number,
    visited: Set<string>
  ): PedigreeNode | undefined => {
    if (!targetId && !externalName) return undefined;

    if (targetId && !visited.has(targetId)) {
      const found = byId.get(targetId);
      if (found) {
        const nextVisited = new Set(visited);
        nextVisited.add(targetId);
        const parents =
          depthRemaining > 1
            ? {
                mother: buildNode(
                  found.motherId,
                  found.motherExternalName,
                  'Madre',
                  depthRemaining - 1,
                  nextVisited
                ),
                father: buildNode(
                  found.fatherId,
                  found.fatherExternalName,
                  'Padre',
                  depthRemaining - 1,
                  nextVisited
                ),
              }
            : undefined;
        return {
          relationLabel,
          animalId: found.id,
          earTagCode: found.earTagCode,
          displayName: found.name ? `${found.earTagCode} · ${found.name}` : found.earTagCode,
          breedSummary: found.breedComposition
            .map((b) => `${b.percentage}% ${b.breedName}`)
            .join(' / '),
          isExternal: false,
          parents: parents?.mother || parents?.father ? parents : undefined,
        };
      }
    }

    return {
      relationLabel,
      displayName: externalName || targetId || 'Desconocido',
      isExternal: true,
    };
  };

  const visitedRoot = new Set<string>([animalId]);
  return {
    mother: buildNode(root.motherId, root.motherExternalName, 'Madre', maxDepth, visitedRoot),
    father: buildNode(root.fatherId, root.fatherExternalName, 'Padre', maxDepth, visitedRoot),
  };
}
