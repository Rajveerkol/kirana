import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase, type KiranaDatabase } from '@/db/database';
import { initializeCleanStore } from '@/db/seed';
import { createBackupPayload, restoreFromBackup, validateBackupJson } from '@/db/backup';
import { authenticateWithPin, type AuthSessionUser } from '@/services/authService';
import { createProduct, updateProduct } from '@/services/productService';
import { adjustProductStock, performStockAudit } from '@/services/inventoryService';
import { completeBill, processBillReturn } from '@/services/billingService';
import { createCustomer, recordCustomerKhataPayment } from '@/services/customerService';
import { createPurchaseOrder, createSupplier, receiveGoodsNote } from '@/services/supplierService';
import { computeSalesAnalytics } from '@/services/analyticsService';

let testDb: KiranaDatabase;
let cashierSession: AuthSessionUser;
let managerSession: AuthSessionUser;
let defaultCatId: string;

beforeEach(async () => {
  testDb = createTestDatabase(`kirana_test_${Date.now()}_${Math.random()}`);
  await initializeCleanStore(
    {
      storeName: 'Test Kirana Store',
      phone: '9820012345',
      address: '10 Main Market',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      cashierName: 'Test Cashier',
      cashierPin: '1234',
      managerName: 'Test Manager',
      managerPin: '5678',
    },
    testDb,
  );

  const users = await testDb.users.toArray();
  const cashierUser = users.find((u) => u.role === 'CASHIER')!;
  const managerUser = users.find((u) => u.role === 'STOCK_MANAGER')!;

  const cAuth = await authenticateWithPin(
    { userId: cashierUser.id, pin: '1234', expectedRole: 'CASHIER' },
    testDb,
  );
  const mAuth = await authenticateWithPin(
    { userId: managerUser.id, pin: '5678', expectedRole: 'STOCK_MANAGER' },
    testDb,
  );

  if (!cAuth.ok || !mAuth.ok) throw new Error('Test auth setup failed');
  cashierSession = cAuth.session;
  managerSession = mAuth.session;
  defaultCatId = (await testDb.categories.toArray())[0].id;
});

describe('KIRANA OS End-to-End Business Workflows', () => {
  it('enforces product creation, barcode uniqueness, and editing', async () => {
    const rice = await createProduct(
      {
        name: 'Kolam Rice',
        sku: 'RICE-01',
        barcode: '890123456001',
        categoryId: defaultCatId,
        brand: 'Local',
        unit: 'kilogram',
        purchasePriceRupees: 48,
        sellingPriceRupees: 60,
        gstRatePercent: 0,
        gstInclusive: true,
        openingStockDisplay: 20, // 20,000g
        minStockDisplay: 5,
        maxStockDisplay: 50,
      },
      managerSession,
      testDb,
    );

    expect(rice.currentStockBase).toBe(20000);
    expect(rice.sellingPricePaise).toBe(6000);

    await expect(
      createProduct(
        {
          name: 'Duplicate Barcode Item',
          sku: 'RICE-02',
          barcode: '890123456001',
          categoryId: defaultCatId,
          brand: 'Local',
          unit: 'packet',
          purchasePriceRupees: 10,
          sellingPriceRupees: 15,
          gstRatePercent: 5,
          gstInclusive: true,
          openingStockDisplay: 10,
          minStockDisplay: 2,
          maxStockDisplay: 20,
        },
        managerSession,
        testDb,
      ),
    ).rejects.toThrow(/already assigned/);

    const updated = await updateProduct(
      rice.id,
      { sellingPriceRupees: 65 },
      managerSession,
      testDb,
    );
    expect(updated.sellingPricePaise).toBe(6500);
  });

  it('handles loose-weight billing (750g rice @ ₹60/kg = ₹45), split payment, duplicate guard, and returns', async () => {
    const rice = await createProduct(
      {
        name: 'Loose Basmati Rice',
        sku: 'RICE-LOOSE',
        barcode: '8909990001',
        categoryId: defaultCatId,
        brand: 'Bulk',
        unit: 'kilogram',
        purchasePriceRupees: 45,
        sellingPriceRupees: 60,
        gstRatePercent: 0,
        gstInclusive: true,
        openingStockDisplay: 10, // 10,000g
        minStockDisplay: 2,
        maxStockDisplay: 30,
      },
      managerSession,
      testDb,
    );

    const soap = await createProduct(
      {
        name: 'Bath Soap',
        sku: 'SOAP-01',
        barcode: '8909990002',
        categoryId: defaultCatId,
        brand: 'Dettol',
        unit: 'piece',
        purchasePriceRupees: 35,
        sellingPriceRupees: 50,
        gstRatePercent: 18,
        gstInclusive: true,
        openingStockDisplay: 20,
        minStockDisplay: 5,
        maxStockDisplay: 40,
      },
      managerSession,
      testDb,
    );

    // 750g rice = ₹45 (4500p) + 9 soaps = ₹450 (45000p) -> Total = ₹495 (49500p)
    // Split payment: ₹200 Cash + ₹295 UPI
    const res = await completeBill(
      {
        items: [
          { productId: rice.id, quantityBase: 750, discountType: 'flat', discountValue: 0 },
          { productId: soap.id, quantityBase: 9, discountType: 'flat', discountValue: 0 },
        ],
        billDiscountType: 'flat',
        billDiscountValue: 0,
        paymentMode: 'SPLIT',
        payment: {
          cashPaise: 20000,
          upiPaise: 29500,
          cardPaise: 0,
          khataPaise: 0,
          cashTenderedPaise: 20000,
        },
        clientBillKey: 'unique-pos-1',
      },
      cashierSession,
      testDb,
    );

    expect(res.bill.grandTotalPaise).toBe(49500);
    const freshRice = await testDb.products.get(rice.id);
    const freshSoap = await testDb.products.get(soap.id);
    expect(freshRice?.currentStockBase).toBe(9250); // Deducted exactly 750g
    expect(freshSoap?.currentStockBase).toBe(11);

    // Duplicate bill prevention
    await expect(
      completeBill(
        {
          items: [{ productId: soap.id, quantityBase: 1, discountType: 'flat', discountValue: 0 }],
          billDiscountType: 'flat',
          billDiscountValue: 0,
          paymentMode: 'CASH',
          payment: { cashPaise: 5000, upiPaise: 0, cardPaise: 0, khataPaise: 0 },
          clientBillKey: 'unique-pos-1',
        },
        cashierSession,
        testDb,
      ),
    ).rejects.toThrow(/Duplicate bill prevented/);

    // Item-level return: return 2 soaps with restock
    const soapBillItem = res.items.find((i) => i.productId === soap.id)!;
    const ret = await processBillReturn(
      {
        billId: res.bill.id,
        itemsToReturn: [{ billItemId: soapBillItem.id, quantityBase: 2, restock: true }],
        refundMode: 'CASH',
        reason: 'Customer changed mind',
      },
      cashierSession,
      testDb,
    );
    expect(ret.totalRefundPaise).toBe(10000);
    expect((await testDb.products.get(soap.id))?.currentStockBase).toBe(13);
  });

  it('enforces Customer credit limits, Udhaar Khata ledger, and partial/full payment', async () => {
    const cust = await createCustomer(
      {
        name: 'Raju Patil',
        phone: '9822334455',
        creditLimitRupees: 500,
        openingBalanceRupees: 100,
      },
      cashierSession,
      testDb,
    );

    const biscuit = await createProduct(
      {
        name: 'Biscuit Pack',
        sku: 'BSC-1',
        barcode: '890111222',
        categoryId: defaultCatId,
        brand: 'Parle',
        unit: 'packet',
        purchasePriceRupees: 15,
        sellingPriceRupees: 20,
        gstRatePercent: 18,
        gstInclusive: true,
        openingStockDisplay: 100,
        minStockDisplay: 10,
        maxStockDisplay: 200,
      },
      managerSession,
      testDb,
    );

    // 25 packs = ₹500 + opening ₹100 = ₹600 > limit ₹500 -> should reject
    await expect(
      completeBill(
        {
          items: [{ productId: biscuit.id, quantityBase: 25, discountType: 'flat', discountValue: 0 }],
          customerId: cust.id,
          billDiscountType: 'flat',
          billDiscountValue: 0,
          paymentMode: 'KHATA',
          payment: { cashPaise: 0, upiPaise: 0, cardPaise: 0, khataPaise: 50000 },
        },
        cashierSession,
        testDb,
      ),
    ).rejects.toThrow(/Credit limit exceeded/);

    // 10 packs = ₹200 -> projected balance ₹300 <= ₹500 -> succeeds
    await completeBill(
      {
        items: [{ productId: biscuit.id, quantityBase: 10, discountType: 'flat', discountValue: 0 }],
        customerId: cust.id,
        billDiscountType: 'flat',
        billDiscountValue: 0,
        paymentMode: 'KHATA',
        payment: { cashPaise: 0, upiPaise: 0, cardPaise: 0, khataPaise: 20000 },
      },
      cashierSession,
      testDb,
    );

    expect((await testDb.customers.get(cust.id))?.currentBalancePaise).toBe(30000);

    // Partial payment ₹150
    await recordCustomerKhataPayment(
      { customerId: cust.id, amountPaise: 15000, paymentMode: 'UPI' },
      cashierSession,
      testDb,
    );
    expect((await testDb.customers.get(cust.id))?.currentBalancePaise).toBe(15000);

    // Full settlement ₹150
    await recordCustomerKhataPayment(
      { customerId: cust.id, amountPaise: 15000, paymentMode: 'CASH' },
      cashierSession,
      testDb,
    );
    expect((await testDb.customers.get(cust.id))?.currentBalancePaise).toBe(0);

    const ledger = await testDb.customer_ledger.where('customerId').equals(cust.id).toArray();
    expect(ledger.length).toBe(4); // opening + credit_sale + 2 payments
  });

  it('executes Supplier PO, GRN receiving, stock audit, and wastage', async () => {
    const supplier = await createSupplier(
      {
        name: 'Agro Wholesale',
        phone: '9800011122',
        address: 'APMC Market',
        openingBalanceRupees: 0,
      },
      managerSession,
      testDb,
    );

    const dal = await createProduct(
      {
        name: 'Toor Dal',
        sku: 'DAL-01',
        barcode: '890555111',
        categoryId: defaultCatId,
        brand: 'Loose',
        unit: 'kilogram',
        purchasePriceRupees: 120,
        sellingPriceRupees: 150,
        gstRatePercent: 0,
        gstInclusive: true,
        openingStockDisplay: 5, // 5000g
        minStockDisplay: 2,
        maxStockDisplay: 50,
      },
      managerSession,
      testDb,
    );

    const { po } = await createPurchaseOrder(
      {
        supplierId: supplier.id,
        items: [{ productId: dal.id, orderedDisplayQty: 10, rateRupees: 118, gstRatePercent: 0 }],
      },
      managerSession,
      testDb,
    );

    const grn = await receiveGoodsNote(
      {
        supplierId: supplier.id,
        purchaseOrderId: po.id,
        paidAmountRupees: 500,
        items: [
          {
            productId: dal.id,
            receivedDisplayQty: 10,
            rateRupees: 118,
            gstRatePercent: 0,
            batchNumber: 'DAL-B1',
            expiryDate: '2027-06-30',
          },
        ],
      },
      managerSession,
      testDb,
    );

    expect(grn.totalPaise).toBe(118000);
    expect((await testDb.purchase_orders.get(po.id))?.status).toBe('RECEIVED');
    expect((await testDb.products.get(dal.id))?.currentStockBase).toBe(15000);
    expect((await testDb.suppliers.get(supplier.id))?.outstandingBalancePaise).toBe(68000); // 1180 - 500

    // Wastage 500g
    await adjustProductStock(
      {
        productId: dal.id,
        deltaBase: -500,
        movementType: 'WASTAGE',
        reason: 'Torn sack spillage',
      },
      managerSession,
      testDb,
    );
    expect((await testDb.products.get(dal.id))?.currentStockBase).toBe(14500);

    // Physical Audit counts 14000g -> variance -500g
    const audit = await performStockAudit(
      [{ productId: dal.id, physicalCountBase: 14000 }],
      managerSession,
      testDb,
    );
    expect(audit.adjustedCount).toBe(1);
    expect((await testDb.products.get(dal.id))?.currentStockBase).toBe(14000);
  });

  it('validates JSON backup export, invalid backup rejection, duplicate-safe merge, and replace restore', async () => {
    await createCustomer(
      {
        name: 'Backup Test Customer',
        phone: '9811122233',
        creditLimitRupees: 2000,
        openingBalanceRupees: 0,
      },
      cashierSession,
      testDb,
    );

    const backup = await createBackupPayload(testDb);
    const json = JSON.stringify(backup);

    expect(validateBackupJson('not json').valid).toBe(false);
    expect(validateBackupJson(JSON.stringify({ format: 'WRONG' })).valid).toBe(false);

    const validCheck = validateBackupJson(json);
    expect(validCheck.valid).toBe(true);

    // Merge same backup onto existing DB -> skips duplicates without throwing
    const mergeSummary = await restoreFromBackup(validCheck.payload!, 'MERGE', testDb);
    expect(mergeSummary.skippedDuplicates).toBeGreaterThan(0);
    expect(mergeSummary.restoredCount).toBe(0);

    // Wipe customers then Replace restore -> brings customer back
    await testDb.customers.clear();
    expect(await testDb.customers.count()).toBe(0);

    const replaceSummary = await restoreFromBackup(validCheck.payload!, 'REPLACE', testDb);
    expect(replaceSummary.restoredCount).toBe(backup.totalRecords);
    expect(await testDb.customers.count()).toBe(1);
  });

  it('enforces strict two-role permissions and logs unauthorized attempts', async () => {
    // Cashier cannot create products (Stock Manager only)
    await expect(
      createProduct(
        {
          name: 'Unauthorized Product',
          sku: 'UNAUTH-1',
          barcode: '999999999',
          categoryId: defaultCatId,
          brand: 'Test',
          unit: 'piece',
          purchasePriceRupees: 10,
          sellingPriceRupees: 15,
          gstRatePercent: 5,
          gstInclusive: true,
          openingStockDisplay: 5,
          minStockDisplay: 1,
          maxStockDisplay: 10,
        },
        cashierSession,
        testDb,
      ),
    ).rejects.toThrow(/Permission denied/);

    // Stock Manager cannot perform POS billing (Cashier workspace)
    await expect(
      completeBill(
        {
          items: [{ productId: 'fake', quantityBase: 1, discountType: 'flat', discountValue: 0 }],
          billDiscountType: 'flat',
          billDiscountValue: 0,
          paymentMode: 'CASH',
          payment: { cashPaise: 100, upiPaise: 0, cardPaise: 0, khataPaise: 0 },
        },
        managerSession,
        testDb,
      ),
    ).rejects.toThrow(/Permission denied/);

    // Wrong PIN fails and logs audit entry
    const users = await testDb.users.toArray();
    const cashier = users.find((u) => u.role === 'CASHIER')!;
    const badLogin = await authenticateWithPin(
      { userId: cashier.id, pin: '0000', expectedRole: 'CASHIER' },
      testDb,
    );
    expect(badLogin.ok).toBe(false);

    const failedLogs = await testDb.audit_logs.where('action').equals('AUTH_FAILED').toArray();
    expect(failedLogs.length).toBe(1);

    // Analytics smoke check on empty date range
    const analytics = computeSalesAnalytics({
      bills: [],
      billItems: [],
      returns: [],
      expenses: [],
      range: { startDate: '2026-01-01', endDate: '2026-12-31' },
    });
    expect(analytics.totalBills).toBe(0);
    expect(analytics.netProfitPaise).toBe(0);
  });
});
