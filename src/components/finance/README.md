# Financial Ledgers & Investor Portfolio Views

## Overview
Calculates unit economics (cost per liter of milk, cost per kg of beef, profit margins, break-even volume), renders income vs. cost charts and transaction ledgers, and presents an executive portfolio view of herd capital valuation.

## Interface
- `FinancialDashboard` (`[FinancialDashboard.tsx:FinancialDashboard]`): Income/expense cash flow manager accepting `FinancialDashboardProps` (`[FinancialDashboard.tsx:FinancialDashboardProps]`), rendering unit economics KPIs, Recharts bar charts, ledger table, and a transaction creation modal.
- `InvestorPortfolioView` (`[InvestorPortfolioView.tsx:InvestorPortfolioView]`): Executive investor dashboard accepting `InvestorPortfolioViewProps` (`InvestorPortfolioViewProps` (`[InvestorPortfolioView.tsx:InvestorPortfolioViewProps]`)) showing live livestock asset valuation, capital breakdown by life stage, and revenue/asset density per hectare (`$/Ha`).

## Invariants
- Only `'active'` animals are included in `assetValuation` calculations (`[InvestorPortfolioView.tsx:assetValuation]`).
- Unit economics are derived via `FinancialEngine.calculateUnitEconomics` from `financials`, `milkings`, and `weights` (`[FinancialDashboard.tsx:FinancialDashboard]`).
- New transactions require a non-empty `description` and `amount`, and default to `farm-1` when `selectedFarmId` is `'all'` (`[FinancialDashboard.tsx:handleSaveTransaction]`).

## Side Effects
- Mutates `db.financialRecords` and enqueues sync actions via `saveEntityWithOutbox(db.financialRecords, 'finance', 'create', newRecord)`, then triggers `onRefresh` (`[FinancialDashboard.tsx:handleSaveTransaction]`).

## Verification
- Run: `npm run check`
