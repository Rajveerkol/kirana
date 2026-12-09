import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION, db, nowIso, type KiranaDatabase } from './database';

export const BACKUP_FORMAT_ID = 'KIRANA_OS_BACKUP_V1';

export type BackupTableName =
  | 'settings'
  | 'store_profiles'
  | 'users'
  | 'staff'
  | 'roles'
  | 'shifts'
  | 'categories'
  | 'products'
  | 'inventory'
  | 'stock_movements'
  | 'batches'
  | 'suppliers'
  | 'supplier_ledger'
  | 'purchase_orders'
  | 'purchase_order_items'
  | 'goods_receipts'
  | 'customers'
  | 'customer_ledger'
  | 'bills'
  | 'bill_items'
  | 'payments'
  | 'held_bills'
  | 'returns'
  | 'return_items'
  | 'expenses'
  | 'cash_drawer_sessions'
  | 'cash_movements'
  | 'offers'
  | 'combos'
  | 'loyalty_transactions'
  | 'audit_logs'
  | 'notifications';

export const BACKUP_TABLES: BackupTableName[] = [
  'settings',
  'store_profiles',
  'users',
  'staff',
  'roles',
  'shifts',
  'categories',
  'products',
  'inventory',
  'stock_movements',
  'batches',
  'suppliers',
  'supplier_ledger',
  'purchase_orders',
  'purchase_order_items',
  'goods_receipts',
  'customers',
  'customer_ledger',
  'bills',
  'bill_items',
  'payments',
  'held_bills',
  'returns',
  'return_items',
  'expenses',
  'cash_drawer_sessions',
  'cash_movements',
  'offers',
  'combos',
  'loyalty_transactions',
  'audit_logs',
  'notifications',
];

export interface BackupPayload {
  format: typeof BACKUP_FORMAT_ID;
  schemaVersion: number;
  exportedAt: string;
  storeName: string;
  isDemoMode: boolean;
  totalRecords: number;
  recordCounts: Record<BackupTableName, number>;
  tables: Record<BackupTableName, Array<Record<string, unknown> & { id: string }>>;
}

const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT_ID),
  schemaVersion: z.number().int().min(1).max(CURRENT_SCHEMA_VERSION),
  exportedAt: z.string().min(10),
  storeName: z.string().min(1),
  isDemoMode: z.boolean().optional().default(false),
  totalRecords: z.number().int().nonnegative(),
  recordCounts: z.record(z.string(), z.number().int().nonnegative()),
  tables: z.record(
    z.string(),
    z.array(
      z
        .object({
          id: z.string().min(1),
        })
        .passthrough(),
    ),
  ),
});

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
  warnings: string[];
}

export async function createBackupPayload(database: KiranaDatabase = db): Promise<BackupPayload> {
  const tablesData = {} as Record<BackupTableName, Array<Record<string, unknown> & { id: string }>>;
  const counts = {} as Record<BackupTableName, number>;
  let totalRecords = 0;

  for (const name of BACKUP_TABLES) {
    const rows = (await database.table(name).toArray()) as Array<
      Record<string, unknown> & { id: string }
    >;
    tablesData[name] = rows;
    counts[name] = rows.length;
    totalRecords += rows.length;
  }

  const profiles = await database.store_profiles.toArray();
  const storeName = profiles[0]?.storeName ?? 'KIRANA OS Store';
  const isDemoMode = Boolean(profiles[0]?.isDemoMode);

  const exportedAt = nowIso();

  // Persist last backup metadata in settings if available
  const existingSettings = await database.settings.where('key').equals('app_settings').first();
  if (existingSettings) {
    await database.settings.update(existingSettings.id, {
      lastBackupAt: exportedAt,
      lastBackupRecordCount: totalRecords,
      updatedAt: exportedAt,
    });
  }

  return {
    format: BACKUP_FORMAT_ID,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt,
    storeName,
    isDemoMode,
    totalRecords,
    recordCounts: counts,
    tables: tablesData,
  };
}

export function validateBackupJson(rawJson: string): BackupValidationResult {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { valid: false, error: 'Invalid JSON file. Could not parse backup.', warnings };
  }

  const check = backupSchema.safeParse(parsed);
  if (!check.success) {
    return {
      valid: false,
      error: `Invalid KIRANA OS backup structure: ${check.error.issues[0]?.message ?? 'schema mismatch'}`,
      warnings,
    };
  }

  const payload = check.data as BackupPayload;

  // Ensure no disallowed workspace tables exist
  const disallowedKeys = Object.keys(payload.tables).filter(
    (k) => !BACKUP_TABLES.includes(k as BackupTableName),
  );
  if (disallowedKeys.length > 0) {
    warnings.push(`Ignored unrecognized tables: ${disallowedKeys.join(', ')}`);
  }

  if (payload.schemaVersion > CURRENT_SCHEMA_VERSION) {
    return {
      valid: false,
      error: `Backup schema v${payload.schemaVersion} is newer than this app (v${CURRENT_SCHEMA_VERSION}). Update app before restoring.`,
      warnings,
    };
  }

  return { valid: true, payload, warnings };
}

export type RestoreMode = 'REPLACE' | 'MERGE';

export interface RestoreSummary {
  mode: RestoreMode;
  restoredCount: number;
  skippedDuplicates: number;
  recoveryBackup: BackupPayload;
}

/**
 * Restore backup atomically.
 * Always creates an automatic pre-restore recovery snapshot first.
 * In REPLACE mode, clears tables and restores backup cleanly.
 * In MERGE mode, inserts missing IDs and avoids duplicate primary/unique keys.
 */
export async function restoreFromBackup(
  payload: BackupPayload,
  mode: RestoreMode,
  database: KiranaDatabase = db,
): Promise<RestoreSummary> {
  // Always capture recovery snapshot before mutating state
  const recoveryBackup = await createBackupPayload(database);

  let restoredCount = 0;
  let skippedDuplicates = 0;

  await database.transaction('rw', database.tables, async () => {
    if (mode === 'REPLACE') {
      await Promise.all(database.tables.map((t) => t.clear()));
      for (const tableName of BACKUP_TABLES) {
        const rows = payload.tables[tableName] ?? [];
        if (rows.length > 0) {
          await database.table(tableName).bulkAdd(rows);
          restoredCount += rows.length;
        }
      }
      return;
    }

    // Validated MERGE with duplicate prevention
    for (const tableName of BACKUP_TABLES) {
      const incoming = payload.tables[tableName] ?? [];
      if (incoming.length === 0) continue;

      const table = database.table(tableName);
      const existingRows = (await table.toArray()) as Array<Record<string, unknown> & { id: string }>;
      const existingIds = new Set(existingRows.map((r) => r.id));

      // Also track unique natural keys on key tables to prevent duplicate constraint failures
      const existingBarcodes =
        tableName === 'products'
          ? new Set(existingRows.map((r) => String(r.barcode ?? '')))
          : null;
      const existingSkus =
        tableName === 'products' ? new Set(existingRows.map((r) => String(r.sku ?? ''))) : null;
      const existingPhones =
        tableName === 'customers' ? new Set(existingRows.map((r) => String(r.phone ?? ''))) : null;
      const existingBillNums =
        tableName === 'bills'
          ? new Set(existingRows.map((r) => String(r.billNumber ?? '')))
          : null;
      const existingUsernames =
        tableName === 'users'
          ? new Set(existingRows.map((r) => String(r.username ?? '')))
          : null;
      const existingSettingKeys =
        tableName === 'settings' ? new Set(existingRows.map((r) => String(r.key ?? ''))) : null;
      const existingRoleCodes =
        tableName === 'roles' ? new Set(existingRows.map((r) => String(r.code ?? ''))) : null;

      const toInsert: Array<Record<string, unknown> & { id: string }> = [];

      for (const row of incoming) {
        if (existingIds.has(row.id)) {
          skippedDuplicates += 1;
          continue;
        }
        if (
          existingBarcodes &&
          (existingBarcodes.has(String(row.barcode ?? '')) ||
            existingSkus?.has(String(row.sku ?? '')))
        ) {
          skippedDuplicates += 1;
          continue;
        }
        if (existingPhones && existingPhones.has(String(row.phone ?? ''))) {
          skippedDuplicates += 1;
          continue;
        }
        if (existingBillNums && existingBillNums.has(String(row.billNumber ?? ''))) {
          skippedDuplicates += 1;
          continue;
        }
        if (existingUsernames && existingUsernames.has(String(row.username ?? ''))) {
          skippedDuplicates += 1;
          continue;
        }
        if (existingSettingKeys && existingSettingKeys.has(String(row.key ?? ''))) {
          skippedDuplicates += 1;
          continue;
        }
        if (existingRoleCodes && existingRoleCodes.has(String(row.code ?? ''))) {
          skippedDuplicates += 1;
          continue;
        }

        existingIds.add(row.id);
        toInsert.push(row);
      }

      if (toInsert.length > 0) {
        await table.bulkAdd(toInsert);
        restoredCount += toInsert.length;
      }
    }
  });

  return {
    mode,
    restoredCount,
    skippedDuplicates,
    recoveryBackup,
  };
}
