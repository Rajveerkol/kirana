import type { HashedSecret } from '@/domain/security';
import type { ProductUnit } from '@/domain/units';

export type WorkspaceRole = 'CASHIER' | 'STOCK_MANAGER';

export type PaymentMode = 'CASH' | 'UPI' | 'CARD' | 'KHATA' | 'SPLIT';

export type PermissionKey =
  | 'pos.billing'
  | 'pos.discount'
  | 'pos.returns'
  | 'pos.hold_resume'
  | 'khata.view'
  | 'khata.credit_sale'
  | 'khata.collect_payment'
  | 'khata.adjust_ledger'
  | 'cash_drawer.manage'
  | 'reports.cashier_view'
  | 'products.manage'
  | 'inventory.manage'
  | 'inventory.audit'
  | 'inventory.wastage'
  | 'suppliers.manage'
  | 'purchases.manage'
  | 'expenses.manage'
  | 'reports.full_view'
  | 'settings.manage'
  | 'backup.manage'
  | 'staff.manage';

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoreProfile extends BaseEntity {
  storeName: string;
  tagline?: string;
  phone: string;
  email?: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin?: string;
  fssaiNumber?: string;
  upiId?: string;
  upiName?: string;
  receiptFooter: string;
  isDemoMode: boolean;
  initializedAt: string;
}

export interface AppSettings extends BaseEntity {
  key: string;
  theme: 'light' | 'dark' | 'system';
  autoLockMinutes: number;
  gstDefaultMode: 'inclusive' | 'exclusive';
  isInterStateDefault: boolean;
  enableLoyalty: boolean;
  loyaltyPointsPer100Rs: number;
  loyaltyPointValuePaise: number;
  allowNegativeStock: boolean;
  defaultReceiptWidth: '58mm' | '80mm';
  billPrefix: string;
  poPrefix: string;
  grnPrefix: string;
  lastBackupAt?: string;
  lastBackupRecordCount?: number;
  reducedMotionOverride?: 'system' | 'reduce' | 'no-preference';
}

export interface RoleDefinition extends BaseEntity {
  code: WorkspaceRole;
  name: string;
  description: string;
  permissions: PermissionKey[];
}

export interface UserAccount extends BaseEntity {
  username: string;
  displayName: string;
  role: WorkspaceRole;
  staffId: string;
  pinSecret: HashedSecret;
  passwordSecret?: HashedSecret;
  isActive: boolean;
  lastLoginAt?: string;
}

export interface StaffMember extends BaseEntity {
  name: string;
  phone: string;
  role: WorkspaceRole;
  customPermissions?: PermissionKey[];
  isActive: boolean;
  joinedAt: string;
  notes?: string;
}

export interface ShiftRecord extends BaseEntity {
  userId: string;
  staffId: string;
  staffName: string;
  role: WorkspaceRole;
  startedAt: string;
  endedAt?: string;
  status: 'OPEN' | 'CLOSED';
  notes?: string;
}

export interface Category extends BaseEntity {
  name: string;
  slug: string;
  color: string;
  icon?: string;
  sortOrder: number;
  isActive: boolean;
}

export interface Product extends BaseEntity {
  name: string;
  sku: string;
  barcode: string;
  categoryId: string;
  brand: string;
  unit: ProductUnit;
  purchasePricePaise: number;
  sellingPricePaise: number;
  mrpPaise?: number;
  gstRatePercent: number;
  gstInclusive: boolean;
  hsnCode?: string;
  openingStockBase: number;
  currentStockBase: number; // Integer base qty (grams for weight, ml for volume, units for piece/pkt/box/dozen)
  minStockBase: number;
  maxStockBase: number;
  expiryDate?: string; // ISO date YYYY-MM-DD
  supplierId?: string;
  imageDataUrl?: string;
  description?: string;
  isLoose: boolean;
  isActive: boolean;
}

export interface InventoryRecord extends BaseEntity {
  productId: string;
  totalStockBase: number;
  reservedStockBase: number;
  availableStockBase: number;
  averageCostPaise: number; // Per configured product unit
  lastRestockedAt?: string;
  lastAuditedAt?: string;
}

export type StockMovementType =
  | 'OPENING'
  | 'SALE'
  | 'RETURN'
  | 'PURCHASE_GRN'
  | 'AUDIT_ADJUSTMENT'
  | 'WASTAGE'
  | 'EXPIRY_WRITEOFF'
  | 'MANUAL_ADJUSTMENT';

export interface StockMovement extends BaseEntity {
  productId: string;
  productName: string;
  batchId?: string;
  movementType: StockMovementType;
  deltaBase: number; // positive for inward, negative for outward
  balanceAfterBase: number;
  unitCostPaise?: number;
  referenceType?: 'BILL' | 'RETURN' | 'GRN' | 'AUDIT' | 'WASTAGE' | 'MANUAL';
  referenceId?: string;
  referenceNumber?: string;
  reason?: string;
  performedByUserId: string;
  performedByName: string;
}

export interface BatchRecord extends BaseEntity {
  productId: string;
  batchNumber: string;
  quantityBase: number;
  remainingBase: number;
  purchasePricePaise: number;
  expiryDate?: string; // ISO YYYY-MM-DD
  receivedAt: string;
  grnId?: string;
  status: 'ACTIVE' | 'EXPIRED' | 'DEPLETED' | 'WRITTEN_OFF';
}

export interface Supplier extends BaseEntity {
  name: string;
  phone: string;
  email?: string;
  address: string;
  gstin?: string;
  openingBalancePaise: number;
  outstandingBalancePaise: number; // Positive means store owes supplier
  notes?: string;
  isActive: boolean;
}

export type SupplierLedgerType =
  | 'OPENING_BALANCE'
  | 'PURCHASE_GRN'
  | 'PAYMENT_MADE'
  | 'DEBIT_NOTE'
  | 'CREDIT_NOTE';

export interface SupplierLedgerEntry extends BaseEntity {
  supplierId: string;
  entryType: SupplierLedgerType;
  amountPaise: number; // Signed or positive with direction; we store amountPaise positive + balanceAfterPaise
  direction: 'CREDIT' | 'DEBIT'; // CREDIT increases payable, DEBIT reduces payable
  balanceAfterPaise: number;
  paymentMode?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE';
  referenceNumber?: string;
  grnId?: string;
  notes?: string;
  performedByUserId: string;
  performedByName: string;
}

export type PurchaseOrderStatus = 'DRAFT' | 'ORDERED' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED';

export interface PurchaseOrder extends BaseEntity {
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  orderDate: string;
  expectedDate?: string;
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  notes?: string;
  createdByUserId: string;
  createdByName: string;
}

export interface PurchaseOrderItem extends BaseEntity {
  purchaseOrderId: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  orderedQtyBase: number;
  receivedQtyBase: number;
  ratePaise: number; // Per configured product unit
  gstRatePercent: number;
  lineTotalPaise: number;
}

export interface GoodsReceipt extends BaseEntity {
  grnNumber: string;
  purchaseOrderId?: string;
  poNumber?: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber?: string;
  receivedDate: string;
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  paidAmountPaise: number;
  notes?: string;
  itemsSummary: Array<{
    productId: string;
    productName: string;
    receivedQtyBase: number;
    ratePaise: number;
    batchNumber?: string;
    expiryDate?: string;
    lineTotalPaise: number;
  }>;
  receivedByUserId: string;
  receivedByName: string;
}

export interface Customer extends BaseEntity {
  name: string;
  phone: string;
  address?: string;
  creditLimitPaise: number;
  openingBalancePaise: number;
  currentBalancePaise: number; // Positive means customer owes store (Udhaar)
  loyaltyPoints: number;
  totalSpentPaise: number;
  billCount: number;
  lastVisitAt?: string;
  isActive: boolean;
}

export type CustomerLedgerType =
  | 'OPENING_BALANCE'
  | 'CREDIT_SALE'
  | 'PAYMENT_RECEIVED'
  | 'DEBIT_ADJUSTMENT'
  | 'CREDIT_ADJUSTMENT'
  | 'REFUND';

export interface CustomerLedgerEntry extends BaseEntity {
  customerId: string;
  entryType: CustomerLedgerType;
  amountPaise: number;
  direction: 'DEBIT' | 'CREDIT'; // DEBIT increases Udhaar balance, CREDIT decreases Udhaar balance
  balanceAfterPaise: number;
  paymentMode?: 'CASH' | 'UPI' | 'CARD' | 'ADJUSTMENT';
  billId?: string;
  billNumber?: string;
  notes?: string;
  performedByUserId: string;
  performedByName: string;
}

export type BillStatus = 'COMPLETED' | 'PARTIAL_RETURN' | 'FULL_RETURN';

export interface Bill extends BaseEntity {
  billNumber: string;
  billDate: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  cashierUserId: string;
  cashierName: string;
  itemCount: number;
  subtotalPaise: number;
  itemDiscountPaise: number;
  billDiscountPaise: number;
  totalDiscountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  grandTotalPaise: number;
  paymentMode: PaymentMode;
  paidCashPaise: number;
  paidUpiPaise: number;
  paidCardPaise: number;
  paidKhataPaise: number;
  cashTenderedPaise: number;
  changeReturnedPaise: number;
  loyaltyPointsEarned: number;
  loyaltyPointsRedeemed: number;
  loyaltyDiscountPaise: number;
  status: BillStatus;
  notes?: string;
}

export interface BillItem extends BaseEntity {
  billId: string;
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  hsnCode?: string;
  unit: ProductUnit;
  quantityBase: number;
  returnedQtyBase: number;
  unitSellingPricePaise: number;
  unitPurchasePricePaise: number;
  discountPaise: number;
  gstRatePercent: number;
  gstInclusive: boolean;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
}

export interface PaymentRecord extends BaseEntity {
  billId?: string;
  billNumber?: string;
  customerId?: string;
  supplierId?: string;
  paymentDirection: 'INFLOW' | 'OUTFLOW';
  paymentMode: 'CASH' | 'UPI' | 'CARD' | 'KHATA';
  amountPaise: number;
  reference?: string;
  collectedByUserId: string;
  collectedByName: string;
  paidAt: string;
}

export interface HeldBill extends BaseEntity {
  holdCode: string;
  label: string;
  customerId?: string;
  customerName?: string;
  billDiscountType: 'flat' | 'percent';
  billDiscountValue: number;
  notes?: string;
  items: Array<{
    productId: string;
    quantityBase: number;
    discountType: 'flat' | 'percent';
    discountValue: number;
  }>;
  heldByUserId: string;
  heldByName: string;
}

export interface ReturnRecord extends BaseEntity {
  returnNumber: string;
  billId: string;
  billNumber: string;
  customerId?: string;
  customerName?: string;
  refundMode: 'CASH' | 'UPI' | 'KHATA_REVERSAL';
  totalRefundPaise: number;
  reason: string;
  processedByUserId: string;
  processedByName: string;
}

export interface ReturnItem extends BaseEntity {
  returnId: string;
  billItemId: string;
  productId: string;
  productName: string;
  quantityBase: number;
  refundPaise: number;
  restocked: boolean;
}

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Salaries',
  'Transport',
  'Packaging',
  'Maintenance',
  'Tea & Snacks',
  'Miscellaneous',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface Expense extends BaseEntity {
  category: ExpenseCategory;
  title: string;
  amountPaise: number;
  expenseDate: string; // ISO YYYY-MM-DD
  paymentMode: 'CASH' | 'UPI' | 'BANK';
  notes?: string;
  editHistory: Array<{
    editedAt: string;
    editedByName: string;
    previousAmountPaise: number;
    previousTitle: string;
    reason: string;
  }>;
  recordedByUserId: string;
  recordedByName: string;
}

export interface CashDrawerSession extends BaseEntity {
  sessionDate: string; // YYYY-MM-DD
  openedByUserId: string;
  openedByName: string;
  openedAt: string;
  closedByUserId?: string;
  closedByName?: string;
  closedAt?: string;
  status: 'OPEN' | 'CLOSED';
  openingCashPaise: number;
  openingDenominations: Record<number, number>;
  closingCountedCashPaise?: number;
  closingDenominations?: Record<number, number>;
  expectedCashPaise?: number;
  variancePaise?: number;
  notes?: string;
}

export type CashMovementType = 'DEPOSIT_TO_BANK' | 'FLOAT_ADDED' | 'CASH_WITHDRAWAL';

export interface CashMovement extends BaseEntity {
  sessionId: string;
  movementType: CashMovementType;
  amountPaise: number;
  reason: string;
  recordedByUserId: string;
  recordedByName: string;
  occurredAt: string;
}

export interface OfferRule extends BaseEntity {
  name: string;
  description: string;
  offerType: 'PERCENT_OFF' | 'FLAT_OFF' | 'MIN_BILL_DISCOUNT';
  targetCategoryId?: string;
  targetProductId?: string;
  minBillPaise?: number;
  discountValue: number; // percent or paise
  startsAt?: string;
  endsAt?: string;
  isActive: boolean;
}

export interface ComboBundle extends BaseEntity {
  name: string;
  sku: string;
  comboPricePaise: number;
  items: Array<{
    productId: string;
    productName: string;
    quantityBase: number;
  }>;
  isActive: boolean;
}

export interface LoyaltyTransaction extends BaseEntity {
  customerId: string;
  billId?: string;
  billNumber?: string;
  type: 'EARNED' | 'REDEEMED' | 'ADJUSTED' | 'REVERSED';
  pointsDelta: number;
  balanceAfter: number;
  notes?: string;
}

export interface AuditLog extends BaseEntity {
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  userId: string;
  userName: string;
  role: WorkspaceRole;
  metadata?: Record<string, unknown>;
}

export interface AppNotification extends BaseEntity {
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'error' | 'success';
  category: 'LOW_STOCK' | 'EXPIRY' | 'BACKUP' | 'KHATA' | 'SYSTEM';
  targetRole: WorkspaceRole | 'ALL';
  entityId?: string;
  isRead: boolean;
}
