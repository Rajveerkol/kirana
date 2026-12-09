import {
  db,
  newId,
  nowIso,
  recordAuditLog,
  type KiranaDatabase,
} from '@/db/database';
import type { PermissionKey, UserAccount, WorkspaceRole } from '@/db/schema';
import { hashSecret, verifySecret } from '@/domain/security';

export interface AuthSessionUser {
  userId: string;
  username: string;
  displayName: string;
  role: WorkspaceRole;
  staffId: string;
  permissions: PermissionKey[];
  shiftId?: string;
}

export async function getPermissionsForUser(
  user: UserAccount,
  database: KiranaDatabase = db,
): Promise<PermissionKey[]> {
  const [roleDef, staffMember] = await Promise.all([
    database.roles.where('code').equals(user.role).first(),
    database.staff.get(user.staffId),
  ]);

  if (staffMember?.customPermissions && staffMember.customPermissions.length > 0) {
    return staffMember.customPermissions;
  }
  return roleDef?.permissions ?? [];
}

export async function authenticateWithPin(
  params: {
    userId: string;
    pin: string;
    expectedRole?: WorkspaceRole;
  },
  database: KiranaDatabase = db,
): Promise<{ ok: true; session: AuthSessionUser } | { ok: false; error: string }> {
  const user = await database.users.get(params.userId);
  if (!user || !user.isActive) {
    return { ok: false, error: 'Account not found or inactive.' };
  }

  if (params.expectedRole && user.role !== params.expectedRole) {
    return { ok: false, error: 'Unauthorized workspace access for this account.' };
  }

  const validPin = await verifySecret(params.pin, user.pinSecret);
  if (!validPin) {
    await recordAuditLog(database, {
      action: 'AUTH_FAILED',
      entityType: 'users',
      entityId: user.id,
      summary: `Failed PIN attempt for ${user.displayName} (${user.role})`,
      userId: user.id,
      userName: user.displayName,
      role: user.role,
    });
    return { ok: false, error: 'Incorrect PIN. Please try again.' };
  }

  const ts = nowIso();
  const permissions = await getPermissionsForUser(user, database);

  // Close any stale open shift for same user or reuse open shift
  let openShift = await database.shifts
    .where('userId')
    .equals(user.id)
    .and((s) => s.status === 'OPEN')
    .first();

  if (!openShift) {
    const shiftId = newId();
    openShift = {
      id: shiftId,
      userId: user.id,
      staffId: user.staffId,
      staffName: user.displayName,
      role: user.role,
      startedAt: ts,
      status: 'OPEN',
      createdAt: ts,
      updatedAt: ts,
    };
    await database.shifts.add(openShift);
  }

  await database.users.update(user.id, {
    lastLoginAt: ts,
    updatedAt: ts,
  });

  await recordAuditLog(database, {
    action: 'AUTH_LOGIN',
    entityType: 'users',
    entityId: user.id,
    summary: `${user.displayName} signed in to ${user.role} workspace`,
    userId: user.id,
    userName: user.displayName,
    role: user.role,
  });

  return {
    ok: true,
    session: {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      staffId: user.staffId,
      permissions,
      shiftId: openShift.id,
    },
  };
}

export async function logoutSession(
  session: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<void> {
  const ts = nowIso();
  if (session.shiftId) {
    await database.shifts.update(session.shiftId, {
      endedAt: ts,
      status: 'CLOSED',
      updatedAt: ts,
    });
  }

  await recordAuditLog(database, {
    action: 'AUTH_LOGOUT',
    entityType: 'users',
    entityId: session.userId,
    summary: `${session.displayName} signed out of ${session.role} workspace`,
    userId: session.userId,
    userName: session.displayName,
    role: session.role,
  });
}

export function assertPermission(
  session: AuthSessionUser | null,
  requiredPermission: PermissionKey,
  requiredRole?: WorkspaceRole,
): void {
  if (!session) {
    throw new Error('Authentication required.');
  }
  if (requiredRole && session.role !== requiredRole) {
    throw new Error(`Permission denied: requires ${requiredRole} workspace.`);
  }
  if (!session.permissions.includes(requiredPermission)) {
    throw new Error(`Permission denied: missing "${requiredPermission}".`);
  }
}

export async function updateUserPin(
  params: {
    targetUserId: string;
    newPin: string;
    actor: AuthSessionUser;
  },
  database: KiranaDatabase = db,
): Promise<void> {
  assertPermission(params.actor, 'staff.manage', 'STOCK_MANAGER');
  if (!/^\d{4,6}$/.test(params.newPin)) {
    throw new Error('PIN must be 4 to 6 digits.');
  }
  const hashed = await hashSecret(params.newPin);
  const ts = nowIso();
  await database.users.update(params.targetUserId, {
    pinSecret: hashed,
    updatedAt: ts,
  });
  await recordAuditLog(database, {
    action: 'USER_PIN_UPDATED',
    entityType: 'users',
    entityId: params.targetUserId,
    summary: `Updated login PIN for user ${params.targetUserId}`,
    userId: params.actor.userId,
    userName: params.actor.displayName,
    role: params.actor.role,
  });
}
