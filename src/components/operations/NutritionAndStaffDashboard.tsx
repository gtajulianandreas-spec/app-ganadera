import React, { useMemo, useState } from 'react';
import {
  Wheat,
  ClipboardList,
  Users,
  Plus,
  CheckCircle2,
  Trash2,
  X,
  Clock,
} from 'lucide-react';
import type { Farm, Lot } from '../../types/animal';
import type {
  DietIngredient,
  FarmTask,
  FarmTaskCategory,
  NutritionPlan,
  StaffMember,
} from '../../types/operations';
import type { SmartAlertItem } from '../alerts/SmartAlertsModal';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { useToast } from '../../context/ToastContext';
import { evaluateDietBalance } from '../../services/nutritionEngine';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';

interface NutritionAndStaffDashboardProps {
  farm?: Farm;
  currentFarmId: string;
  lots: Lot[];
  nutritionPlans: NutritionPlan[];
  staffTasks: FarmTask[];
  smartAlerts: SmartAlertItem[];
  onRefresh: () => void;
}

export const NutritionAndStaffDashboard: React.FC<NutritionAndStaffDashboardProps> = ({
  farm,
  currentFarmId,
  lots,
  nutritionPlans,
  staffTasks,
  smartAlerts,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'nutrition' | 'tasks' | 'staff'>('nutrition');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Diet builder state
  const [planName, setPlanName] = useState('');
  const [targetGroup, setTargetGroup] = useState('Vacas en Ordeño (Hato)');
  const [targetLotId, setTargetLotId] = useState('');
  const [expectedMilk, setExpectedMilk] = useState('22');
  const [expectedAdg, setExpectedAdg] = useState('');
  const [reserveName, setReserveName] = useState('Ensilaje de Maíz / Avena');
  const [reserveTotalKg, setReserveTotalKg] = useState('12000');
  const [reserveDailyKg, setReserveDailyKg] = useState('350');
  const [ingredients, setIngredients] = useState<DietIngredient[]>([
    {
      name: 'Kikuyo + Trébol en pastoreo',
      group: 'forraje',
      kgFreshPerAnimalDay: 42,
      dryMatterPct: 19,
      crudeProteinPct: 17,
      costPerKg: 140,
    },
    {
      name: 'Concentrado Lechero 18%',
      group: 'concentrado',
      kgFreshPerAnimalDay: 5,
      dryMatterPct: 88,
      crudeProteinPct: 18,
      costPerKg: 2150,
    },
    {
      name: 'Sal mineralizada 8% P',
      group: 'sal_mineral',
      kgFreshPerAnimalDay: 0.15,
      dryMatterPct: 95,
      crudeProteinPct: 0,
      costPerKg: 4800,
    },
  ]);

  // Task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCategory, setTaskCategory] = useState<FarmTaskCategory>('general');
  const [taskPriority, setTaskPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [taskDueDate, setTaskDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [taskAssignedTo, setTaskAssignedTo] = useState('');
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'done'>('all');

  // Staff form state
  const [staffName, setStaffName] = useState('');
  const [staffRoleTitle, setStaffRoleTitle] = useState('Ordeñador / Vaquero');
  const [staffShift, setStaffShift] = useState('Mañana y tarde (AM/PM)');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffWage, setStaffWage] = useState('65000');

  const currency = farm?.currency || 'COP';
  const targetFarmId = currentFarmId !== 'all' ? currentFarmId : farm?.id || 'farm-1';
  const staffMembers = useMemo(() => farm?.staffMembers || [], [farm]);

  const draftPreview = useMemo(
    () =>
      evaluateDietBalance({
        id: 'preview',
        farmId: targetFarmId,
        name: planName || 'Borrador',
        targetGroup,
        status: 'active',
        expectedMilkLiters: expectedMilk ? Number(expectedMilk) : undefined,
        expectedAdgKg: expectedAdg ? Number(expectedAdg) : undefined,
        ingredients,
        reserveTotalKg: reserveTotalKg ? Number(reserveTotalKg) : undefined,
        reserveDailyUseKg: reserveDailyKg ? Number(reserveDailyKg) : undefined,
        updatedAt: Date.now(),
      }),
    [planName, targetGroup, expectedMilk, expectedAdg, ingredients, reserveTotalKg, reserveDailyKg, targetFarmId]
  );

  const handleSaveNutritionPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName.trim()) return;
    const plan: NutritionPlan = {
      id: generateId('nut'),
      farmId: targetFarmId,
      name: planName.trim(),
      targetGroup: targetGroup.trim() || 'Hato general',
      targetLotId: targetLotId || undefined,
      status: 'active',
      expectedMilkLiters: expectedMilk ? Number(expectedMilk) : undefined,
      expectedAdgKg: expectedAdg ? Number(expectedAdg) : undefined,
      ingredients: ingredients.filter(i => i.name.trim() && i.kgFreshPerAnimalDay > 0),
      reserveName: reserveName.trim() || undefined,
      reserveTotalKg: reserveTotalKg ? Number(reserveTotalKg) : undefined,
      reserveDailyUseKg: reserveDailyKg ? Number(reserveDailyKg) : undefined,
      updatedAt: Date.now(),
    };
    try {
      await saveEntityWithOutbox(db.nutritionPlans, 'nutrition_plan', 'create', {
        ...plan,
        version: 1,
      });
      setPlanName('');
      const msg = `Dieta "${plan.name}" guardada (${draftPreview.totalDryMatterKg} kg MS/día).`;
      setFeedback(msg);
      showToast(msg);
      onRefresh();
    } catch (err) {
      const msg = formatSaveError(err, 'No se pudo guardar el plan de nutrición.');
      setFeedback(msg);
      showToast(msg, 'error');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const task: FarmTask = {
      id: generateId('tsk'),
      farmId: targetFarmId,
      title: taskTitle.trim(),
      category: taskCategory,
      priority: taskPriority,
      status: 'pending',
      dueDate: taskDueDate,
      assignedTo: taskAssignedTo || undefined,
      updatedAt: Date.now(),
      version: 1,
    };
    try {
      await saveEntityWithOutbox(db.staffTasks, 'farm_task', 'create', task);
      setTaskTitle('');
      const msg = `Tarea "${task.title}" creada.`;
      setFeedback(msg);
      showToast(msg);
      onRefresh();
    } catch (err) {
      const msg = formatSaveError(err, 'No se pudo crear la tarea.');
      setFeedback(msg);
      showToast(msg, 'error');
    }
  };

  const handleImportAlertsAsTasks = async () => {
    const todayStr = new Date().toISOString().split('T')[0];
    let created = 0;
    try {
      for (const al of smartAlerts.slice(0, 5)) {
        const exists = staffTasks.some(t => t.title === al.title && t.status !== 'done');
        if (exists) continue;
        await saveEntityWithOutbox(db.staffTasks, 'farm_task', 'create', {
          id: generateId('tsk'),
          farmId: targetFarmId,
          title: al.title,
          description: `${al.animalTag ? `${al.animalTag} · ` : ''}${al.subtitle}`,
          category: al.category === 'pasture' ? 'praderas' : al.category === 'withdrawal' ? 'sanidad' : 'reproduccion',
          priority: al.severity === 'critical' ? 'high' : 'medium',
          status: 'pending',
          dueDate: todayStr,
          updatedAt: Date.now(),
          version: 1,
        });
        created += 1;
      }
      const msg =
        created > 0
          ? `Se convirtieron ${created} alertas en tareas asignables.`
          : 'Las alertas prioritarias ya estaban en el Centro de Tareas.';
      setFeedback(msg);
      showToast(msg);
      onRefresh();
    } catch (err) {
      const msg = formatSaveError(err, 'No se pudieron importar las alertas como tareas.');
      setFeedback(msg);
      showToast(msg, 'error');
    }
  };

  const handleToggleTaskStatus = async (task: FarmTask) => {
    const nextStatus: FarmTask['status'] =
      task.status === 'done' ? 'pending' : task.status === 'pending' ? 'in_progress' : 'done';
    try {
      await saveEntityWithOutbox(db.staffTasks, 'farm_task', 'update', {
        ...task,
        status: nextStatus,
        completedAt: nextStatus === 'done' ? Date.now() : undefined,
        updatedAt: Date.now(),
        version: (task.version || 1) + 1,
      });
      onRefresh();
    } catch (err) {
      const msg = formatSaveError(err, 'No se pudo actualizar el estado de la tarea.');
      setFeedback(msg);
      showToast(msg, 'error');
    }
  };

  const handleAddStaffMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm || !staffName.trim()) return;
    const member: StaffMember = {
      id: generateId('stf'),
      name: staffName.trim(),
      roleTitle: staffRoleTitle.trim() || 'Trabajador de campo',
      shift: staffShift.trim() || undefined,
      phone: staffPhone.trim() || undefined,
      dailyWageCop: staffWage ? Number(staffWage) : undefined,
      active: true,
    };
    const updatedFarm: Farm = {
      ...farm,
      staffMembers: [...(farm.staffMembers || []), member],
      updatedAt: Date.now(),
    };
    await saveEntityWithOutbox(db.farms, 'farm', 'update', updatedFarm);
    setStaffName('');
    setStaffPhone('');
    setFeedback(`"${member.name}" agregado al equipo del predio.`);
    onRefresh();
  };

  const handleRemoveStaffMember = async (memberId: string) => {
    if (!farm) return;
    const updatedFarm: Farm = {
      ...farm,
      staffMembers: (farm.staffMembers || []).filter(m => m.id !== memberId),
      updatedAt: Date.now(),
    };
    await saveEntityWithOutbox(db.farms, 'farm', 'update', updatedFarm);
    onRefresh();
  };

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'all') return staffTasks;
    if (taskFilter === 'done') return staffTasks.filter(t => t.status === 'done');
    return staffTasks.filter(t => t.status !== 'done');
  }, [staffTasks, taskFilter]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-lg sm:text-xl font-bold text-[#173B33]">
          Nutrición, Personal y Centro de Tareas
        </h2>
        <p className="text-xs text-[#6B7A74]">
          Raciones y balance nutricional, reservas de ensilaje/heno, equipo de finca y tareas persistentes
        </p>
      </div>

      {feedback && (
        <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-xs font-semibold text-[#2F5D3A] flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'nutrition' as const, label: `Dietas y Reservas (${nutritionPlans.length})`, icon: Wheat },
          { id: 'tasks' as const, label: `Centro de Tareas (${staffTasks.filter(t => t.status !== 'done').length})`, icon: ClipboardList },
          { id: 'staff' as const, label: `Personal y Turnos (${staffMembers.length})`, icon: Users },
        ].map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold border ${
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

      {/* Tab 1: Nutrition */}
      {subTab === 'nutrition' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleSaveNutritionPlan} className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#173B33]">
                Constructor de Ración y Balance Nutricional
              </h3>
              <span className="px-2.5 py-1 rounded-full bg-[#EEF4E3] text-[#2F5D3A] font-bold tabular-nums">
                {draftPreview.totalDryMatterKg} kg MS · {draftPreview.weightedProteinPct}% PC ·{' '}
                {currency} {draftPreview.dailyCostPerAnimal.toLocaleString('es-CO')}/vaca/día
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={planName}
                onChange={e => setPlanName(e.target.value)}
                placeholder="Nombre dieta (ej. Ración Hato Alto)"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                required
              />
              <input
                type="text"
                value={targetGroup}
                onChange={e => setTargetGroup(e.target.value)}
                placeholder="Grupo objetivo"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              />
              <select
                value={targetLotId}
                onChange={e => setTargetLotId(e.target.value)}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              >
                <option value="">Todos los lotes</option>
                {lots.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  step="0.5"
                  value={expectedMilk}
                  onChange={e => setExpectedMilk(e.target.value)}
                  placeholder="L leche"
                  title="Meta litros leche/vaca/día"
                  className="px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                />
                <input
                  type="number"
                  step="0.1"
                  value={expectedAdg}
                  onChange={e => setExpectedAdg(e.target.value)}
                  placeholder="GDP kg"
                  title="Meta ganancia diaria kg/día"
                  className="px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                />
              </div>
            </div>

            {/* Ingredients */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#173B33]">Ingredientes (kg fresco / animal / día)</span>
                <button
                  type="button"
                  onClick={() =>
                    setIngredients(prev => [
                      ...prev,
                      {
                        name: 'Ensilaje de maíz',
                        group: 'conservado',
                        kgFreshPerAnimalDay: 8,
                        dryMatterPct: 32,
                        crudeProteinPct: 8.5,
                        costPerKg: 350,
                      },
                    ])
                  }
                  className="px-2.5 py-1 rounded-[8px] bg-[#FAF6EF] border border-[#E8E0D0] font-bold text-[#0F3D36]"
                >
                  + Agregar ingrediente
                </button>
              </div>
              {ingredients.map((ing, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    type="text"
                    value={ing.name}
                    onChange={e =>
                      setIngredients(prev =>
                        prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                      )
                    }
                    className="col-span-4 px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]"
                  />
                  <select
                    value={ing.group}
                    onChange={e =>
                      setIngredients(prev =>
                        prev.map((r, i) =>
                          i === idx
                            ? { ...r, group: e.target.value as DietIngredient['group'] }
                            : r
                        )
                      )
                    }
                    className="col-span-2 px-1.5 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]"
                  >
                    <option value="forraje">Forraje</option>
                    <option value="concentrado">Concentrado</option>
                    <option value="sal_mineral">Sal mineral</option>
                    <option value="suplemento">Suplemento</option>
                    <option value="conservado">Ensilaje/Heno</option>
                  </select>
                  <input
                    type="number"
                    step="0.05"
                    value={ing.kgFreshPerAnimalDay}
                    onChange={e =>
                      setIngredients(prev =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, kgFreshPerAnimalDay: Number(e.target.value) || 0 } : r
                        )
                      )
                    }
                    title="Kg fresco"
                    className="col-span-2 px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                  />
                  <input
                    type="number"
                    step="1"
                    value={ing.dryMatterPct}
                    onChange={e =>
                      setIngredients(prev =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, dryMatterPct: Number(e.target.value) || 0 } : r
                        )
                      )
                    }
                    title="% MS"
                    className="col-span-1 px-1.5 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.5"
                    value={ing.crudeProteinPct}
                    onChange={e =>
                      setIngredients(prev =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, crudeProteinPct: Number(e.target.value) || 0 } : r
                        )
                      )
                    }
                    title="% PC"
                    className="col-span-1 px-1.5 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                  />
                  <input
                    type="number"
                    step="50"
                    value={ing.costPerKg}
                    onChange={e =>
                      setIngredients(prev =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, costPerKg: Number(e.target.value) || 0 } : r
                        )
                      )
                    }
                    title="Costo/kg"
                    className="col-span-1 px-1.5 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setIngredients(prev => prev.filter((_, i) => i !== idx))}
                    disabled={ingredients.length <= 1}
                    className="col-span-1 text-[#9B3321] disabled:opacity-30 flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Reserves + Efficiency Bar */}
            <div className="p-3 rounded-[14px] bg-[#FAF6EF] border border-[#E8E0D0] grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center">
              <input
                type="text"
                value={reserveName}
                onChange={e => setReserveName(e.target.value)}
                placeholder="Reserva (Ensilaje/Heno)"
                className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
              />
              <input
                type="number"
                value={reserveTotalKg}
                onChange={e => setReserveTotalKg(e.target.value)}
                placeholder="Stock reserva (kg)"
                className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums"
              />
              <input
                type="number"
                value={reserveDailyKg}
                onChange={e => setReserveDailyKg(e.target.value)}
                placeholder="Consumo hato (kg/día)"
                className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums"
              />
              <div className="font-bold text-[#2F5D3A] tabular-nums">
                Autonomía: {draftPreview.reserveAutonomyDays ?? '—'} días · Forr/Conc: {draftPreview.foragePct}%/{draftPreview.concentratePct}%
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-bold"
              >
                Guardar plan nutricional
              </button>
            </div>
          </form>

          {/* Saved Plans */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {nutritionPlans.map(plan => {
              const bal = evaluateDietBalance(plan);
              return (
                <div key={plan.id} className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-bold text-sm text-[#173B33]">{plan.name}</h4>
                      <span className="text-[11px] text-[#6B7A74]">{plan.targetGroup}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#EEF4E3] text-[#2F5D3A] font-bold tabular-nums">
                      {bal.totalDryMatterKg} kg MS · {bal.weightedProteinPct}% PC
                    </span>
                  </div>
                  <div className="text-[11px] text-[#173B33] flex flex-wrap gap-3 tabular-nums">
                    <span>Costo: {currency} {bal.dailyCostPerAnimal.toLocaleString('es-CO')}/día</span>
                    {bal.milkPerKgConcentrate && <span>Eficiencia: {bal.milkPerKgConcentrate} L/kg conc.</span>}
                    {bal.reserveAutonomyDays !== null && <span>Reserva: {bal.reserveAutonomyDays} días</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: Persistent Task Center */}
      {subTab === 'tasks' && (
        <div className="space-y-4 text-xs">
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#173B33]">
                Nueva Tarea Operativa en Predio
              </h3>
              {smartAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={handleImportAlertsAsTasks}
                  className="px-3 py-1.5 rounded-[9px] bg-[#EEF4E3] text-[#2F5D3A] font-bold"
                >
                  Convertir alertas en tareas ({Math.min(5, smartAlerts.length)})
                </button>
              )}
            </div>

            <form onSubmit={handleCreateTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={taskTitle}
                onChange={e => setTaskTitle(e.target.value)}
                placeholder="Ej: Cambiar cerca eléctrica Potrero 3"
                className="sm:col-span-3 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                required
              />
              <select
                value={taskCategory}
                onChange={e => setTaskCategory(e.target.value as FarmTaskCategory)}
                className="sm:col-span-2 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              >
                <option value="general">General</option>
                <option value="praderas">Praderas</option>
                <option value="sanidad">Sanidad</option>
                <option value="reproduccion">Reproducción</option>
                <option value="nutricion">Nutrición</option>
                <option value="mantenimiento">Mantenimiento</option>
              </select>
              <select
                value={taskPriority}
                onChange={e => setTaskPriority(e.target.value as typeof taskPriority)}
                className="sm:col-span-2 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              >
                <option value="high">Prioridad Alta</option>
                <option value="medium">Prioridad Media</option>
                <option value="low">Prioridad Baja</option>
              </select>
              <select
                value={taskAssignedTo}
                onChange={e => setTaskAssignedTo(e.target.value)}
                className="sm:col-span-2 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              >
                <option value="">Sin asignar</option>
                {staffMembers.map(m => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
              <div className="sm:col-span-3 flex items-center gap-1.5 min-w-0">
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={e => setTaskDueDate(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-bold shrink-0"
                >
                  Crear
                </button>
              </div>
            </form>
          </div>

          <div className="flex gap-2">
            {[
              { id: 'all' as const, label: `Todas (${staffTasks.length})` },
              { id: 'pending' as const, label: `Pendientes (${staffTasks.filter(t => t.status !== 'done').length})` },
              { id: 'done' as const, label: `Resueltas (${staffTasks.filter(t => t.status === 'done').length})` },
            ].map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTaskFilter(f.id)}
                className={`px-3 py-1 rounded-[8px] font-semibold ${
                  taskFilter === f.id
                    ? 'bg-[#0F3D36] text-[#FFFDF9]'
                    : 'bg-[#FFFDF9] border border-[#E8E0D0] text-[#6B7A74]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {filteredTasks.length === 0 ? (
              <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-6 text-center text-[#6B7A74] italic">
                No hay tareas en esta vista.
              </div>
            ) : (
              filteredTasks.map(task => (
                <div
                  key={task.id}
                  className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[14px] p-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`font-bold ${
                          task.status === 'done' ? 'line-through text-[#6B7A74]' : 'text-[#173B33]'
                        }`}
                      >
                        {task.title}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#FAF6EF] border border-[#E8E0D0] text-[10px] font-semibold uppercase">
                        {task.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6B7A74] mt-0.5">
                      <Clock className="w-3 h-3 inline mr-1" />
                      Vence: {task.dueDate}
                      {task.assignedTo ? ` · Resp: ${task.assignedTo}` : ''}
                      {task.description ? ` · ${task.description}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleTaskStatus(task)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-[9px] font-bold shrink-0 ${
                      task.status === 'done'
                        ? 'bg-[#EEF4E3] text-[#2F5D3A]'
                        : task.status === 'in_progress'
                        ? 'bg-[#FDF3DC] text-[#7D5708]'
                        : 'bg-[#0F3D36] text-[#FFFDF9]'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {task.status === 'done'
                        ? 'Resuelta'
                        : task.status === 'in_progress'
                        ? 'En curso'
                        : 'Pendiente'}
                    </span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Staff & Shifts */}
      {subTab === 'staff' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleAddStaffMember} className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            <input
              type="text"
              value={staffName}
              onChange={e => setStaffName(e.target.value)}
              placeholder="Nombre trabajador *"
              className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              required
            />
            <input
              type="text"
              value={staffRoleTitle}
              onChange={e => setStaffRoleTitle(e.target.value)}
              placeholder="Cargo (Mayordomo, Ordeñador)"
              className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
            />
            <input
              type="text"
              value={staffShift}
              onChange={e => setStaffShift(e.target.value)}
              placeholder="Turno / horario"
              className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
            />
            <input
              type="number"
              value={staffWage}
              onChange={e => setStaffWage(e.target.value)}
              placeholder="Jornal COP"
              className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-[10px] bg-[#C8602F] text-[#FFFDF9] font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> Agregar trabajador
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {staffMembers.length === 0 ? (
              <div className="md:col-span-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-6 text-center text-[#6B7A74] italic">
                Aún no hay trabajadores registrados en este predio.
              </div>
            ) : (
              staffMembers.map(member => {
                const assignedCount = staffTasks.filter(t => t.assignedTo === member.name).length;
                const doneCount = staffTasks.filter(
                  t => t.assignedTo === member.name && t.status === 'done'
                ).length;
                return (
                  <div
                    key={member.id}
                    className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <h4 className="font-bold text-sm text-[#173B33]">{member.name}</h4>
                      <p className="text-[11px] text-[#6B7A74]">
                        {member.roleTitle} {member.shift ? `· ${member.shift}` : ''}
                      </p>
                      <p className="text-[11px] text-[#2F5D3A] font-semibold mt-1 tabular-nums">
                        {member.dailyWageCop ? `Jornal: ${currency} ${member.dailyWageCop.toLocaleString('es-CO')} · ` : ''}
                        Tareas: {doneCount}/{assignedCount} completadas
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveStaffMember(member.id)}
                      className="p-1.5 rounded-lg text-[#9B3321] hover:bg-[#FBE4DF]"
                      title="Quitar del equipo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
