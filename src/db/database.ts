import Dexie, { type Table } from 'dexie';
import { v4 as uuidv4 } from 'uuid';
import type {
  AppNotification,
  AppSettings,
  AuditLog,
  BatchRecord,
  Bill,
  BillItem,
  CashDrawerSession,
  CashMovement,
  Category,
  ComboBundle,
  Customer,
  CustomerLedgerEntry,
  Expense,
  GoodsReceipt,
  HeldBill,
  InventoryRecord,
  LoyaltyTransaction,
  OfferRule,
  PaymentRecord,
  PermissionKey,
  Product,
  PurchaseOrder,
  PurchaseOrderItem,
  ReturnItem,
  ReturnRecord,
  RoleDefinition,
  ShiftRecord,
  StaffMember,
  StockMovement,
  StoreProfile,
  Supplier,
  SupplierLedgerEntry,
  UserAccount,
  WorkspaceRole,
} from './schema';

export const CURRENT_SCHEMA_VERSION = 1;
export const DATABASE_NAME = 'kirana_os_db';

export const DEFAULT_CASHIER_PERMISSIONS: PermissionKey[] = [
  'pos.billing',
  'pos.discount',
  'pos.returns',
  'pos.hold_resume',
  'khata.view',
  'khata.credit_sale',
  'khata.collect_payment',
  'cash_drawer.manage',
  'reports.cashier_view',
];

export const DEFAULT_STOCK_MANAGER_PERMISSIONS: PermissionKey[] = [
  'products.manage',
  'inventory.manage',
  'inventory.audit',
  'inventory.wastage',
  'suppliers.manage',
  'purchases.manage',
  'expenses.manage',
  'reports.full_view',
  'settings.manage',
  'backup.manage',
  'staff.manage',
];

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function newId(): string {
  return uuidv4();
}

export class KiranaDatabase extends Dexie {
  settings!: Table<AppSettings, string>;
  store_profiles!: Table<StoreProfile, string>;
  users!: Table<UserAccount, string>;
  staff!: Table<StaffMember, string>;
  roles!: Table<RoleDefinition, string>;
  shifts!: Table<ShiftRecord, string>;
  categories!: Table<Category, string>;
  products!: Table<Product, string>;
  inventory!: Table<InventoryRecord, string>;
  stock_movements!: Table<StockMovement, string>;
  batches!: Table<BatchRecord, string>;
  suppliers!: Table<Supplier, string>;
  supplier_ledger!: Table<SupplierLedgerEntry, string>;
  purchase_orders!: Table<PurchaseOrder, string>;
  purchase_order_items!: Table<PurchaseOrderItem, string>;
  goods_receipts!: Table<GoodsReceipt, string>;
  customers!: Table<Customer, string>;
  customer_ledger!: Table<CustomerLedgerEntry, string>;
  bills!: Table<Bill, string>;
  bill_items!: Table<BillItem, string>;
  payments!: Table<PaymentRecord, string>;
  held_bills!: Table<HeldBill, string>;
  returns!: Table<ReturnRecord, string>;
  return_items!: Table<ReturnItem, string>;
  expenses!: Table<Expense, string>;
  cash_drawer_sessions!: Table<CashDrawerSession, string>;
  cash_movements!: Table<CashMovement, string>;
  offers!: Table<OfferRule, string>;
  combos!: Table<ComboBundle, string>;
  loyalty_transactions!: Table<LoyaltyTransaction, string>;
  audit_logs!: Table<AuditLog, string>;
  notifications!: Table<AppNotification, string>;

  constructor(name: string = DATABASE_NAME) {
    super(name);

    this.version(CURRENT_SCHEMA_VERSION).stores({
      settings: 'id, &key, updatedAt',
      store_profiles: 'id, storeName, isDemoMode, updatedAt',
      users: 'id, &username, role, staffId, isActive',
      staff: 'id, name, phone, role, isActive',
      roles: 'id, &code',
      shifts: 'id, userId, staffId, role, status, startedAt',
      categories: 'id, &slug, name, sortOrder, isActive',
      products: 'id, &sku, &barcode, name, categoryId, supplierId, expiryDate, isActive, isLoose',
      inventory: 'id, &productId, availableStockBase, updatedAt',
      stock_movements: 'id, productId, movementType, referenceId, createdAt',
      batches: 'id, productId, batchNumber, expiryDate, status, grnId',
      suppliers: 'id, name, phone, gstin, isActive',
      supplier_ledger: 'id, supplierId, entryType, grnId, createdAt',
      purchase_orders: 'id, &poNumber, supplierId, status, orderDate, createdAt',
      purchase_order_items: 'id, purchaseOrderId, productId',
      goods_receipts: 'id, &grnNumber, purchaseOrderId, supplierId, receivedDate, createdAt',
      customers: 'id, name, &phone, currentBalancePaise, isActive',
      customer_ledger: 'id, customerId, entryType, billId, createdAt',
      bills: 'id, &billNumber, billDate, customerId, cashierUserId, paymentMode, status, createdAt',
      bill_items: 'id, billId, productId, createdAt',
      payments: 'id, billId, customerId, supplierId, paymentDirection, paymentMode, paidAt',
      held_bills: 'id, &holdCode, heldByUserId, createdAt',
      returns: 'id, &returnNumber, billId, customerId, createdAt',
      return_items: 'id, returnId, billItemId, productId',
      expenses: 'id, category, expenseDate, paymentMode, createdAt',
      cash_drawer_sessions: 'id, sessionDate, status, openedByUserId, openedAt',
      cash_movements: 'id, sessionId, movementType, occurredAt',
      offers: 'id, name, offerType, targetCategoryId, targetProductId, isActive',
      combos: 'id, name, &sku, isActive',
      loyalty_transactions: 'id, customerId, billId, type, createdAt',
      audit_logs: 'id, action, entityType, entityId, userId, role, createdAt',
      notifications: 'id, category, severity, targetRole, isRead, createdAt',
    });
  }
}

export const db = new KiranaDatabase();

/**
 * Helper to create a fresh isolated database instance for tests.
 */
export function createTestDatabase(name: string): KiranaDatabase {
  return new KiranaDatabase(name);
}

/**
 * Record an audit trail entry inside or outside an active transaction.
 */
export async function recordAuditLog(
  database: KiranaDatabase,
  entry: {
    action: string;
    entityType: string;
    entityId?: string;
    summary: string;
    userId: string;
    userName: string;
    role: WorkspaceRole;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  const ts = nowIso();
  await database.audit_logs.add({
    id: newId(),
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    summary: entry.summary,
    userId: entry.userId,
    userName: entry.userName,
    role: entry.role,
    metadata: entry.metadata,
    createdAt: ts,
    updatedAt: ts,
  });
}

/**
 * Check if the store has been initialized with a store profile and at least one Cashier & Stock Manager.
 */
export async function isStoreInitialized(database: KiranaDatabase = db): Promise<boolean> {
  const [profileCount, userCount] = await Promise.all([
    database.store_profiles.count(),
    database.users.count(),
  ]);
  return profileCount > 0 && userCount > 0;
}

/**
 * Clear every table cleanly inside a single atomic transaction (used when resetting demo/live store or replacing backup).
 */
export async function clearAllTables(database: KiranaDatabase = db): Promise<void> {
  await database.transaction('rw', database.tables, async () => {
    await Promise.all(database.tables.map((t) => t.clear()));
  });
}
