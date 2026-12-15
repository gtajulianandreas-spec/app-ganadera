import type { InventoryItem, InventoryMovement } from '../types/operations';
import type { SmartAlertItem } from '../components/alerts/SmartAlertsModal';

/**
 * Applies an inventory stock movement idempotently by `referenceId`
 * and prevents negative remaining stock.
 */
export function applyInventoryMovement(
  item: InventoryItem,
  movement: InventoryMovement
): { item: InventoryItem; applied: boolean; reason?: string } {
  const qty = Number.isFinite(movement.quantity) ? Math.max(0, movement.quantity) : 0;
  if (qty <= 0 && movement.type !== 'adjustment') {
    return { item, applied: false, reason: 'La cantidad debe ser mayor a 0.' };
  }

  if (
    movement.referenceId &&
    item.movements.some(m => m.referenceId === movement.referenceId)
  ) {
    return { item, applied: false, reason: 'Movimiento duplicado omitido (idempotencia).' };
  }

  let nextStock = item.stock;
  if (movement.type === 'in') {
    nextStock = Number((item.stock + qty).toFixed(3));
  } else if (movement.type === 'out') {
    nextStock = Number(Math.max(0, item.stock - qty).toFixed(3));
  } else {
    nextStock = Number(Math.max(0, qty).toFixed(3));
  }

  return {
    applied: true,
    item: {
      ...item,
      stock: nextStock,
      movements: [...item.movements, { ...movement, quantity: qty }],
      updatedAt: Date.now(),
    },
  };
}

export function computeInventoryAlerts(
  items: InventoryItem[],
  todayStr: string = new Date().toISOString().split('T')[0]
): SmartAlertItem[] {
  const alerts: SmartAlertItem[] = [];
  const next30Date = new Date(`${todayStr}T00:00:00Z`);
  next30Date.setUTCDate(next30Date.getUTCDate() + 30);
  const next30Str = next30Date.toISOString().split('T')[0];

  for (const item of items) {
    if (item.stock <= item.minStock) {
      const isOut = item.stock <= 0;
      alerts.push({
        id: `alt_inv_low_${item.id}`,
        category: 'inventory',
        severity: isOut ? 'critical' : 'warning',
        title: isOut ? `Agotado en almacén: ${item.name}` : `Stock mínimo: ${item.name}`,
        subtitle: `Existencia actual: ${item.stock} ${item.unit} (mínimo ${item.minStock} ${item.unit}). Programa reposición.`,
        animalTag: `${item.stock} ${item.unit}`,
        targetTab: 'inventory',
      });
    }

    if (item.expirationDate && item.expirationDate <= next30Str) {
      const isExpired = item.expirationDate < todayStr;
      alerts.push({
        id: `alt_inv_exp_${item.id}`,
        category: 'inventory',
        severity: isExpired ? 'critical' : 'warning',
        title: isExpired ? `Insumo vencido: ${item.name}` : `Próximo a vencer: ${item.name}`,
        subtitle: `Lote ${item.batchNumber || 'N/A'} · Vence: ${item.expirationDate}. No aplicar si está caducado.`,
        animalTag: item.batchNumber || item.unit,
        dateOrDays: `Vencimiento: ${item.expirationDate}`,
        targetTab: 'inventory',
      });
    }
  }

  return alerts;
}
