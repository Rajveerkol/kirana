# KIRANA OS — Development Status

**Architecture:** Mobile-First Offline PWA (React 19, TypeScript Strict, Vite, Tailwind CSS, Motion, Dexie.js / IndexedDB, Zustand, Recharts, Zod)
**Workspaces:** Strictly `CASHIER` and `STOCK_MANAGER` (No Owner, Customer App, Rider, or Cloud Backend)

---

## Phase 1 — Foundation
- [x] Project initialization & strict TypeScript configuration (`tsconfig.app.json`)
- [x] Design system tokens, typography (`Inter` + tabular figures), light & dark themes (`src/design/tokens.css`)
- [x] Animation system (`MotionConfig`, spring transitions, bottom sheets, animated counters, reduced motion)
- [x] Mobile-first responsive shell (5-tab bottom nav + More menu + desktop collapsible sidebar + safe areas)
- [x] Dexie.js IndexedDB schema (all 32 tables, UUID primary keys, schema versioning, migrations, atomic transactions)
- [x] Two-role local authentication (Cashier & Stock Manager, PBKDF2-SHA256 salted hashing, session lock, auto-lock, audit log)
- [x] Optional Demo Store vs Clean Store onboarding (strictly isolated)

## Phase 2 — Products & Inventory
- [x] Product catalogue (CRUD, SKU, barcode, HSN, GST inclusive/exclusive, min/max stock, local image storage, archive)
- [x] Categories management
- [x] Loose-weight & multi-unit engine (grams/ml internal storage, presets 250g/500g/750g/1kg/2kg/custom, integer paise math)
- [x] Stock movements ledger (audit trail on every modification)
- [x] Batch & expiry tracking
- [x] Low-stock & out-of-stock alerts

## Phase 3 — POS Billing
- [x] Mobile-first POS screen (search, category chips, barcode scan, product grid, compact cart drawer, keyboard shortcuts F1-F7/Esc)
- [x] Loose-weight quick picker & cart item quantity controls
- [x] Discounts & GST calculation engine (CGST/SGST/IGST, inclusive/exclusive)
- [x] Multi-mode payment bottom sheet (Cash, UPI with QR, Card, Khata, Split Payment)
- [x] Cash change calculator & note-wise denomination breakdown (₹500–₹1)
- [x] Atomic bill completion (bill number uniqueness, inventory deduction, customer ledger, payments, audit log)
- [x] Hold & resume bills
- [x] Today's bills, search, receipt preview, 58mm/80mm print, PDF & WhatsApp share
- [x] Returns & refunds (full & item-level returns with inventory & ledger reversal)

## Phase 4 — Customer & Khata
- [x] Internal Customer Directory (search by name/phone, credit limit, loyalty points)
- [x] Udhaar Khata ledger (credit sales, partial/full payments, adjustments, refunds, non-deletable history)
- [x] Printable PDF ledger statement & WhatsApp reminder share links

## Phase 5 — Suppliers & Operations
- [x] Supplier Directory & Supplier Ledger / Dues & Payments
- [x] Purchase Orders & Purchase Tracking
- [x] Goods Received Notes (GRN) with rate/quantity verification & atomic stock/payable updates
- [x] Supplier rate comparison & purchase history
- [x] Stock Audit (physical verification & variance adjustments) & Wastage Management
- [x] Expense Management (8 categories, edit with audit trail, PDF/CSV export)
- [x] Cash Drawer Management (opening cash, expected vs counted denominations, shortage/excess, closing)

## Phase 6 — Analytics & GST
- [x] Cashier Dashboard (live Revenue, Bills, Avg Bill, Cash/UPI, Pending Udhaar, Hourly chart, Payment mix, Top products)
- [x] Stock Manager Dashboard (Products, Stock Value, Low Stock, Expiring, Out of Stock, Movements, Purchases, Dues)
- [x] Sales, Gross/Net Profit, Product-Wise Profit, Dead Stock, Inventory & GST Reports (GSTR-1 summary)
- [x] PDF, CSV & Print report exports

## Phase 7 — Administration & Security
- [x] Store Settings, Tax/GST Settings, Staff & Permissions, Shifts, Offers & Combos
- [x] Notifications center & Audit Logs viewer
- [x] Theme switcher (Light/Dark) with smooth transitions

## Phase 8 — Backup & Hardware
- [x] JSON Backup & Restore (validate format, schema version, counts preview, recovery backup, validated merge, duplicate prevention)
- [x] Hardware integrations (Camera ZXing scanner, USB/Bluetooth HID scanner, 58mm/80mm thermal Web Serial print, Barcode labels, Web Bluetooth scale with manual fallback)

## Phase 9 — PWA & Final Verification
- [x] PWA Manifest, icons, Service Worker (`dist/sw.js`), offline asset caching, install prompt, update prompt
- [x] Vitest unit, integration & UI tests passing (`npm test`: 3 files, 16 tests)
- [x] Live browser verification across mobile (390×844) & desktop (1280×800), Light & Dark mode, IndexedDB reload persistence, 0 console errors
- [x] Clean production build (`npm run build`: `tsc -b && vite build`)
