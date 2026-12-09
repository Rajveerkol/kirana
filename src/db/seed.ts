import {
  clearAllTables,
  db,
  DEFAULT_CASHIER_PERMISSIONS,
  DEFAULT_STOCK_MANAGER_PERMISSIONS,
  newId,
  nowIso,
  todayDateStr,
  type KiranaDatabase,
} from './database';
import type {
  Category,
  Customer,
  Product,
  Supplier,
  WorkspaceRole,
} from './schema';
import { hashSecret } from '@/domain/security';
import { toBaseQuantity, isLooseUnit, type ProductUnit } from '@/domain/units';

export interface CleanStoreInput {
  storeName: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin?: string;
  upiId?: string;
  cashierName: string;
  cashierPin: string;
  managerName: string;
  managerPin: string;
}

async function seedRolesAndSettings(
  database: KiranaDatabase,
  isDemoMode: boolean,
  profileInput: {
    storeName: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    gstin?: string;
    upiId?: string;
  },
  cashierInfo: { name: string; pin: string },
  managerInfo: { name: string; pin: string },
) {
  const ts = nowIso();
  const [cashierHash, managerHash] = await Promise.all([
    hashSecret(cashierInfo.pin),
    hashSecret(managerInfo.pin),
  ]);

  const cashierStaffId = newId();
  const managerStaffId = newId();
  const cashierUserId = newId();
  const managerUserId = newId();

  await database.transaction('rw', database.tables, async () => {
    await database.roles.bulkAdd([
      {
        id: newId(),
        code: 'CASHIER',
        name: 'Cashier',
        description: 'POS billing, customer lookup, Udhaar Khata, returns & cash drawer',
        permissions: DEFAULT_CASHIER_PERMISSIONS,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: newId(),
        code: 'STOCK_MANAGER',
        name: 'Stock Manager',
        description: 'Products, inventory, suppliers, purchases, expenses, settings & backups',
        permissions: DEFAULT_STOCK_MANAGER_PERMISSIONS,
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    await database.store_profiles.add({
      id: newId(),
      storeName: profileInput.storeName,
      tagline: 'Fresh Groceries & Daily Essentials',
      phone: profileInput.phone,
      address: profileInput.address,
      city: profileInput.city,
      state: profileInput.state,
      pincode: profileInput.pincode,
      gstin: profileInput.gstin || '',
      upiId: profileInput.upiId || '',
      upiName: profileInput.storeName,
      receiptFooter: 'Thank you for shopping with us! Visit again.',
      isDemoMode,
      initializedAt: ts,
      createdAt: ts,
      updatedAt: ts,
    });

    await database.settings.add({
      id: newId(),
      key: 'app_settings',
      theme: 'light',
      autoLockMinutes: 10,
      gstDefaultMode: 'inclusive',
      isInterStateDefault: false,
      enableLoyalty: true,
      loyaltyPointsPer100Rs: 2,
      loyaltyPointValuePaise: 50, // ₹0.50 per point
      allowNegativeStock: false,
      defaultReceiptWidth: '58mm',
      billPrefix: 'KOS',
      poPrefix: 'PO',
      grnPrefix: 'GRN',
      createdAt: ts,
      updatedAt: ts,
    });

    await database.staff.bulkAdd([
      {
        id: cashierStaffId,
        name: cashierInfo.name,
        phone: profileInput.phone,
        role: 'CASHIER',
        isActive: true,
        joinedAt: ts,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: managerStaffId,
        name: managerInfo.name,
        phone: profileInput.phone,
        role: 'STOCK_MANAGER',
        isActive: true,
        joinedAt: ts,
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    await database.users.bulkAdd([
      {
        id: cashierUserId,
        username: 'cashier',
        displayName: cashierInfo.name,
        role: 'CASHIER',
        staffId: cashierStaffId,
        pinSecret: cashierHash,
        isActive: true,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: managerUserId,
        username: 'stockmanager',
        displayName: managerInfo.name,
        role: 'STOCK_MANAGER',
        staffId: managerStaffId,
        pinSecret: managerHash,
        isActive: true,
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    // Seed default essential categories even in clean start
    const defaultCats: Array<{ name: string; slug: string; color: string }> = [
      { name: 'Grains & Staples', slug: 'grains-staples', color: '#4f46e5' },
      { name: 'Oil & Ghee', slug: 'oil-ghee', color: '#d97706' },
      { name: 'Dairy & Bakery', slug: 'dairy-bakery', color: '#2563eb' },
      { name: 'Snacks & Beverages', slug: 'snacks-beverages', color: '#059669' },
      { name: 'Personal & Home Care', slug: 'personal-home-care', color: '#7c3aed' },
      { name: 'Spices & Masala', slug: 'spices-masala', color: '#dc2626' },
    ];

    await database.categories.bulkAdd(
      defaultCats.map((c, idx) => ({
        id: newId(),
        name: c.name,
        slug: c.slug,
        color: c.color,
        sortOrder: idx + 1,
        isActive: true,
        createdAt: ts,
        updatedAt: ts,
      })),
    );
  });

  return { cashierUserId, managerUserId };
}

/**
 * Initialize a clean empty live store (zero fake bills, zero demo products).
 * Strictly wipes any previous demo records before bootstrapping.
 */
export async function initializeCleanStore(
  input: CleanStoreInput,
  database: KiranaDatabase = db,
): Promise<void> {
  await clearAllTables(database);
  const { managerUserId } = await seedRolesAndSettings(
    database,
    false,
    input,
    { name: input.cashierName, pin: input.cashierPin },
    { name: input.managerName, pin: input.managerPin },
  );

  const ts = nowIso();
  await database.audit_logs.add({
    id: newId(),
    action: 'STORE_INITIALIZED',
    entityType: 'store_profiles',
    summary: `Initialized clean live store "${input.storeName}"`,
    userId: managerUserId,
    userName: input.managerName,
    role: 'STOCK_MANAGER' as WorkspaceRole,
    createdAt: ts,
    updatedAt: ts,
  });
}

/**
 * Optional Demo Store initialization (strictly separated from live store).
 * Default demo PINs: Cashier = 1234, Stock Manager = 5678.
 */
export async function initializeDemoStore(database: KiranaDatabase = db): Promise<void> {
  await clearAllTables(database);

  const { cashierUserId, managerUserId } = await seedRolesAndSettings(
    database,
    true,
    {
      storeName: 'Shree Ganesh Kirana & Supermart',
      phone: '9820456789',
      address: 'Shop 14, Sai Complex, MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      gstin: '27AABCS1429B1ZB',
      upiId: 'shreeganesh.kirana@okaxis',
    },
    { name: 'Ramesh Patil (Cashier)', pin: '1234' },
    { name: 'Suresh Kulkarni (Manager)', pin: '5678' },
  );

  const ts = nowIso();
  const today = todayDateStr();
  const categories = await database.categories.toArray();
  const catBySlug = new Map<string, Category>(categories.map((c) => [c.slug, c]));

  const supplier1Id = newId();
  const supplier2Id = newId();
  const suppliers: Supplier[] = [
    {
      id: supplier1Id,
      name: 'Mahalaxmi Wholesale Traders',
      phone: '9822011223',
      email: 'orders@mahalaxmiwholesale.in',
      address: 'Market Yard Gate 4, Gultekdi, Pune',
      gstin: '27AAACM9876K1Z5',
      openingBalancePaise: 1200000, // ₹12,000
      outstandingBalancePaise: 1200000,
      notes: 'Primary grains, dal & oil distributor',
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: supplier2Id,
      name: 'Sahyadri FMCG Distributors',
      phone: '9765044556',
      email: 'billing@sahyadrifmcg.in',
      address: 'Plot 22, Hadapsar Industrial Estate, Pune',
      gstin: '27AABCS4412M1Z8',
      openingBalancePaise: 450000, // ₹4,500
      outstandingBalancePaise: 450000,
      notes: 'Packaged FMCG, biscuits, soaps & dairy',
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  const demoCatalog: Array<{
    name: string;
    sku: string;
    barcode: string;
    catSlug: string;
    brand: string;
    unit: ProductUnit;
    purchaseRs: number;
    sellingRs: number;
    mrpRs: number;
    gst: number;
    hsn: string;
    stockDisplay: number;
    minDisplay: number;
    maxDisplay: number;
    expiryDaysOffset?: number;
    supplierId: string;
  }> = [
    {
      name: 'Loose Kolam Basmati Rice',
      sku: 'GRN-001',
      barcode: '890100000101',
      catSlug: 'grains-staples',
      brand: 'Loose Bulk',
      unit: 'kilogram',
      purchaseRs: 52,
      sellingRs: 68,
      mrpRs: 75,
      gst: 0,
      hsn: '1006',
      stockDisplay: 48,
      minDisplay: 15,
      maxDisplay: 100,
      supplierId: supplier1Id,
    },
    {
      name: 'Loose Toor Dal (Unpolished)',
      sku: 'GRN-002',
      barcode: '890100000102',
      catSlug: 'grains-staples',
      brand: 'Loose Bulk',
      unit: 'kilogram',
      purchaseRs: 124,
      sellingRs: 156,
      mrpRs: 165,
      gst: 0,
      hsn: '0713',
      stockDisplay: 26,
      minDisplay: 10,
      maxDisplay: 60,
      supplierId: supplier1Id,
    },
    {
      name: 'Loose Sugar (M-30 Crystal)',
      sku: 'GRN-003',
      barcode: '890100000103',
      catSlug: 'grains-staples',
      brand: 'Loose Bulk',
      unit: 'kilogram',
      purchaseRs: 39,
      sellingRs: 46,
      mrpRs: 50,
      gst: 5,
      hsn: '1701',
      stockDisplay: 65,
      minDisplay: 20,
      maxDisplay: 120,
      supplierId: supplier1Id,
    },
    {
      name: 'Aashirvaad Whole Wheat Atta 5kg',
      sku: 'GRN-004',
      barcode: '890172512345',
      catSlug: 'grains-staples',
      brand: 'Aashirvaad',
      unit: 'packet',
      purchaseRs: 215,
      sellingRs: 255,
      mrpRs: 270,
      gst: 5,
      hsn: '1101',
      stockDisplay: 18,
      minDisplay: 6,
      maxDisplay: 40,
      expiryDaysOffset: 95,
      supplierId: supplier1Id,
    },
    {
      name: 'Tata Salt Iodized 1kg',
      sku: 'GRN-005',
      barcode: '890404390101',
      catSlug: 'grains-staples',
      brand: 'Tata',
      unit: 'packet',
      purchaseRs: 22,
      sellingRs: 28,
      mrpRs: 28,
      gst: 0,
      hsn: '2501',
      stockDisplay: 44,
      minDisplay: 15,
      maxDisplay: 80,
      supplierId: supplier2Id,
    },
    {
      name: 'Fortune Sunlite Refined Oil 1L',
      sku: 'OIL-001',
      barcode: '890134200101',
      catSlug: 'oil-ghee',
      brand: 'Fortune',
      unit: 'packet',
      purchaseRs: 124,
      sellingRs: 145,
      mrpRs: 160,
      gst: 5,
      hsn: '1512',
      stockDisplay: 24,
      minDisplay: 10,
      maxDisplay: 60,
      expiryDaysOffset: 150,
      supplierId: supplier1Id,
    },
    {
      name: 'Loose Groundnut Cooking Oil',
      sku: 'OIL-002',
      barcode: '890100000201',
      catSlug: 'oil-ghee',
      brand: 'Loose Bulk',
      unit: 'litre',
      purchaseRs: 155,
      sellingRs: 190,
      mrpRs: 205,
      gst: 5,
      hsn: '1508',
      stockDisplay: 18,
      minDisplay: 8,
      maxDisplay: 45,
      supplierId: supplier1Id,
    },
    {
      name: 'Amul Cow Ghee 500ml',
      sku: 'OIL-003',
      barcode: '890126215001',
      catSlug: 'oil-ghee',
      brand: 'Amul',
      unit: 'box',
      purchaseRs: 285,
      sellingRs: 330,
      mrpRs: 345,
      gst: 12,
      hsn: '0405',
      stockDisplay: 5, // Low stock alert demo
      minDisplay: 8,
      maxDisplay: 24,
      expiryDaysOffset: 18, // Expiring soon demo
      supplierId: supplier2Id,
    },
    {
      name: 'Amul Taaza Toned Milk 500ml',
      sku: 'DRY-001',
      barcode: '890126201002',
      catSlug: 'dairy-bakery',
      brand: 'Amul',
      unit: 'packet',
      purchaseRs: 25,
      sellingRs: 28,
      mrpRs: 28,
      gst: 0,
      hsn: '0401',
      stockDisplay: 28,
      minDisplay: 10,
      maxDisplay: 50,
      expiryDaysOffset: 2,
      supplierId: supplier2Id,
    },
    {
      name: 'Amul Pasteurised Butter 100g',
      sku: 'DRY-002',
      barcode: '890126201105',
      catSlug: 'dairy-bakery',
      brand: 'Amul',
      unit: 'packet',
      purchaseRs: 51,
      sellingRs: 58,
      mrpRs: 60,
      gst: 12,
      hsn: '0405',
      stockDisplay: 16,
      minDisplay: 6,
      maxDisplay: 30,
      expiryDaysOffset: 45,
      supplierId: supplier2Id,
    },
    {
      name: 'Parle-G Gold Biscuits 200g',
      sku: 'SNK-001',
      barcode: '890171910101',
      catSlug: 'snacks-beverages',
      brand: 'Parle',
      unit: 'packet',
      purchaseRs: 19,
      sellingRs: 25,
      mrpRs: 25,
      gst: 18,
      hsn: '1905',
      stockDisplay: 40,
      minDisplay: 12,
      maxDisplay: 80,
      expiryDaysOffset: 120,
      supplierId: supplier2Id,
    },
    {
      name: 'Red Label Leaf Tea 250g',
      sku: 'SNK-002',
      barcode: '890103061234',
      catSlug: 'snacks-beverages',
      brand: 'Brooke Bond',
      unit: 'packet',
      purchaseRs: 118,
      sellingRs: 145,
      mrpRs: 155,
      gst: 5,
      hsn: '0902',
      stockDisplay: 4, // Low stock demo
      minDisplay: 10,
      maxDisplay: 35,
      expiryDaysOffset: 210,
      supplierId: supplier2Id,
    },
    {
      name: 'Maggi 2-Minute Masala Noodles 280g',
      sku: 'SNK-003',
      barcode: '890105885123',
      catSlug: 'snacks-beverages',
      brand: 'Nestle',
      unit: 'packet',
      purchaseRs: 48,
      sellingRs: 56,
      mrpRs: 56,
      gst: 12,
      hsn: '1902',
      stockDisplay: 32,
      minDisplay: 10,
      maxDisplay: 60,
      expiryDaysOffset: 140,
      supplierId: supplier2Id,
    },
    {
      name: 'Surf Excel Quick Wash 1kg',
      sku: 'HOM-001',
      barcode: '890103079501',
      catSlug: 'personal-home-care',
      brand: 'Surf Excel',
      unit: 'packet',
      purchaseRs: 182,
      sellingRs: 215,
      mrpRs: 225,
      gst: 18,
      hsn: '3402',
      stockDisplay: 14,
      minDisplay: 5,
      maxDisplay: 30,
      supplierId: supplier2Id,
    },
    {
      name: 'Dettol Original Bath Soap (Pack of 4)',
      sku: 'HOM-002',
      barcode: '890139631200',
      catSlug: 'personal-home-care',
      brand: 'Dettol',
      unit: 'box',
      purchaseRs: 128,
      sellingRs: 152,
      mrpRs: 160,
      gst: 18,
      hsn: '3401',
      stockDisplay: 0, // Out of stock demo
      minDisplay: 5,
      maxDisplay: 25,
      supplierId: supplier2Id,
    },
    {
      name: 'Loose Jeera (Cumin Whole)',
      sku: 'SPC-001',
      barcode: '890100000301',
      catSlug: 'spices-masala',
      brand: 'Loose Bulk',
      unit: 'kilogram',
      purchaseRs: 340,
      sellingRs: 420,
      mrpRs: 450,
      gst: 5,
      hsn: '0909',
      stockDisplay: 6.5,
      minDisplay: 2,
      maxDisplay: 15,
      supplierId: supplier1Id,
    },
    {
      name: 'Everest Garam Masala 100g',
      sku: 'SPC-002',
      barcode: '890178610100',
      catSlug: 'spices-masala',
      brand: 'Everest',
      unit: 'box',
      purchaseRs: 72,
      sellingRs: 88,
      mrpRs: 92,
      gst: 5,
      hsn: '0910',
      stockDisplay: 22,
      minDisplay: 8,
      maxDisplay: 40,
      expiryDaysOffset: 11, // Expiring soon
      supplierId: supplier2Id,
    },
  ];

  const products: Product[] = [];
  const productMapBySku = new Map<string, Product>();

  for (const item of demoCatalog) {
    const cat = catBySlug.get(item.catSlug) ?? categories[0];
    const baseStock = toBaseQuantity(item.stockDisplay, item.unit);
    const expiryDate =
      item.expiryDaysOffset !== undefined
        ? new Date(Date.now() + item.expiryDaysOffset * 86400000).toISOString().slice(0, 10)
        : undefined;

    const prod: Product = {
      id: newId(),
      name: item.name,
      sku: item.sku,
      barcode: item.barcode,
      categoryId: cat.id,
      brand: item.brand,
      unit: item.unit,
      purchasePricePaise: Math.round(item.purchaseRs * 100),
      sellingPricePaise: Math.round(item.sellingRs * 100),
      mrpPaise: Math.round(item.mrpRs * 100),
      gstRatePercent: item.gst,
      gstInclusive: true,
      hsnCode: item.hsn,
      openingStockBase: baseStock,
      currentStockBase: baseStock,
      minStockBase: toBaseQuantity(item.minDisplay, item.unit),
      maxStockBase: toBaseQuantity(item.maxDisplay, item.unit),
      expiryDate,
      supplierId: item.supplierId,
      isLoose: isLooseUnit(item.unit),
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    };
    products.push(prod);
    productMapBySku.set(prod.sku, prod);
  }

  const cust1Id = newId();
  const cust2Id = newId();
  const cust3Id = newId();
  const customers: Customer[] = [
    {
      id: cust1Id,
      name: 'Anil Deshmukh',
      phone: '9823012345',
      address: 'Flat 302, Shanti Niketan, MG Road',
      creditLimitPaise: 500000, // ₹5,000
      openingBalancePaise: 145000, // ₹1,450
      currentBalancePaise: 145000,
      loyaltyPoints: 84,
      totalSpentPaise: 620000,
      billCount: 11,
      lastVisitAt: ts,
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: cust2Id,
      name: 'Priya Joshi',
      phone: '9764198765',
      address: 'Bunglow 7, Lane 2, Koregaon Park',
      creditLimitPaise: 1000000, // ₹10,000
      openingBalancePaise: 0,
      currentBalancePaise: 0,
      loyaltyPoints: 142,
      totalSpentPaise: 940000,
      billCount: 14,
      lastVisitAt: ts,
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: cust3Id,
      name: 'Mahesh Sharma',
      phone: '9890554321',
      address: 'Near Ganesh Mandir, Camp',
      creditLimitPaise: 300000, // ₹3,000
      openingBalancePaise: 240000, // ₹2,400 (near limit!)
      currentBalancePaise: 240000,
      loyaltyPoints: 30,
      totalSpentPaise: 390000,
      billCount: 6,
      lastVisitAt: ts,
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  // Seed realistic today's bills so dashboards and charts render live data immediately
  const rice = productMapBySku.get('GRN-001')!;
  const atta = productMapBySku.get('GRN-004')!;
  const oil = productMapBySku.get('OIL-001')!;
  const parle = productMapBySku.get('SNK-001')!;
  const milk = productMapBySku.get('DRY-001')!;

  const bill1Id = newId();
  const bill2Id = newId();
  const bill3Id = newId();

  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000).toISOString();

  await database.transaction('rw', database.tables, async () => {
    await database.suppliers.bulkAdd(suppliers);
    await database.supplier_ledger.bulkAdd([
      {
        id: newId(),
        supplierId: supplier1Id,
        entryType: 'OPENING_BALANCE',
        amountPaise: 1200000,
        direction: 'CREDIT',
        balanceAfterPaise: 1200000,
        notes: 'Opening credit payable',
        performedByUserId: managerUserId,
        performedByName: 'Suresh Kulkarni (Manager)',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: newId(),
        supplierId: supplier2Id,
        entryType: 'OPENING_BALANCE',
        amountPaise: 450000,
        direction: 'CREDIT',
        balanceAfterPaise: 450000,
        notes: 'Opening credit payable',
        performedByUserId: managerUserId,
        performedByName: 'Suresh Kulkarni (Manager)',
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    await database.products.bulkAdd(products);
    await database.inventory.bulkAdd(
      products.map((p) => ({
        id: newId(),
        productId: p.id,
        totalStockBase: p.currentStockBase,
        reservedStockBase: 0,
        availableStockBase: p.currentStockBase,
        averageCostPaise: p.purchasePricePaise,
        lastRestockedAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })),
    );

    await database.stock_movements.bulkAdd(
      products.map((p) => ({
        id: newId(),
        productId: p.id,
        productName: p.name,
        movementType: 'OPENING',
        deltaBase: p.currentStockBase,
        balanceAfterBase: p.currentStockBase,
        unitCostPaise: p.purchasePricePaise,
        reason: 'Demo opening inventory',
        performedByUserId: managerUserId,
        performedByName: 'Suresh Kulkarni (Manager)',
        createdAt: ts,
        updatedAt: ts,
      })),
    );

    await database.batches.bulkAdd(
      products
        .filter((p) => Boolean(p.expiryDate))
        .map((p, idx) => ({
          id: newId(),
          productId: p.id,
          batchNumber: `BTH-${202600 + idx}`,
          quantityBase: p.currentStockBase,
          remainingBase: p.currentStockBase,
          purchasePricePaise: p.purchasePricePaise,
          expiryDate: p.expiryDate,
          receivedAt: ts,
          status: 'ACTIVE' as const,
          createdAt: ts,
          updatedAt: ts,
        })),
    );

    await database.customers.bulkAdd(customers);
    await database.customer_ledger.bulkAdd([
      {
        id: newId(),
        customerId: cust1Id,
        entryType: 'OPENING_BALANCE',
        amountPaise: 145000,
        direction: 'DEBIT',
        balanceAfterPaise: 145000,
        notes: 'Carried forward Udhaar balance',
        performedByUserId: cashierUserId,
        performedByName: 'Ramesh Patil (Cashier)',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: newId(),
        customerId: cust3Id,
        entryType: 'OPENING_BALANCE',
        amountPaise: 240000,
        direction: 'DEBIT',
        balanceAfterPaise: 240000,
        notes: 'Carried forward Udhaar balance',
        performedByUserId: cashierUserId,
        performedByName: 'Ramesh Patil (Cashier)',
        createdAt: ts,
        updatedAt: ts,
      },
    ]);

    // 3 sample bills today
    await database.bills.bulkAdd([
      {
        id: bill1Id,
        billNumber: 'KOS-DEMO-001',
        billDate: hoursAgo(3),
        customerId: cust2Id,
        customerName: 'Priya Joshi',
        customerPhone: '9764198765',
        cashierUserId,
        cashierName: 'Ramesh Patil (Cashier)',
        itemCount: 2,
        subtotalPaise: 40000,
        itemDiscountPaise: 0,
        billDiscountPaise: 0,
        totalDiscountPaise: 0,
        taxablePaise: 38095,
        cgstPaise: 952,
        sgstPaise: 953,
        igstPaise: 0,
        totalTaxPaise: 1905,
        grandTotalPaise: 40000,
        paymentMode: 'UPI',
        paidCashPaise: 0,
        paidUpiPaise: 40000,
        paidCardPaise: 0,
        paidKhataPaise: 0,
        cashTenderedPaise: 0,
        changeReturnedPaise: 0,
        loyaltyPointsEarned: 8,
        loyaltyPointsRedeemed: 0,
        loyaltyDiscountPaise: 0,
        status: 'COMPLETED',
        createdAt: hoursAgo(3),
        updatedAt: hoursAgo(3),
      },
      {
        id: bill2Id,
        billNumber: 'KOS-DEMO-002',
        billDate: hoursAgo(2),
        cashierUserId,
        cashierName: 'Ramesh Patil (Cashier)',
        itemCount: 2,
        subtotalPaise: 10100,
        itemDiscountPaise: 0,
        billDiscountPaise: 0,
        totalDiscountPaise: 0,
        taxablePaise: 9337,
        cgstPaise: 381,
        sgstPaise: 382,
        igstPaise: 0,
        totalTaxPaise: 763,
        grandTotalPaise: 10100,
        paymentMode: 'CASH',
        paidCashPaise: 10100,
        paidUpiPaise: 0,
        paidCardPaise: 0,
        paidKhataPaise: 0,
        cashTenderedPaise: 20000,
        changeReturnedPaise: 9900,
        loyaltyPointsEarned: 0,
        loyaltyPointsRedeemed: 0,
        loyaltyDiscountPaise: 0,
        status: 'COMPLETED',
        createdAt: hoursAgo(2),
        updatedAt: hoursAgo(2),
      },
      {
        id: bill3Id,
        billNumber: 'KOS-DEMO-003',
        billDate: hoursAgo(1),
        customerId: cust1Id,
        customerName: 'Anil Deshmukh',
        customerPhone: '9823012345',
        cashierUserId,
        cashierName: 'Ramesh Patil (Cashier)',
        itemCount: 1,
        subtotalPaise: 13600,
        itemDiscountPaise: 0,
        billDiscountPaise: 0,
        totalDiscountPaise: 0,
        taxablePaise: 13600,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
        grandTotalPaise: 13600,
        paymentMode: 'SPLIT',
        paidCashPaise: 5000,
        paidUpiPaise: 8600,
        paidCardPaise: 0,
        paidKhataPaise: 0,
        cashTenderedPaise: 5000,
        changeReturnedPaise: 0,
        loyaltyPointsEarned: 2,
        loyaltyPointsRedeemed: 0,
        loyaltyDiscountPaise: 0,
        status: 'COMPLETED',
        createdAt: hoursAgo(1),
        updatedAt: hoursAgo(1),
      },
    ]);

    await database.bill_items.bulkAdd([
      {
        id: newId(),
        billId: bill1Id,
        productId: atta.id,
        productName: atta.name,
        sku: atta.sku,
        barcode: atta.barcode,
        hsnCode: atta.hsnCode,
        unit: atta.unit,
        quantityBase: 1,
        returnedQtyBase: 0,
        unitSellingPricePaise: atta.sellingPricePaise,
        unitPurchasePricePaise: atta.purchasePricePaise,
        discountPaise: 0,
        gstRatePercent: 5,
        gstInclusive: true,
        taxablePaise: 24286,
        cgstPaise: 607,
        sgstPaise: 607,
        igstPaise: 0,
        lineTotalPaise: 25500,
        createdAt: hoursAgo(3),
        updatedAt: hoursAgo(3),
      },
      {
        id: newId(),
        billId: bill1Id,
        productId: oil.id,
        productName: oil.name,
        sku: oil.sku,
        barcode: oil.barcode,
        hsnCode: oil.hsnCode,
        unit: oil.unit,
        quantityBase: 1,
        returnedQtyBase: 0,
        unitSellingPricePaise: oil.sellingPricePaise,
        unitPurchasePricePaise: oil.purchasePricePaise,
        discountPaise: 0,
        gstRatePercent: 5,
        gstInclusive: true,
        taxablePaise: 13809,
        cgstPaise: 345,
        sgstPaise: 346,
        igstPaise: 0,
        lineTotalPaise: 14500,
        createdAt: hoursAgo(3),
        updatedAt: hoursAgo(3),
      },
      {
        id: newId(),
        billId: bill2Id,
        productId: parle.id,
        productName: parle.name,
        sku: parle.sku,
        barcode: parle.barcode,
        hsnCode: parle.hsnCode,
        unit: parle.unit,
        quantityBase: 2,
        returnedQtyBase: 0,
        unitSellingPricePaise: parle.sellingPricePaise,
        unitPurchasePricePaise: parle.purchasePricePaise,
        discountPaise: 0,
        gstRatePercent: 18,
        gstInclusive: true,
        taxablePaise: 4237,
        cgstPaise: 381,
        sgstPaise: 382,
        igstPaise: 0,
        lineTotalPaise: 5000,
        createdAt: hoursAgo(2),
        updatedAt: hoursAgo(2),
      },
      {
        id: newId(),
        billId: bill2Id,
        productId: milk.id,
        productName: milk.name,
        sku: milk.sku,
        barcode: milk.barcode,
        hsnCode: milk.hsnCode,
        unit: milk.unit,
        quantityBase: 2,
        returnedQtyBase: 0,
        unitSellingPricePaise: milk.sellingPricePaise,
        unitPurchasePricePaise: milk.purchasePricePaise,
        discountPaise: 0,
        gstRatePercent: 0,
        gstInclusive: true,
        taxablePaise: 5100,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        lineTotalPaise: 5100,
        createdAt: hoursAgo(2),
        updatedAt: hoursAgo(2),
      },
      {
        id: newId(),
        billId: bill3Id,
        productId: rice.id,
        productName: rice.name,
        sku: rice.sku,
        barcode: rice.barcode,
        hsnCode: rice.hsnCode,
        unit: rice.unit,
        quantityBase: 2000, // 2 kg
        returnedQtyBase: 0,
        unitSellingPricePaise: rice.sellingPricePaise,
        unitPurchasePricePaise: rice.purchasePricePaise,
        discountPaise: 0,
        gstRatePercent: 0,
        gstInclusive: true,
        taxablePaise: 13600,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        lineTotalPaise: 13600,
        createdAt: hoursAgo(1),
        updatedAt: hoursAgo(1),
      },
    ]);

    await database.payments.bulkAdd([
      {
        id: newId(),
        billId: bill1Id,
        billNumber: 'KOS-DEMO-001',
        customerId: cust2Id,
        paymentDirection: 'INFLOW',
        paymentMode: 'UPI',
        amountPaise: 40000,
        collectedByUserId: cashierUserId,
        collectedByName: 'Ramesh Patil (Cashier)',
        paidAt: hoursAgo(3),
        createdAt: hoursAgo(3),
        updatedAt: hoursAgo(3),
      },
      {
        id: newId(),
        billId: bill2Id,
        billNumber: 'KOS-DEMO-002',
        paymentDirection: 'INFLOW',
        paymentMode: 'CASH',
        amountPaise: 10100,
        collectedByUserId: cashierUserId,
        collectedByName: 'Ramesh Patil (Cashier)',
        paidAt: hoursAgo(2),
        createdAt: hoursAgo(2),
        updatedAt: hoursAgo(2),
      },
      {
        id: newId(),
        billId: bill3Id,
        billNumber: 'KOS-DEMO-003',
        customerId: cust1Id,
        paymentDirection: 'INFLOW',
        paymentMode: 'CASH',
        amountPaise: 5000,
        collectedByUserId: cashierUserId,
        collectedByName: 'Ramesh Patil (Cashier)',
        paidAt: hoursAgo(1),
        createdAt: hoursAgo(1),
        updatedAt: hoursAgo(1),
      },
      {
        id: newId(),
        billId: bill3Id,
        billNumber: 'KOS-DEMO-003',
        customerId: cust1Id,
        paymentDirection: 'INFLOW',
        paymentMode: 'UPI',
        amountPaise: 8600,
        collectedByUserId: cashierUserId,
        collectedByName: 'Ramesh Patil (Cashier)',
        paidAt: hoursAgo(1),
        createdAt: hoursAgo(1),
        updatedAt: hoursAgo(1),
      },
    ]);

    // Open today's cash drawer session with ₹2,000 float
    await database.cash_drawer_sessions.add({
      id: newId(),
      sessionDate: today,
      openedByUserId: cashierUserId,
      openedByName: 'Ramesh Patil (Cashier)',
      openedAt: hoursAgo(4),
      status: 'OPEN',
      openingCashPaise: 200000, // ₹2,000
      openingDenominations: { 500: 2, 200: 2, 100: 4, 50: 4 },
      notes: 'Morning opening float',
      createdAt: hoursAgo(4),
      updatedAt: hoursAgo(4),
    });

    await database.expenses.bulkAdd([
      {
        id: newId(),
        category: 'Tea & Snacks',
        title: 'Morning staff chai & snacks',
        amountPaise: 12000, // ₹120
        expenseDate: today,
        paymentMode: 'CASH',
        editHistory: [],
        recordedByUserId: managerUserId,
        recordedByName: 'Suresh Kulkarni (Manager)',
        createdAt: hoursAgo(2),
        updatedAt: hoursAgo(2),
      },
      {
        id: newId(),
        category: 'Packaging',
        title: 'Biodegradable carry bags (200 pcs)',
        amountPaise: 45000, // ₹450
        expenseDate: today,
        paymentMode: 'UPI',
        editHistory: [],
        recordedByUserId: managerUserId,
        recordedByName: 'Suresh Kulkarni (Manager)',
        createdAt: hoursAgo(3),
        updatedAt: hoursAgo(3),
      },
    ]);

    await database.offers.add({
      id: newId(),
      name: 'Weekend Basket 5% Off',
      description: '5% off on bills ₹1,000 and above',
      offerType: 'MIN_BILL_DISCOUNT',
      minBillPaise: 100000,
      discountValue: 5,
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    });

    await database.audit_logs.add({
      id: newId(),
      action: 'DEMO_STORE_SEEDED',
      entityType: 'store_profiles',
      summary: 'Initialized isolated Demo Store with sample Kirana catalog and bills',
      userId: managerUserId,
      userName: 'Suresh Kulkarni (Manager)',
      role: 'STOCK_MANAGER',
      createdAt: ts,
      updatedAt: ts,
    });
  });
}
