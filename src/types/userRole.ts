export type UserRole =
  | 'owner'         // Propietario: control total, incluso borrar finca, transferir y gestionar miembros
  | 'admin'         // Administrador: control operativo completo excepto eliminar/transferir la finca
  | 'zootechnician' // Zootecnista: curvas de crecimiento, ganancia diaria (GDP), transición de etapas y genética
  | 'investor'      // Inversionista: valoración del hato, patrimonio, ingresos/costos consolidados y KPIs
  | 'veterinarian'  // Veterinario: tratamientos, sanidad, dosis, retiros farmacológicos y reproducción (sin finanzas)
  | 'worker';       // Mayordomo / Trabajador: registro rápido de campo, ordeño y pesaje (sin finanzas ni borrado)

export interface UserRoleInfo {
  id: UserRole;
  title: string;
  shortLabel: string;
  badgeColor: string;
  description: string;
  primaryFocus: string;
}

export const USER_ROLES: Record<UserRole, UserRoleInfo> = {
  owner: {
    id: 'owner',
    title: 'Propietario / Titular',
    shortLabel: 'Propietario',
    badgeColor: 'bg-emerald-900/10 text-[#0F3D36] border-[#0F3D36]/30',
    description: 'Control absoluto de la finca, transferencia, borrado, miembros y finanzas.',
    primaryFocus: 'Propiedad, Equipo y Estrategia'
  },
  admin: {
    id: 'admin',
    title: 'Administrador de Finca',
    shortLabel: 'Admin',
    badgeColor: 'bg-ranch-100 text-ranch-800 border-ranch-300',
    description: 'Gestión operativa, finanzas, inventarios y configuraciones (sin eliminar ni transferir finca).',
    primaryFocus: 'Gestión Integral y Operación'
  },
  zootechnician: {
    id: 'zootechnician',
    title: 'Zootecnista / Asesor Técnico',
    shortLabel: 'Zootecnista',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    description: 'Enfoque en ganancia de peso (GDP), curvas de lactancia, etapas de crecimiento y genética.',
    primaryFocus: 'Crecimiento, Nutrición y Genética'
  },
  investor: {
    id: 'investor',
    title: 'Inversionista / Socio Capitalista',
    shortLabel: 'Inversionista',
    badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    description: 'Visualización ejecutiva de patrimonio en ganado, retorno de inversión y reportes consolidados.',
    primaryFocus: 'Valoración del Hato y Rentabilidad'
  },
  veterinarian: {
    id: 'veterinarian',
    title: 'Médico Veterinario',
    shortLabel: 'Veterinario',
    badgeColor: 'bg-rose-100 text-rose-800 border-rose-300',
    description: 'Control de tratamientos, dosis exactas, vacunas, retiros de leche/carne y chequeos reproductivos.',
    primaryFocus: 'Sanidad, Retiros y Reproducción'
  },
  worker: {
    id: 'worker',
    title: 'Mayordomo / Operario de Finca',
    shortLabel: 'Mayordomo',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
    description: 'Entrada rápida de datos en potrero, lectura de chips/chapetas, registro de pesaje y ordeño diario.',
    primaryFocus: 'Operación Diaria y Campo'
  }
};
