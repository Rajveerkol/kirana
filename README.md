# KIRANA OS

A mobile-first, offline-first Kirana Store Management & POS Progressive Web Application (PWA) built with React, TypeScript, Vite, Tailwind CSS, Motion, Zustand, Recharts, and Dexie.js (IndexedDB).

## Architecture

- **Offline-First & Local-First:** All data is persisted locally inside IndexedDB via Dexie.js (32 tables, UUID primary keys, schema versioning, atomic transactions). No remote database or external backend is used.
- **Strictly Two Workspaces:**
  1. **Cashier (`CASHIER`)** — Mobile POS Billing, Loose-Weight Billing (grams/ml internal base units), Barcode Scanning (Camera ZXing + USB/Bluetooth HID), Customer Directory & Udhaar Khata, Held/Resumed Bills, Today's Bills & Thermal Receipt Preview (58mm/80mm, PDF, WhatsApp share), Returns & Refunds, Cash Drawer Reconciliation, and Shift Reports.
  2. **Stock Manager (`STOCK_MANAGER`)** — Product Catalogue & Categories, Inventory Levels & Movements, Batches & Expiry Watchlist, Wastage & Stock Audit, Suppliers & Dues, Purchase Orders & GRN Receiving, Expenses (8 categories with audit history), Sales/Profit/GST Analytics (GSTR-1 prep summary), Staff & Permissions, Hardware Diagnostics, Audit Logs, and JSON Backup & Restore.

## Development & Verification

```powershell
npm install      # Install dependencies
npm run dev      # Start local dev server
npm run test     # Run Vitest unit, integration, and UI tests
npm run lint     # Run oxlint
npm run build    # Type-check (tsc -b) and build PWA into dist/
npm run preview  # Serve built PWA locally
```
