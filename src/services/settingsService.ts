import {
  db,
  newId,
  nowIso,
  recordAuditLog,
  type KiranaDatabase,
} from '@/db/database';
import type {
  AppSettings,
  ComboBundle,
  OfferRule,
  PermissionKey,
  StaffMember,
  StoreProfile,
  WorkspaceRole,
} from '@/db/schema';
import { hashSecret } from '@/domain/security';
import { rupeesToPaise } from '@/domain/money';
import { assertPermission, type AuthSessionUser } from './authService';

export async function updateStoreProfile(
  patch: Partial<Omit<StoreProfile, 'id' | 'createdAt' | 'updatedAt' | 'isDemoMode' | 'initializedAt'>>,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<StoreProfile> {
  assertPermission(actor, 'settings.manage', 'STOCK_MANAGER');
  const existing = await database.store_profiles.toCollection().first();
  if (!existing) throw new Error('Store profile not found.');

  const updated: StoreProfile = {
    ...existing,
    ...patch,
    updatedAt: nowIso(),
  };

  await database.store_profiles.put(updated);
  await recordAuditLog(database, {
    action: 'STORE_PROFILE_UPDATED',
    entityType: 'store_profiles',
    entityId: updated.id,
    summary: `Updated store profile "${updated.storeName}"`,
    userId: actor.userId,
    userName: actor.displayName,
    role: actor.role,
  });

  return updated;
}

export async function updateAppSettings(
  patch: Partial<Omit<AppSettings, 'id' | 'key' | 'createdAt' | 'updatedAt'>>,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<AppSettings> {
  assertPermission(actor, 'settings.manage', 'STOCK_MANAGER');
  const existing = await database.settings.where('key').equals('app_settings').first();
  if (!existing) throw new Error('App settings record not found.');

  const updated: AppSettings = {
    ...existing,
    ...patch,
    updatedAt: nowIso(),
  };

  await database.settings.put(updated);
  await recordAuditLog(database, {
    action: 'SETTINGS_UPDATED',
    entityType: 'settings',
    entityId: updated.id,
    summary: 'Updated application configuration settings',
    userId: actor.userId,
    userName: actor.displayName,
    role: actor.role,
  });

  return updated;
}

export async function addStaffAndAccount(
  input: {
    name: string;
    phone: string;
    role: WorkspaceRole;
    username: string;
    pin: string;
    customPermissions?: PermissionKey[];
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<StaffMember> {
  assertPermission(actor, 'staff.manage', 'STOCK_MANAGER');
  const username = input.username.trim().toLowerCase();
  const existingUser = await database.users.where('username').equals(username).first();
  if (existingUser) throw new Error(`Username "${username}" is already taken.`);
  if (!/^\d{4,6}$/.test(input.pin)) throw new Error('PIN must be 4 to 6 digits.');

  const ts = nowIso();
  const staffId = newId();
  const userId = newId();
  const pinSecret = await hashSecret(input.pin);

  const staff: StaffMember = {
    id: staffId,
    name: input.name.trim(),
    phone: input.phone.trim(),
    role: input.role,
    customPermissions: input.customPermissions,
    isActive: true,
    joinedAt: ts,
    createdAt: ts,
    updatedAt: ts,
  };

  await database.transaction(
    'rw',
    [database.staff, database.users, database.audit_logs],
    async () => {
      await database.staff.add(staff);
      await database.users.add({
        id: userId,
        username,
        displayName: staff.name,
        role: input.role,
        staffId,
        pinSecret,
        isActive: true,
        createdAt: ts,
        updatedAt: ts,
      });
      await recordAuditLog(database, {
        action: 'STAFF_CREATED',
        entityType: 'staff',
        entityId: staffId,
        summary: `Added ${input.role} staff member "${staff.name}" (@${username})`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return staff;
}

export async function updateRolePermissions(
  roleCode: WorkspaceRole,
  permissions: PermissionKey[],
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<void> {
  assertPermission(actor, 'staff.manage', 'STOCK_MANAGER');
  const role = await database.roles.where('code').equals(roleCode).first();
  if (!role) throw new Error('Role not found.');

  await database.roles.update(role.id, {
    permissions,
    updatedAt: nowIso(),
  });
  await recordAuditLog(database, {
    action: 'ROLE_PERMISSIONS_UPDATED',
    entityType: 'roles',
    entityId: role.id,
    summary: `Updated permissions for ${roleCode} (${permissions.length} permissions enabled)`,
    userId: actor.userId,
    userName: actor.displayName,
    role: actor.role,
  });
}

export async function createOfferRule(
  input: {
    name: string;
    description: string;
    offerType: OfferRule['offerType'];
    minBillRupees?: number;
    discountValue: number;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<OfferRule> {
  assertPermission(actor, 'settings.manage', 'STOCK_MANAGER');
  const ts = nowIso();
  const offer: OfferRule = {
    id: newId(),
    name: input.name.trim(),
    description: input.description.trim(),
    offerType: input.offerType,
    minBillPaise: input.minBillRupees ? rupeesToPaise(input.minBillRupees) : undefined,
    discountValue:
      input.offerType === 'FLAT_OFF' ? rupeesToPaise(input.discountValue) : input.discountValue,
    isActive: true,
    createdAt: ts,
    updatedAt: ts,
  };
  await database.offers.add(offer);
  return offer;
}

export async function createComboBundle(
  input: {
    name: string;
    sku: string;
    comboPriceRupees: number;
    items: ComboBundle['items'];
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<ComboBundle> {
  assertPermission(actor, 'products.manage', 'STOCK_MANAGER');
  const ts = nowIso();
  const combo: ComboBundle = {
    id: newId(),
    name: input.name.trim(),
    sku: input.sku.trim().toUpperCase(),
    comboPricePaise: rupeesToPaise(input.comboPriceRupees),
    items: input.items,
    isActive: true,
    createdAt: ts,
    updatedAt: ts,
  };
  await database.combos.add(combo);
  return combo;
}

export async function markAllNotificationsRead(database: KiranaDatabase = db): Promise<void> {
  const unread = await database.notifications.filter((n) => !n.isRead).toArray();
  const ts = nowIso();
  await database.notifications.bulkPut(
    unread.map((n) => ({ ...n, isRead: true, updatedAt: ts })),
  );
}
