import {
  db,
  newId,
  nowIso,
  recordAuditLog,
  type KiranaDatabase,
} from '@/db/database';
import type { Category, Product } from '@/db/schema';
import { rupeesToPaise } from '@/domain/money';
import { isLooseUnit, toBaseQuantity, type ProductUnit } from '@/domain/units';
import { assertPermission, type AuthSessionUser } from './authService';

export interface CreateProductInput {
  name: string;
  sku: string;
  barcode: string;
  categoryId: string;
  brand: string;
  unit: ProductUnit;
  purchasePriceRupees: number;
  sellingPriceRupees: number;
  mrpRupees?: number;
  gstRatePercent: number;
  gstInclusive: boolean;
  hsnCode?: string;
  openingStockDisplay: number;
  minStockDisplay: number;
  maxStockDisplay: number;
  expiryDate?: string;
  supplierId?: string;
  description?: string;
  imageDataUrl?: string;
}

export function generateUniqueBarcode(): string {
  const randomDigits = Math.floor(100000000 + Math.random() * 900000000);
  return `890${randomDigits}`;
}

export async function createProduct(
  input: CreateProductInput,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<Product> {
  assertPermission(actor, 'products.manage', 'STOCK_MANAGER');

  const sku = input.sku.trim().toUpperCase();
  const barcode = input.barcode.trim();

  const [existingSku, existingBarcode] = await Promise.all([
    database.products.where('sku').equals(sku).first(),
    database.products.where('barcode').equals(barcode).first(),
  ]);

  if (existingSku) {
    throw new Error(`SKU "${sku}" already exists on product "${existingSku.name}".`);
  }
  if (existingBarcode) {
    throw new Error(`Barcode "${barcode}" is already assigned to "${existingBarcode.name}".`);
  }

  const ts = nowIso();
  const openingBase = toBaseQuantity(input.openingStockDisplay, input.unit);
  const minBase = toBaseQuantity(input.minStockDisplay, input.unit);
  const maxBase = toBaseQuantity(input.maxStockDisplay, input.unit);
  const purchasePaise = rupeesToPaise(input.purchasePriceRupees);
  const sellingPaise = rupeesToPaise(input.sellingPriceRupees);
  const mrpPaise = input.mrpRupees ? rupeesToPaise(input.mrpRupees) : undefined;

  const product: Product = {
    id: newId(),
    name: input.name.trim(),
    sku,
    barcode,
    categoryId: input.categoryId,
    brand: input.brand.trim() || 'Generic',
    unit: input.unit,
    purchasePricePaise: purchasePaise,
    sellingPricePaise: sellingPaise,
    mrpPaise,
    gstRatePercent: input.gstRatePercent,
    gstInclusive: input.gstInclusive,
    hsnCode: input.hsnCode?.trim() || undefined,
    openingStockBase: openingBase,
    currentStockBase: openingBase,
    minStockBase: minBase,
    maxStockBase: maxBase,
    expiryDate: input.expiryDate || undefined,
    supplierId: input.supplierId || undefined,
    imageDataUrl: input.imageDataUrl || undefined,
    description: input.description?.trim() || undefined,
    isLoose: isLooseUnit(input.unit),
    isActive: true,
    createdAt: ts,
    updatedAt: ts,
  };

  await database.transaction(
    'rw',
    [database.products, database.inventory, database.stock_movements, database.batches, database.audit_logs],
    async () => {
      await database.products.add(product);
      await database.inventory.add({
        id: newId(),
        productId: product.id,
        totalStockBase: openingBase,
        reservedStockBase: 0,
        availableStockBase: openingBase,
        averageCostPaise: purchasePaise,
        lastRestockedAt: openingBase > 0 ? ts : undefined,
        createdAt: ts,
        updatedAt: ts,
      });

      if (openingBase > 0) {
        await database.stock_movements.add({
          id: newId(),
          productId: product.id,
          productName: product.name,
          movementType: 'OPENING',
          deltaBase: openingBase,
          balanceAfterBase: openingBase,
          unitCostPaise: purchasePaise,
          reason: 'Opening stock on product creation',
          performedByUserId: actor.userId,
          performedByName: actor.displayName,
          createdAt: ts,
          updatedAt: ts,
        });

        if (product.expiryDate) {
          await database.batches.add({
            id: newId(),
            productId: product.id,
            batchNumber: `OPN-${sku}`,
            quantityBase: openingBase,
            remainingBase: openingBase,
            purchasePricePaise: purchasePaise,
            expiryDate: product.expiryDate,
            receivedAt: ts,
            status: 'ACTIVE',
            createdAt: ts,
            updatedAt: ts,
          });
        }
      }

      await recordAuditLog(database, {
        action: 'PRODUCT_CREATED',
        entityType: 'products',
        entityId: product.id,
        summary: `Created product "${product.name}" (${sku})`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return product;
}

export async function updateProduct(
  productId: string,
  patch: Partial<Omit<CreateProductInput, 'openingStockDisplay'>> & { isActive?: boolean },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<Product> {
  assertPermission(actor, 'products.manage', 'STOCK_MANAGER');

  const existing = await database.products.get(productId);
  if (!existing) throw new Error('Product not found.');

  const nextSku = patch.sku ? patch.sku.trim().toUpperCase() : existing.sku;
  const nextBarcode = patch.barcode ? patch.barcode.trim() : existing.barcode;

  if (nextSku !== existing.sku) {
    const dup = await database.products.where('sku').equals(nextSku).first();
    if (dup && dup.id !== productId) throw new Error(`SKU "${nextSku}" already in use.`);
  }
  if (nextBarcode !== existing.barcode) {
    const dup = await database.products.where('barcode').equals(nextBarcode).first();
    if (dup && dup.id !== productId) throw new Error(`Barcode "${nextBarcode}" already in use.`);
  }

  const nextUnit = patch.unit ?? existing.unit;
  const ts = nowIso();

  const updated: Product = {
    ...existing,
    name: patch.name !== undefined ? patch.name.trim() : existing.name,
    sku: nextSku,
    barcode: nextBarcode,
    categoryId: patch.categoryId ?? existing.categoryId,
    brand: patch.brand !== undefined ? patch.brand.trim() : existing.brand,
    unit: nextUnit,
    purchasePricePaise:
      patch.purchasePriceRupees !== undefined
        ? rupeesToPaise(patch.purchasePriceRupees)
        : existing.purchasePricePaise,
    sellingPricePaise:
      patch.sellingPriceRupees !== undefined
        ? rupeesToPaise(patch.sellingPriceRupees)
        : existing.sellingPricePaise,
    mrpPaise: patch.mrpRupees !== undefined ? rupeesToPaise(patch.mrpRupees) : existing.mrpPaise,
    gstRatePercent: patch.gstRatePercent ?? existing.gstRatePercent,
    gstInclusive: patch.gstInclusive ?? existing.gstInclusive,
    hsnCode: patch.hsnCode !== undefined ? patch.hsnCode.trim() : existing.hsnCode,
    minStockBase:
      patch.minStockDisplay !== undefined
        ? toBaseQuantity(patch.minStockDisplay, nextUnit)
        : existing.minStockBase,
    maxStockBase:
      patch.maxStockDisplay !== undefined
        ? toBaseQuantity(patch.maxStockDisplay, nextUnit)
        : existing.maxStockBase,
    expiryDate: patch.expiryDate !== undefined ? patch.expiryDate : existing.expiryDate,
    supplierId: patch.supplierId !== undefined ? patch.supplierId : existing.supplierId,
    description: patch.description !== undefined ? patch.description.trim() : existing.description,
    imageDataUrl: patch.imageDataUrl !== undefined ? patch.imageDataUrl : existing.imageDataUrl,
    isLoose: isLooseUnit(nextUnit),
    isActive: patch.isActive ?? existing.isActive,
    updatedAt: ts,
  };

  await database.transaction('rw', [database.products, database.audit_logs], async () => {
    await database.products.put(updated);
    await recordAuditLog(database, {
      action: 'PRODUCT_UPDATED',
      entityType: 'products',
      entityId: productId,
      summary: `Updated product "${updated.name}" (${updated.sku})`,
      userId: actor.userId,
      userName: actor.displayName,
      role: actor.role,
    });
  });

  return updated;
}

export async function toggleProductArchive(
  productId: string,
  isActive: boolean,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<void> {
  assertPermission(actor, 'products.manage', 'STOCK_MANAGER');
  const existing = await database.products.get(productId);
  if (!existing) throw new Error('Product not found.');

  await database.transaction('rw', [database.products, database.audit_logs], async () => {
    await database.products.update(productId, { isActive, updatedAt: nowIso() });
    await recordAuditLog(database, {
      action: isActive ? 'PRODUCT_RESTORED' : 'PRODUCT_ARCHIVED',
      entityType: 'products',
      entityId: productId,
      summary: `${isActive ? 'Restored' : 'Archived'} product "${existing.name}"`,
      userId: actor.userId,
      userName: actor.displayName,
      role: actor.role,
    });
  });
}

export async function createCategory(
  input: { name: string; color: string },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<Category> {
  assertPermission(actor, 'products.manage', 'STOCK_MANAGER');
  const name = input.name.trim();
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const existing = await database.categories.where('slug').equals(slug).first();
  if (existing) throw new Error(`Category "${name}" already exists.`);

  const count = await database.categories.count();
  const ts = nowIso();
  const cat: Category = {
    id: newId(),
    name,
    slug,
    color: input.color,
    sortOrder: count + 1,
    isActive: true,
    createdAt: ts,
    updatedAt: ts,
  };

  await database.categories.add(cat);
  await recordAuditLog(database, {
    action: 'CATEGORY_CREATED',
    entityType: 'categories',
    entityId: cat.id,
    summary: `Created category "${cat.name}"`,
    userId: actor.userId,
    userName: actor.displayName,
    role: actor.role,
  });
  return cat;
}
