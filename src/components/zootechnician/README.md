# Zootechnician & Biological Efficiency Dashboard

## Overview
Provides technical zootechnical monitoring, Average Daily Gain (ADG / GDP) rankings, lactation curve decline rates post-peak, Body Condition Scoring (BCS 1 to 5), and pasture forage balance insights.

## Interface
- `ZootechnicianDashboard` [`ZootechnicianDashboard.tsx:ZootechnicianDashboard`]: Analytical view rendering ADG top performers, low-gain alarms, lactation persistence curves, and nutritional supplementation recommendations.
- `ZootechnicianDashboardProps` [`ZootechnicianDashboard.tsx:ZootechnicianDashboardProps`]: Props contract accepting `animals`, `weights`, `milkings`, `lots`, `onOpenStageConfig`, and optional `onSelectAnimal`.

## Invariants
- Animals with ADG (`adgGrams`) under 400 g/day are flagged automatically in `lowPerformers` for parasite checks [`ZootechnicianDashboard.tsx:ZootechnicianDashboard`].
- ADG is computed from chronological `WeightRecord` pairs when `>= 2` records exist, or estimated from `currentWeightKg` and `birthDate` assuming a 35 kg birth weight [`ZootechnicianDashboard.tsx:ZootechnicianDashboard`].
- Ideal target Body Condition Score is evaluated in the 3.0 to 3.5 range for breeding and calving readiness [`ZootechnicianDashboard.tsx:ZootechnicianDashboard`].

## Side Effects
- Purely analytical component reading `animals`, `weights`, `milkings`, and `lots` props without persisting direct database mutations; invokes `onOpenStageConfig` and `onSelectAnimal` callbacks on user interaction [`ZootechnicianDashboard.tsx:ZootechnicianDashboard`].

## Verification
- Run: `npm run check`
