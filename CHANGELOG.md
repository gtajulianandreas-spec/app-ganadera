# Changelog — MUUMORIA (`app-ganadera`)

Todos los cambios relevantes de **MUUMORIA** (versión `1.0.0`, PWA ganadera offline-first) se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/).

---

## [1.0.0] — 2026-12-15 (`dfd87c5`)

Detalle archivo por archivo de los **74 archivos** incluidos en la entrega integral de arquitectura multiusuario RBAC offline-first y las **Fases 0 a 5** del roadmap ganadero (**31 archivos nuevos** y **43 modificados**; `+18 887 / -685` líneas).

### 1. Backend API, RBAC y Migración SQL (10 archivos)

1. **`db/migrations/003_rbac_invites_sync_and_audit.sql` [Nuevo]** — Esquema SQL para membresías por rol (`owner`, `admin`, `worker`, `veterinarian`), códigos de invitación de finca sin correo obligatorio, cuentas por dispositivo (`is_device_account`, `device_label`), mezcla por campo con versión lógica/revisión y tabla de auditoría (`sync_audit_log`) con función `is_farm_manager`.
2. **`api/_lib/rbac.ts` [Nuevo]** — Matriz de permisos por rol (`FarmRole`), verificación de lectura/escritura (`canReadEntityType`, `canWriteEntityType`), detección de conflictos en campos críticos (`CriticalFieldConflict`) y función `mergeMasterPayload` para mezcla por campo en fichas maestras y registro *append-only* de eventos.
3. **`api/_handlers/sync/team.ts` [Nuevo]** — Endpoints de gestión de equipo y código de finca (`handleMembers`, `handleInvites`, `handleJoinCode`, `handleAuditLog`) para invitar sin correo, unirse por código, cambiar roles y consultar auditoría.
4. **`api/sync/[action].ts` [Modificado]** — Enrutamiento consolidado de las nuevas acciones de sincronización (`members`, `invites`, `join-code`, `audit-log`) junto a `pull` y `push`.
5. **`api/_handlers/sync/push.ts` [Modificado]** — Validación estricta de permisos RBAC en servidor antes de aceptar mutaciones, manejo de conflictos por campo crítico y protección contra restauración indebida de borrados lógicos.
6. **`api/_handlers/sync/pull.ts` [Modificado]** — Filtrado por `farm_id` y aplicación de `canReadEntityType` para ocultar datos financieros a roles restringidos (como veterinario y trabajador de campo) durante la descarga incremental.
7. **`api/_lib/session.ts` [Modificado]** — Soporte en `AuthenticatedSession` para usuarios sin correo obligatorio (`email: string | null`), `isDeviceAccount` y `deviceLabel`.
8. **`api/_handlers/auth/session.ts` [Modificado]** — Exposición de `isDeviceAccount` y `deviceLabel` en el endpoint de sesión activa.
9. **`api/_handlers/account/profile.ts` [Modificado]** — Guarda segura cuando `session.email` es `null` al comparar o actualizar correo en cuentas por dispositivo.
10. **`api/_tests/rbac.sync.test.ts` [Nuevo]** — Pruebas unitarias en servidor para `mergeMasterPayload`, conflictos en campos críticos y verificación de permisos RBAC por entidad y rol.

---

### 2. Tipos y Modelos de Datos (9 archivos)

11. **`src/types/animal.ts` [Modificado]** — Extensión de `Farm`, `Animal` y `Pasture`: perfil productivo (`exploitationModality`, `productionStages`, `farmPurpose`, `gestationDaysDefault = 285`), estados productivos detallados cundiboyacenses (ternera lactante, levante, novilla preservicio/servida/preñada, vaca lactante/horro/preparto, novillo de ceba), tatuaje/hierro, genealogía (`BreedComposition`), potreros con fanegadas/cerca eléctrica/forrajes y campos opcionales de Fase 5 (`sustainabilityProfile`, `ndviRecords`, `iotCollarReadings`, `whatsappConfig`).
12. **`src/types/production.ts` [Modificado]** — Razones de descarte de leche (`MilkDiscardReason`: `retiro_medicamento`, `mastitis`, `calostro`, `otro`) e hitos de pesaje (`WeightMilestone`: `nacimiento`, `inicial`, `destete`, `ano`, `periodico`, `venta`).
13. **`src/types/reproduction.ts` [Modificado]** — Nuevos protocolos de servicio (`ServiceProtocol`: `ia_convencional`, `iatf`, `monta_natural`, `te_fiv`), desenlace materno (`MaternalOutcome`: `sana`, `retenida`, `complicada`, `fallecida`) y tipos ampliados de evento reproductivo.
14. **`src/types/finance.ts` [Modificado]** — Categorías contables detalladas (nómina y parafiscales, concentrado, sal mineralizada, suplementos, mantenimiento de equipos, energía, combustibles, medicamentos, fertilizantes, control de plagas/malezas, obreros extras, venta de genética/estiércol), flujo de caja real (`cashFlowIn`, `cashFlowOut`, `netCashFlow`) y volumen de leche descartada vs. comercializable.
15. **`src/types/financePro.ts` [Nuevo]** — Tipos para prorrateo de costos (`CostAllocationRules`), cuentas por cobrar/pagar (`AccountReceivablePayable`), registros de lluvias (`RainfallRecord`), inventarios de cierre y guías de movilización ICA (`IcaMobilizationGuide`).
16. **`src/types/operations.ts` [Nuevo]** — Tipos para bodega de insumos y movimientos (`InventoryCategory`, `InventoryItem`, `InventoryMovement`), planes nutricionales (`NutritionPlan`), tareas de personal (`StaffMember`, `StaffTask`) y calendario sanitario (`HealthSchedule`).
17. **`src/types/ecosystem.ts` [Nuevo]** — Tipos de Fase 5: sistemas de manejo de estiércol (`ManureManagementSystem`), `SustainabilityProfile`, `NdviPastureRecord`, `CollarTelemetryRecord` y `WhatsAppNotificationConfig`.
18. **`src/types/sync.ts` [Modificado]** — Modelos locales de sincronización (`SyncCursorRecord`, `SyncConflictRecord`, `PendingReviewRecord`) y soporte de versiones de campo.
19. **`src/types/userRole.ts` [Modificado]** — Adición del rol `owner` (*Propietario / Titular*) diferenciado de `admin`, y restricción explícita de finanzas y borrado para `veterinarian` y `worker`.

---

### 3. Base de Datos Local (Dexie/IndexedDB) y Motor de Sincronización (6 archivos)

20. **`src/db/index.ts` [Modificado]** — Evolución del esquema Dexie a **versión 5**, incorporando tablas `syncCursors`, `syncConflicts`, `pendingReviews`, `localMedia` (medios pesados locales), `inventoryItems`, `nutritionPlans`, `staffTasks` y `healthSchedules`.
21. **`src/db/mutations.ts` [Modificado]** — Helpers de escritura offline (`saveEntityWithOutbox`, `stripHeavyMediaForOutbox`) que extraen imágenes pesadas hacia `db.localMedia` para aligerar el *outbox* de sincronización y registrar metadatos por campo/reloj lógico.
22. **`src/db/backup.ts` [Modificado]** — Exportación e importación de respaldos JSON compatible con las nuevas tablas operativas (Fase 3), medios locales, registros de sincronización y configuración de respaldo automático periódico.
23. **`src/db/seed.ts` [Modificado]** — Datos semilla realistas de la región cundiboyacense (finca con gestación base `285` días, potreros de kikuyo/raigrás/trébol, cargas y limpieza de tablas nuevas en reinicios).
24. **`src/sync/engine.ts` [Modificado]** — Motor de sincronización (`FarmMembershipSummary`) con preservación de fotografías locales al recibir cambios del servidor, manejo de cursores por tabla, detección de conflictos y soporte para equipos por finca.
25. **`src/context/AuthContext.tsx` [Modificado]** — Adaptación del contexto de usuario para aceptar `email: string | null`, `isDeviceAccount` y `deviceLabel` en cuentas creadas por código de finca.

---

### 4. Servicios y Motores de Negocio (15 archivos)

26. **`src/services/farmProfileService.ts` [Nuevo]** — Resolución dinámica de capacidades por perfil productivo de la finca (`resolveFarmProfileCapabilities`) y control de acceso financiero en interfaz (`canRoleViewFinances`).
27. **`src/services/genealogyService.ts` [Nuevo]** — Construcción de árbol genealógico multinivel (`PedigreeNode`), validación de composición racial (`BreedValidationResult`), cálculo de consanguinidad y detección de cruces padre/madre inválidos.
28. **`src/services/reproductionEngine.ts` [Modificado]** — Gestación bovina por defecto a **285 días** (sobrescribible), resumen ampliado (`ReproductionKpisSummary`: pajillas/concepción, días abiertos, intervalo entre partos, primer servicio posparto) y soporte de razas *Bos taurus* / *Bos indicus*.
29. **`src/services/productionAnalytics.ts` [Nuevo]** — Curvas reales de lactancia por vaca, días en leche (DEL), persistencia láctea, **proyección normalizada a 305 días** (`buildLactationSummaries`) y métricas de ganancia diaria de peso (`computeWeightMetrics`).
30. **`src/services/herdIntelligenceService.ts` [Nuevo]** — Detección local (costo 0 en API IA) de caídas bruscas de producción láctea ≥20% (`detectMilkDropAnomalies`), auditoría de inconsistencias (`detectDataInconsistencies`) y parseo de comandos dictados a borradores de evento (`parseVoiceCommandToDraft`).
31. **`src/services/alertsEngine.ts` [Modificado]** — Ampliación del motor de alertas con categorías `pasture` (rotación de potreros), `inventory` (stock mínimo y vencimientos), `schedule` (calendario sanitario), `production` y `climate` (estrés térmico).
32. **`src/services/pastureEngine.ts` [Nuevo]** — Conversión oficial `FANEGADA_TO_HECTARES = 0.64`, cálculo de capacidad de carga animal por aforo, estado de descanso/ocupación y alertas de potreros.
33. **`src/services/nutritionEngine.ts` [Nuevo]** — Balance nutricional de raciones (`evaluateDietBalance`, `DietBalanceSummary`) según requerimiento de materia seca, proteína y costo diario por lote/etapa.
34. **`src/services/inventoryService.ts` [Nuevo]** — Aplicación transaccional de entradas y salidas de bodega (`applyInventoryMovement`), stock mínimo y alertas por vencimiento cercano de medicamentos/insumos.
35. **`src/services/calculatorsEngine.ts` [Nuevo]** — Calculadoras zootécnicas offline: peso estimado por perímetro torácico (`calculateTapeWeightKg`), índice temperatura-humedad (`calculateThi`), dosificación veterinaria por peso vivo, carga animal y punto de equilibrio.
36. **`src/services/financialEngine.ts` [Modificado]** — Cálculo de economía unitaria lechera y cárnica descontando leche descartada, prorrateo configurable por centro de costo (`CostAllocationRules`), rentabilidad por lote/animal y flujo de caja operativo.
37. **`src/services/reportExportService.ts` [Nuevo]** — Generador de reportes imprimibles y PDF con estilo MUUMORIA (`buildPrintableReportHtml`) para hato, finanzas, sanidad, pesajes y guías ICA.
38. **`src/services/excelService.ts` [Modificado]** — Actualización de importación y exportación Excel con soporte de campos nuevos (tatuaje/hierro, estado productivo cundiboyacense, categorías financieras detalladas y potreros).
39. **`src/services/hardwareAdapterService.ts` [Nuevo]** — Parseo de tramas de báscula en kg/lb (`parseScaleWeightFrame`), lectura real vía Web Bluetooth GATT `0x181D` y Web Serial (`readWeightFromHardwareScale`), importador CSV idempotente de collares/ordeño/estación meteorológica (`parseIotTelemetryCsv`) y generador SVG de etiquetas QR offline (`buildAnimalQrSvg`).
40. **`src/services/sustainabilityEngine.ts` [Nuevo]** — Balance ambiental (`calculateEnvironmentalFootprint`: emisiones brutas IPCC, reducción por biodigestor/compostaje, captura silvopastoril, intensidades y grado A–D), pronóstico de vigor y días a pastoreo por NDVI + lluvias (`evaluateNdviAndPastureForecast`) y resumen WhatsApp condicionado a *opt-in* (`buildWhatsAppDailyBrief`).

---

### 5. Componentes de Interfaz y Navegación (27 archivos)

41. **`src/App.tsx` [Modificado]** — Integración de las nuevas vistas (`daily`, `pastures`, `nutrition`, `inventory`, `calculators`, `ica`, `ecosystem`), filtrado de capacidades según perfil productivo y permisos RBAC por rol.
42. **`src/components/layout/Sidebar.tsx` [Modificado]** — Reorganización de navegación lateral por grupos operativos, financieros, normativos y acceso directo a **IoT y Sostenibilidad** (`ecosystem`).
43. **`src/components/layout/Navbar.tsx` [Modificado]** — Títulos y *breadcrumbs* para todas las pestañas nuevas de Fases 2–5.
44. **`src/components/layout/MobileTabBar.tsx` [Modificado]** — Adaptación del cajón móvil (`Más`) y accesos rápidos para operar todas las vistas en pantalla pequeña sin desbordamiento.
45. **`src/components/roles/RoleDashboardBanner.tsx` [Modificado]** — Soporte para rol `owner`, resumen contextual del perfil de finca (`resolveFarmProfileCapabilities`) y restricciones según rol activo.
46. **`src/components/farms/CreateFarmModal.tsx` [Modificado]** — Selección de sistema productivo, etapas, modalidad de explotación, conversión área hectáreas/fanegadas y días de gestación por defecto (`285` días editables).
47. **`src/components/farms/TeamAndSyncModal.tsx` [Nuevo]** — Panel de gestión de miembros, códigos de invitación, unión rápida sin correo, resolución de conflictos en campos críticos (`syncConflicts`) y visor de auditoría.
48. **`src/components/backup/BackupRestoreModal.tsx` [Modificado]** — Control de almacenamiento local de fotografías (`storedIds`), respaldo completo con medios opcionales y programación de copias automáticas locales.
49. **`src/components/bulk/BulkManagerModal.tsx` [Modificado]** — Ampliación del gestor masivo con pestañas para movimientos de lote, importación/exportación Excel y registro masivo de eventos sanitarios o pesajes.
50. **`src/components/animals/AnimalList.tsx` [Modificado]** — Filtro para incluir animales inactivos/vendidos/descartados, estados productivos actualizados y exportación directa a reporte PDF.
51. **`src/components/animals/CreateAnimalModal.tsx` [Modificado]** — Campos de tatuaje, hierro, raza compuesta, genealogía padre/madre, origen de servicio (`IA`, `T.E.`, `Monta natural`) y almacenamiento local de foto comprimida.
52. **`src/components/animals/AnimalDetailModal.tsx` [Modificado]** — Ficha 360° con árbol genealógico visual, rentabilidad individual, historial completo por lactancia, acciones rápidas y botón **Tarjeta QR** en cabecera para descarga/impresión offline.
53. **`src/components/production/MilkRecordsView.tsx` [Modificado]** — Registro de ordeños con manejo de leche descartada por retiro/mastitis/calostro, curva a 305 días, exportación PDF/Excel y analítica de hato lechero.
54. **`src/components/production/WeightRecordsView.tsx` [Modificado]** — Hitos de pesaje (nacimiento, destete, año, venta), cálculo de GDP e integración de botones reales **Bluetooth (BLE)** y **USB / Serial** con mensajes honestos de conexión/error.
55. **`src/components/reproduction/ReproductionDashboard.tsx` [Modificado]** — Tablero reproductivo completo con protocolo `IA`/`IATF`/`T.E.`, parto normal/retenido/complicado, días abiertos, IEP, pajillas/concepción y fecha probable de parto calculada a 285 días.
56. **`src/components/health/HealthRecordsView.tsx` [Modificado]** — Subpestañas de eventos clínicos, calendario sanitario programado (`healthSchedules`) y cuarentena, signos clínicos y descuento automático de inventario de medicamentos.
57. **`src/components/alerts/SmartAlertsModal.tsx` [Modificado]** — Filtros y tarjetas visuales para las nuevas categorías de alerta (`Potreros`, `Almacén`, `Calendario`, `Producción`, `Clima`).
58. **`src/components/zootechnician/ZootechnicianDashboard.tsx` [Modificado]** — Gráficas interactivas (`Recharts`) de lactancias reales por vaca, DEL, persistencia y proyección a 305 días integrada con `productionAnalytics`.
59. **`src/components/ai/CattleAiChatModal.tsx` [Modificado]** — Auditoría automática local del hato (`0 consumo IA`), captura de comandos por voz convertidos a borrador confirmable y advertencias obligatorias de validación veterinaria.
60. **`src/components/dashboard/DailyOperationsDashboard.tsx` [Nuevo]** — Tablero operativo del día con KPIs inmediatos, alertas prioritarias, lluvias recientes, tareas de personal y accesos rápidos.
61. **`src/components/pastures/PasturesDashboard.tsx` [Nuevo]** — Módulo completo de potreros: mapa/tarjetas con área en hectáreas o fanegadas, cerca eléctrica vs. fija, aforos, rotaciones, fertilización, control de malezas/plagas, riego, labores culturales y registro pluviométrico.
62. **`src/components/operations/NutritionAndStaffDashboard.tsx` [Nuevo]** — Gestión de raciones nutricionales balanceadas por grupo y asignación/seguimiento de tareas del equipo de campo.
63. **`src/components/inventory/InventoryDashboard.tsx` [Nuevo]** — Control de almacén (concentrados, sales, medicamentos, fertilizantes, semen/pajillas), kardex de entradas/salidas y alertas de stock mínimo o vencimiento.
64. **`src/components/calculators/CalculatorsHub.tsx` [Nuevo]** — Centro unificado de calculadoras ganaderas (cinta métrica/peso, dosificación veterinaria, índice THI, carga por potrero y punto de equilibrio).
65. **`src/components/finance/FinancialDashboard.tsx` [Modificado]** — Contabilidad ganadera integral: rubros cundiboyacenses detallados, cuentas por cobrar/pagar, prorrateo de costos, flujo de caja real vs. utilidad contable y exportación PDF/Excel.
66. **`src/components/compliance/IcaTraceabilityView.tsx` [Nuevo]** — Trazabilidad y cumplimiento ICA Colombia (registro sanitario oficial, trazabilidad de eventos por animal y emisión/historial de guías sanitarias de movilización).
67. **`src/components/ecosystem/EcosystemDashboard.tsx` [Nuevo]** — Tablero de Fase 5 con 3 subpestañas: **Sostenibilidad y Carbono**, **Satélite NDVI y Predicción** e **IoT, Telemetría y WhatsApp** (importador CSV idempotente con ejemplo y resumen diario opt-in).

---

### 6. Pruebas Unitarias (7 archivos)

68. **`src/db/__tests__/db.test.ts` [Modificado]** — Actualización de validación de esquema Dexie a versión `5`, comprobando tablas de sincronización (`syncCursors`, `syncConflicts`, `pendingReviews`), `localMedia` y tablas operativas de Fase 3.
69. **`src/services/__tests__/engines.test.ts` [Modificado]** — Ajuste de prueba de gestación bovina por defecto a `285` días (sobrescribible) y pruebas para `farmProfileService` y `stripHeavyMediaForOutbox`.
70. **`src/services/__tests__/phase1.test.ts` [Nuevo]** — Pruebas unitarias para árbol genealógico, validación de composición racial, estados productivos y manejo local de medios.
71. **`src/services/__tests__/phase2.test.ts` [Nuevo]** — Pruebas unitarias de lactancia a 305 días, métricas reproductivas (IEP, días abiertos, pajillas/concepción) e inteligencia local del hato.
72. **`src/services/__tests__/phase3.test.ts` [Nuevo]** — Pruebas unitarias de conversión de fanegadas/aforos en potreros, balance nutricional, movimientos de inventario y calculadoras técnicas (cinta métrica, THI).
73. **`src/services/__tests__/phase4.test.ts` [Nuevo]** — Pruebas unitarias de contabilidad unitaria, prorrateo de costos, flujo de caja y generación de reportes HTML/PDF.
74. **`src/services/__tests__/phase5.test.ts` [Nuevo]** — Pruebas unitarias de lectura/parseo de básculas kg/lb, SVG QR determinístico, importación CSV idempotente (`collar`, `milking_meter`, `weather`), huella de carbono/silvopastoreo, pronóstico NDVI y bloqueo de enlace WhatsApp sin opt-in.

---

## [0.9.0] — 2026-12-01

### Agregado y Mejorado — Suscripciones, Precios COP/USD y Endurecimiento de Sincronización
- **Planes, precios y moneda automática (`e29e5eb`, `7bd5e86`)**: catálogo configurable de suscripción mensual (`3.50 USD`), anual (`30 USD`) y *lifetime* (`90 USD`) con equivalente automático en COP para usuarios en Colombia y USD en el exterior, periodo de gracia offline (`jose`), tope de cuota para IA y cumplimiento con tiendas de aplicaciones.
- **Seguridad e integridad de sincronización (`89208fa`, `4158097`)**: prevención de secuestro de fincas y resurrección de registros eliminados, recuperación del outbox en estado `in_flight`, bloqueo entre pestañas, aislamiento multi-tenant y contratos de arquitectura.

---

## [0.8.0] — 2026-11-29 – 2026-11-30

### Cambiado — Identidad MUUMORIA, Rediseño Agro-Premium y Cumplimiento Legal
- **Identidad visual MUUMORIA (`2489892`, `f9cbf67`, `e9d845a`, `d51adad`)**: integración de logotipo oficial, manifiesto PWA, paleta agro-premium (`#FAF6EF`, `#0F3D36`, `#C8602F`), KPIs de inventario, accesibilidad y diseño responsive.
- **Multimedia y estabilidad (`e65da5b`, `e934351`, `21f779b`)**: retratos de razas bovinas en primer plano libres de derechos, correcciones de SQL en panel administrativo, etiqueta de origen de pesaje y prevención de bloqueo al cambiar de *tenant* en IndexedDB.
- **Privacidad y términos (`14f68d3`)**: endurecimiento en el manejo de datos de autenticación y páginas públicas de Política de Privacidad y Términos de Uso.

---

## [0.7.0] — 2026-11-23 – 2026-11-27

### Agregado — Base de Autenticación, RLS Multi-Tenant y Arquitectura Core
- **Infraestructura inicial y seguridad (`8b3a8a0`, `f23dd00`, `9ebc658`, `503313a`, `b899f8d`, `3730819`)**: identidad visual inicial, sistema de autenticación seguro, Row-Level Security (RLS) multi-tenant sobre Neon PostgreSQL, consolidación de funciones serverless en Vercel, refactorización core y auditoría técnica integral (etapas 0 a 4).
