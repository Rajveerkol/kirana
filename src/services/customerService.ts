import {
  db,
  newId,
  nowIso,
  recordAuditLog,
  type KiranaDatabase,
} from '@/db/database';
import type { Customer, CustomerLedgerEntry } from '@/db/schema';
import { rupeesToPaise, type Paise } from '@/domain/money';
import { assertPermission, type AuthSessionUser } from './authService';

export interface CreateCustomerInput {
  name: string;
  phone: string;
  address?: string;
  creditLimitRupees: number;
  openingBalanceRupees: number;
}

export async function createCustomer(
  input: CreateCustomerInput,
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<Customer> {
  assertPermission(actor, 'khata.view');

  const phone = input.phone.trim();
  const existing = await database.customers.where('phone').equals(phone).first();
  if (existing) {
    throw new Error(`Customer with phone ${phone} already exists ("${existing.name}").`);
  }

  const ts = nowIso();
  const openingPaise = rupeesToPaise(input.openingBalanceRupees);
  const creditLimitPaise = rupeesToPaise(input.creditLimitRupees);

  const customer: Customer = {
    id: newId(),
    name: input.name.trim(),
    phone,
    address: input.address?.trim() || undefined,
    creditLimitPaise,
    openingBalancePaise: openingPaise,
    currentBalancePaise: openingPaise,
    loyaltyPoints: 0,
    totalSpentPaise: 0,
    billCount: 0,
    isActive: true,
    createdAt: ts,
    updatedAt: ts,
  };

  await database.transaction(
    'rw',
    [database.customers, database.customer_ledger, database.audit_logs],
    async () => {
      await database.customers.add(customer);
      if (openingPaise > 0) {
        await database.customer_ledger.add({
          id: newId(),
          customerId: customer.id,
          entryType: 'OPENING_BALANCE',
          amountPaise: openingPaise,
          direction: 'DEBIT',
          balanceAfterPaise: openingPaise,
          notes: 'Initial opening balance',
          performedByUserId: actor.userId,
          performedByName: actor.displayName,
          createdAt: ts,
          updatedAt: ts,
        });
      }
      await recordAuditLog(database, {
        action: 'CUSTOMER_CREATED',
        entityType: 'customers',
        entityId: customer.id,
        summary: `Added customer "${customer.name}" (${customer.phone})`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return customer;
}

export async function recordCustomerKhataPayment(
  params: {
    customerId: string;
    amountPaise: Paise;
    paymentMode: 'CASH' | 'UPI' | 'CARD';
    notes?: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<{ updatedCustomer: Customer; ledgerEntry: CustomerLedgerEntry }> {
  assertPermission(actor, 'khata.collect_payment');

  const amount = Math.round(params.amountPaise);
  if (amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  let updatedCustomer!: Customer;
  let ledgerEntry!: CustomerLedgerEntry;
  const ts = nowIso();

  await database.transaction(
    'rw',
    [database.customers, database.customer_ledger, database.payments, database.audit_logs],
    async () => {
      const customer = await database.customers.get(params.customerId);
      if (!customer) throw new Error('Customer not found.');

      const nextBalance = customer.currentBalancePaise - amount;
      updatedCustomer = {
        ...customer,
        currentBalancePaise: nextBalance,
        updatedAt: ts,
      };
      await database.customers.put(updatedCustomer);

      ledgerEntry = {
        id: newId(),
        customerId: customer.id,
        entryType: 'PAYMENT_RECEIVED',
        amountPaise: amount,
        direction: 'CREDIT',
        balanceAfterPaise: nextBalance,
        paymentMode: params.paymentMode,
        notes: params.notes?.trim() || `Udhaar payment via ${params.paymentMode}`,
        performedByUserId: actor.userId,
        performedByName: actor.displayName,
        createdAt: ts,
        updatedAt: ts,
      };
      await database.customer_ledger.add(ledgerEntry);

      await database.payments.add({
        id: newId(),
        customerId: customer.id,
        paymentDirection: 'INFLOW',
        paymentMode: params.paymentMode,
        amountPaise: amount,
        reference: `KHATA-${customer.name}`,
        collectedByUserId: actor.userId,
        collectedByName: actor.displayName,
        paidAt: ts,
        createdAt: ts,
        updatedAt: ts,
      });

      await recordAuditLog(database, {
        action: 'KHATA_PAYMENT_RECEIVED',
        entityType: 'customers',
        entityId: customer.id,
        summary: `Collected ₹${(amount / 100).toFixed(2)} (${params.paymentMode}) from ${customer.name}`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return { updatedCustomer, ledgerEntry };
}

export async function recordCustomerLedgerAdjustment(
  params: {
    customerId: string;
    type: 'DEBIT_ADJUSTMENT' | 'CREDIT_ADJUSTMENT';
    amountPaise: Paise;
    notes: string;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<CustomerLedgerEntry> {
  assertPermission(actor, 'khata.collect_payment');
  const amount = Math.round(params.amountPaise);
  if (amount <= 0) throw new Error('Adjustment amount must be greater than zero.');
  if (!params.notes.trim()) throw new Error('Reason/notes required for ledger adjustment.');

  let entry!: CustomerLedgerEntry;
  const ts = nowIso();

  await database.transaction(
    'rw',
    [database.customers, database.customer_ledger, database.audit_logs],
    async () => {
      const customer = await database.customers.get(params.customerId);
      if (!customer) throw new Error('Customer not found.');

      const direction = params.type === 'DEBIT_ADJUSTMENT' ? 'DEBIT' : 'CREDIT';
      const nextBalance =
        direction === 'DEBIT'
          ? customer.currentBalancePaise + amount
          : customer.currentBalancePaise - amount;

      await database.customers.update(customer.id, {
        currentBalancePaise: nextBalance,
        updatedAt: ts,
      });

      entry = {
        id: newId(),
        customerId: customer.id,
        entryType: params.type,
        amountPaise: amount,
        direction,
        balanceAfterPaise: nextBalance,
        paymentMode: 'ADJUSTMENT',
        notes: params.notes.trim(),
        performedByUserId: actor.userId,
        performedByName: actor.displayName,
        createdAt: ts,
        updatedAt: ts,
      };
      await database.customer_ledger.add(entry);

      await recordAuditLog(database, {
        action: `KHATA_${params.type}`,
        entityType: 'customers',
        entityId: customer.id,
        summary: `${params.type} of ₹${(amount / 100).toFixed(2)} for ${customer.name}: ${params.notes}`,
        userId: actor.userId,
        userName: actor.displayName,
        role: actor.role,
      });
    },
  );

  return entry;
}

export async function updateCustomerDetails(
  customerId: string,
  patch: {
    name?: string;
    phone?: string;
    address?: string;
    creditLimitRupees?: number;
  },
  actor: AuthSessionUser,
  database: KiranaDatabase = db,
): Promise<Customer> {
  assertPermission(actor, 'khata.view');
  const existing = await database.customers.get(customerId);
  if (!existing) throw new Error('Customer not found.');

  if (patch.phone && patch.phone.trim() !== existing.phone) {
    const dup = await database.customers.where('phone').equals(patch.phone.trim()).first();
    if (dup && dup.id !== customerId) {
      throw new Error(`Phone ${patch.phone} already belongs to "${dup.name}".`);
    }
  }

  const updated: Customer = {
    ...existing,
    name: patch.name !== undefined ? patch.name.trim() : existing.name,
    phone: patch.phone !== undefined ? patch.phone.trim() : existing.phone,
    address: patch.address !== undefined ? patch.address.trim() : existing.address,
    creditLimitPaise:
      patch.creditLimitRupees !== undefined
        ? rupeesToPaise(patch.creditLimitRupees)
        : existing.creditLimitPaise,
    updatedAt: nowIso(),
  };

  await database.customers.put(updated);
  await recordAuditLog(database, {
    action: 'CUSTOMER_UPDATED',
    entityType: 'customers',
    entityId: customerId,
    summary: `Updated profile for customer "${updated.name}"`,
    userId: actor.userId,
    userName: actor.displayName,
    role: actor.role,
  });

  return updated;
}
