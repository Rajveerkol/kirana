import {
  db,
  newId,
  nowIso,
  recordAuditLog,
  todayDateStr,
  type KiranaDatabase,
} from '@/db/database';
import type {
  CashDrawerSession,
  CashMovementType,
  Expense,
  ExpenseCategory,
} from '@/db/schema';
import {
  calculateExpectedClosingCash,
  rupeesToPaise,
  sumDenominationsToPaise,
  type Paise,
} from '@/domain/money';
import { assertPermission, type AuthSessionUser } from './authService';

export async function addExpense(
  input: {
    category: ExpenseCategory;
    title: string;
    amountRupees: number;
    expenseDate: string;
    paymentMode: 'CASH' | 'UPI' | 'BANK';
    notes?: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<Expense> {
  assertPermission(actor, 'expenses.manage', 'STOCK_MANAGER');
  const ts = nowIso();
  const amountPaise = rupeesToPaise(input.amountRupees);
  if (amountPaise <= 0) throw new Error('Expense amount must be positive.');

  const expense: Expense = {
    id: newId(),
    category: input.category,
    title: input.title.trim(),
    amountPaise,
    expenseDate: input.expenseDate,
    paymentMode: input.paymentMode,
    notes: input.notes?.trim() || undefined,
    editHistory: [],
    recordedByUserId: actor.userId,
    recordedByName: actor.displayName,
    createdAt: ts,
    updatedAt: ts,
  };

  await database.transaction('rw', [database.expenses, database.audit_logs], async () => {
    await database.expenses.add(expense);
    await recordAuditLog(database, {
      action: 'EXPENSE_ADDED',
      entityType: 'expenses',
      entityId: expense.id,
      summary: `Recorded ${expense.category} expense "${expense.title}" for ₹${(amountPaise / 100).toFixed(2)}`,
      userId: actor.userId,
      userName: actor.displayName,
      role: actor.role,
    });
  });

  return expense;
}

export async function editExpenseWithAudit(
  params: {
    expenseId: string;
    category: ExpenseCategory;
    title: string;
    amountRupees: number;
    expenseDate: string;
    paymentMode: 'CASH' | 'UPI' | 'BANK';
    notes?: string;
    editReason: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<Expense> {
  assertPermission(actor, 'expenses.manage', 'STOCK_MANAGER');
  if (!params.editReason.trim()) throw new Error('Reason for editing expense is required.');

  const existing = await database.expenses.get(params.expenseId);
  if (!existing) throw new Error('Expense not found.');

  const ts = nowIso();
  const nextAmountPaise = rupeesToPaise(params.amountRupees);
  if (nextAmountPaise <= 0) throw new Error('Expense amount must be positive.');

  const updated: Expense = {
    ...existing,
    category: params.category,
    title: params.title.trim(),
    amountPaise: nextAmountPaise,
    expenseDate: params.expenseDate,
    paymentMode: params.paymentMode,
    notes: params.notes?.trim() || undefined,
    editHistory: [
      ...existing.editHistory,
      {
        editedAt: ts,
        editedByName: actor.displayName,
        previousAmountPaise: existing.amountPaise,
        previousTitle: existing.title,
        reason: params.editReason.trim(),
      },
    ],
    updatedAt: ts,
  };

  await database.transaction('rw', [database.expenses, database.audit_logs], async () => {
    await database.expenses.put(updated);
    await recordAuditLog(database, {
      action: 'EXPENSE_EDITED',
      entityType: 'expenses',
      entityId: updated.id,
      summary: `Edited expense "${updated.title}" (₹${(existing.amountPaise / 100).toFixed(2)} -> ₹${(
        nextAmountPaise / 100
      ).toFixed(2)}): ${params.editReason}`,
      userId: actor.userId,
      userName: actor.displayName,
      role: actor.role,
    });
  });

  return updated;
}

export async function openCashDrawerSession(
  params: {
    denominations: Record<number, number>;
    notes?: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<CashDrawerSession> {
  assertPermission(actor, 'cash_drawer.manage');

  const existingOpen = await database.cash_drawer_sessions
    .where('status')
    .equals('OPEN')
    .first();
  if (existingOpen) {
    throw new Error('A cash drawer session is already open. Close it before opening a new one.');
  }

  const openingCashPaise = sumDenominationsToPaise(params.denominations);
  const ts = nowIso();
  const session: CashDrawerSession = {
    id: newId(),
    sessionDate: todayDateStr(),
    openedByUserId: actor.userId,
    openedByName: actor.displayName,
    openedAt: ts,
    status: 'OPEN',
    openingCashPaise,
    openingDenominations: params.denominations,
    notes: params.notes?.trim(),
    createdAt: ts,
    updatedAt: ts,
  };

  await database.cash_drawer_sessions.add(session);
  await recordAuditLog(database, {
    action: 'CASH_DRAWER_OPENED',
    entityType: 'cash_drawer_sessions',
    entityId: session.id,
    summary: `Opened cash drawer with ₹${(openingCashPaise / 100).toFixed(2)}`,
    userId: actor.userId,
    userName: actor.displayName,
    role: actor.role,
  });

  return session;
}

export async function recordCashDrawerMovement(
  params: {
    sessionId: string;
    movementType: CashMovementType;
    amountRupees: number;
    reason: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<void> {
  assertPermission(actor, 'cash_drawer.manage');
  const amountPaise = rupeesToPaise(params.amountRupees);
  if (amountPaise <= 0) throw new Error('Amount must be greater than zero.');
  if (!params.reason.trim()) throw new Error('Reason is required.');

  const session = await database.cash_drawer_sessions.get(params.sessionId);
  if (!session || session.status !== 'OPEN') {
    throw new Error('Cash drawer session is not open.');
  }

  const ts = nowIso();
  await database.cash_movements.add({
    id: newId(),
    sessionId: session.id,
    movementType: params.movementType,
    amountPaise,
    reason: params.reason.trim(),
    recordedByUserId: actor.userId,
    recordedByName: actor.displayName,
    occurredAt: ts,
    createdAt: ts,
    updatedAt: ts,
  });

  await recordAuditLog(database, {
    action: `CASH_${params.movementType}`,
    entityType: 'cash_movements',
    entityId: session.id,
    summary: `${params.movementType}: ₹${(amountPaise / 100).toFixed(2)} — ${params.reason}`,
    userId: actor.userId,
    userName: actor.displayName,
    role: actor.role,
  });
}

export interface LiveCashDrawerMetrics {
  openingCashPaise: Paise;
  cashSalesPaise: Paise;
  cashRefundsPaise: Paise;
  cashExpensesPaise: Paise;
  cashDepositsPaise: Paise;
  floatAddedPaise: Paise;
  expectedCashPaise: Paise;
}

export async function computeLiveDrawerMetrics(
  session: CashDrawerSession,
  database: KiranaDatabase = db,
): Promise<LiveCashDrawerMetrics> {
  const sessionStart = session.openedAt;
  const sessionEnd = session.closedAt ?? nowIso();

  const [payments, expenses, movements] = await Promise.all([
    database.payments.where('paidAt').between(sessionStart, sessionEnd, true, true).toArray(),
    database.expenses
      .where('expenseDate')
      .equals(session.sessionDate)
      .and((e) => e.paymentMode === 'CASH')
      .toArray(),
    database.cash_movements.where('sessionId').equals(session.id).toArray(),
  ]);

  const cashSalesPaise = payments
    .filter((p) => p.paymentDirection === 'INFLOW' && p.paymentMode === 'CASH')
    .reduce((acc, p) => acc + p.amountPaise, 0);

  const cashRefundsPaise = payments
    .filter((p) => p.paymentDirection === 'OUTFLOW' && p.paymentMode === 'CASH' && Boolean(p.billId))
    .reduce((acc, p) => acc + p.amountPaise, 0);

  const cashExpensesPaise = expenses.reduce((acc, e) => acc + e.amountPaise, 0);

  const cashDepositsPaise = movements
    .filter((m) => m.movementType === 'DEPOSIT_TO_BANK' || m.movementType === 'CASH_WITHDRAWAL')
    .reduce((acc, m) => acc + m.amountPaise, 0);

  const floatAddedPaise = movements
    .filter((m) => m.movementType === 'FLOAT_ADDED')
    .reduce((acc, m) => acc + m.amountPaise, 0);

  const expectedCashPaise =
    calculateExpectedClosingCash({
      openingCashPaise: session.openingCashPaise,
      cashSalesPaise,
      cashRefundsPaise,
      cashExpensesPaise,
      cashDepositsPaise,
    }) + floatAddedPaise;

  return {
    openingCashPaise: session.openingCashPaise,
    cashSalesPaise,
    cashRefundsPaise,
    cashExpensesPaise,
    cashDepositsPaise,
    floatAddedPaise,
    expectedCashPaise,
  };
}

export async function closeCashDrawerSession(
  params: {
    sessionId: string;
    closingDenominations: Record<number, number>;
    notes?: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<CashDrawerSession> {
  assertPermission(actor, 'cash_drawer.manage');

  const session = await database.cash_drawer_sessions.get(params.sessionId);
  if (!session || session.status !== 'OPEN') {
    throw new Error('Cash drawer session is not open.');
  }

  const ts = nowIso();
  const metrics = await computeLiveDrawerMetrics(session, database);
  const countedCashPaise = sumDenominationsToPaise(params.closingDenominations);
  const variancePaise = countedCashPaise - metrics.expectedCashPaise;

  const updated: CashDrawerSession = {
    ...session,
    status: 'CLOSED',
    closedByUserId: actor.userId,
    closedByName: actor.displayName,
    closedAt: ts,
    closingCountedCashPaise: countedCashPaise,
    closingDenominations: params.closingDenominations,
    expectedCashPaise: metrics.expectedCashPaise,
    variancePaise,
    notes: params.notes?.trim() || session.notes,
    updatedAt: ts,
  };

  await database.cash_drawer_sessions.put(updated);
  await recordAuditLog(database, {
    action: 'CASH_DRAWER_CLOSED',
    entityType: 'cash_drawer_sessions',
    entityId: session.id,
    summary: `Closed drawer: Counted ₹${(countedCashPaise / 100).toFixed(2)} vs Expected ₹${(
      metrics.expectedCashPaise / 100
    ).toFixed(2)} (Variance: ₹${(variancePaise / 100).toFixed(2)})`,
    userId: actor.userId,
    userName: actor.displayName,
    role: actor.role,
  });

  return updated;
}
