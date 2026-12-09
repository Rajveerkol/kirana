import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  BookOpen,
  Download,
  MessageCircle,
  Phone,
  Plus,
  Search,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { db } from '@/db/database';
import type { Customer, CustomerLedgerEntry } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from '@/store/useUIStore';
import {
  createCustomer,
  recordCustomerKhataPayment,
  recordCustomerLedgerAdjustment,
} from '@/services/customerService';
import {
  buildWhatsAppKhataReminderUrl,
  exportCustomerLedgerPdf,
} from '@/domain/exports';
import { formatINR, rupeesToPaise } from '@/domain/money';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { Badge } from '@/design/components/Badge';
import { BottomSheet } from '@/design/components/BottomSheet';
import { EmptyState } from '@/design/components/EmptyState';
import { AnimatedNumber } from '@/design/components/AnimatedNumber';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function KhataPage() {
  const session = useAuthStore((s) => s.session);
  const customers = useLiveQuery(() => db.customers.orderBy('name').toArray(), []) ?? [];
  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []) ?? null;

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'DUE_ONLY'>('ALL');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newCreditLimit, setNewCreditLimit] = useState('5000');
  const [newOpeningBal, setNewOpeningBal] = useState('0');

  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [payNotes, setPayNotes] = useState('');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustType, setAdjustType] = useState<'DEBIT_ADJUSTMENT' | 'CREDIT_ADJUSTMENT'>('DEBIT_ADJUSTMENT');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustNotes, setAdjustNotes] = useState('');

  const selectedLedger = useLiveQuery(
    (): Promise<CustomerLedgerEntry[]> =>
      selectedCustomer
        ? db.customer_ledger
            .where('customerId')
            .equals(selectedCustomer.id)
            .reverse()
            .sortBy('createdAt')
        : Promise.resolve([]),
    [selectedCustomer?.id],
    [] as CustomerLedgerEntry[],
  );

  const liveSelectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomer?.id) ?? selectedCustomer,
    [customers, selectedCustomer],
  );

  const totalPendingPaise = useMemo(
    () => customers.reduce((acc, c) => acc + Math.max(0, c.currentBalancePaise), 0),
    [customers],
  );

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (filterMode === 'DUE_ONLY' && c.currentBalancePaise <= 0) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.phone.includes(q);
    });
  }, [customers, filterMode, query]);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      const created = await createCustomer(
        {
          name: newName,
          phone: newPhone,
          address: newAddress,
          creditLimitRupees: Number.parseFloat(newCreditLimit || '5000'),
          openingBalanceRupees: Number.parseFloat(newOpeningBal || '0'),
        },
        session,
      );
      setAddOpen(false);
      setNewName('');
      setNewPhone('');
      setNewAddress('');
      setNewOpeningBal('0');
      setSelectedCustomer(created);
      toast.success('Customer Added', created.name);
    } catch (err) {
      toast.error('Could not add customer', (err as Error).message);
    }
  };

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !liveSelectedCustomer) return;
    try {
      const amountPaise = rupeesToPaise(payAmount);
      await recordCustomerKhataPayment(
        {
          customerId: liveSelectedCustomer.id,
          amountPaise,
          paymentMode: payMode,
          notes: payNotes,
        },
        session,
      );
      setPayAmount('');
      setPayNotes('');
      toast.success('Khata Payment Recorded', `${formatINR(amountPaise)} received`);
    } catch (err) {
      toast.error('Payment failed', (err as Error).message);
    }
  };

  const handleAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !liveSelectedCustomer) return;
    try {
      await recordCustomerLedgerAdjustment(
        {
          customerId: liveSelectedCustomer.id,
          type: adjustType,
          amountPaise: rupeesToPaise(adjustAmount),
          notes: adjustNotes,
        },
        session,
      );
      setAdjustOpen(false);
      setAdjustAmount('');
      setAdjustNotes('');
      toast.success('Ledger Adjustment Saved');
    } catch (err) {
      toast.error('Adjustment failed', (err as Error).message);
    }
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      {/* Khata Summary Banner */}
      <motion.div variants={staggerItemVariants} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="sm:col-span-2 bg-gradient-to-br from-amber-500/12 via-[var(--bg-surface)] to-[var(--bg-surface)] border-amber-500/25">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Total Udhaar Receivable
              </p>
              <p className="text-3xl font-extrabold text-[var(--text-primary)] mt-1 tabular-nums">
                <AnimatedNumber value={totalPendingPaise} format="inr" />
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {customers.filter((c) => c.currentBalancePaise > 0).length} customers with pending dues •{' '}
                {customers.length} total directory profiles
              </p>
            </div>
            <Button onClick={() => setAddOpen(true)} leftIcon={<UserPlus className="h-4 w-4" />}>
              Add Customer
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <p className="text-xs font-semibold text-[var(--text-muted)]">Directory Filter</p>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <Button
              size="sm"
              variant={filterMode === 'ALL' ? 'primary' : 'outline'}
              onClick={() => setFilterMode('ALL')}
            >
              All ({customers.length})
            </Button>
            <Button
              size="sm"
              variant={filterMode === 'DUE_ONLY' ? 'primary' : 'outline'}
              onClick={() => setFilterMode('DUE_ONLY')}
            >
              Due Only
            </Button>
          </div>
        </Card>
      </motion.div>

      <motion.div variants={staggerItemVariants}>
        <Input
          placeholder="Search customer by name or phone..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
      </motion.div>

      {/* Customer Directory Grid */}
      {filteredCustomers.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-7 w-7" />}
          title="No Customers Found"
          description="Add store customers to track Udhaar Khata balances, credit limits, and loyalty points."
          action={
            <Button onClick={() => setAddOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
              Add First Customer
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredCustomers.map((c) => {
            const pct =
              c.creditLimitPaise > 0
                ? Math.min(100, Math.round((Math.max(0, c.currentBalancePaise) / c.creditLimitPaise) * 100))
                : 0;
            return (
              <Card
                key={c.id}
                interactive
                onClick={() => setSelectedCustomer(c)}
                className="space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                      {c.name}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                      <Phone className="h-3 w-3" /> {c.phone}
                    </p>
                  </div>
                  {c.currentBalancePaise > 0 ? (
                    <Badge tone={pct >= 85 ? 'danger' : 'warning'}>
                      Due {formatINR(c.currentBalancePaise)}
                    </Badge>
                  ) : (
                    <Badge tone="success">Settled</Badge>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                    <span>Credit Limit: {formatINR(c.creditLimitPaise)}</span>
                    <span className="tabular-nums">{pct}% used</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pct >= 85 ? 'bg-red-500' : pct >= 55 ? 'bg-amber-500' : 'bg-indigo-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-xs text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1">
                    <Award className="h-3.5 w-3.5 text-indigo-500" /> {c.loyaltyPoints} pts
                  </span>
                  <span className="tabular-nums">{c.billCount} bills • {formatINR(c.totalSpentPaise)}</span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Customer Ledger & Collection BottomSheet */}
      <BottomSheet
        open={Boolean(liveSelectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={liveSelectedCustomer?.name ?? 'Customer Khata'}
        subtitle={
          liveSelectedCustomer
            ? `${liveSelectedCustomer.phone} • Limit ${formatINR(liveSelectedCustomer.creditLimitPaise)}`
            : ''
        }
        maxWidthClass="sm:max-w-2xl"
      >
        {liveSelectedCustomer && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[var(--text-muted)]">Outstanding Balance</p>
                <p className="text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                  {formatINR(liveSelectedCustomer.currentBalancePaise)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {storeProfile && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      exportCustomerLedgerPdf(liveSelectedCustomer, selectedLedger, storeProfile)
                    }
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                  >
                    PDF Statement
                  </Button>
                )}
                {storeProfile && liveSelectedCustomer.currentBalancePaise > 0 && (
                  <a
                    href={buildWhatsAppKhataReminderUrl(liveSelectedCustomer, storeProfile)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Remind
                  </a>
                )}
              </div>
            </div>

            {/* Record Payment Form */}
            <form
              onSubmit={handleCollectPayment}
              className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <Wallet className="h-3.5 w-3.5" /> Record Payment Received
                </p>
                {liveSelectedCustomer.currentBalancePaise > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPayAmount((liveSelectedCustomer.currentBalancePaise / 100).toFixed(2))
                    }
                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                  >
                    Pay Full ({formatINR(liveSelectedCustomer.currentBalancePaise)})
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Amount (₹)"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                />
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as 'CASH' | 'UPI' | 'CARD')}
                  className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-semibold"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                </select>
                <Button type="submit" variant="success">
                  Receive
                </Button>
              </div>
              <Input
                placeholder="Notes (optional)"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
              />
            </form>

            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Immutable Ledger History ({selectedLedger.length})
              </h3>
              <Button size="sm" variant="ghost" onClick={() => setAdjustOpen((v) => !v)}>
                {adjustOpen ? 'Cancel Adjustment' : '+ Manual Adjustment'}
              </Button>
            </div>

            {adjustOpen && (
              <form
                onSubmit={handleAdjustment}
                className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-app)] p-3.5 space-y-2.5"
              >
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={adjustType}
                    onChange={(e) =>
                      setAdjustType(e.target.value as 'DEBIT_ADJUSTMENT' | 'CREDIT_ADJUSTMENT')
                    }
                    className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-bold"
                  >
                    <option value="DEBIT_ADJUSTMENT">Add Udhaar (Debit +)</option>
                    <option value="CREDIT_ADJUSTMENT">Waive / Credit (-)</option>
                  </select>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Amount (₹)"
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Reason for adjustment..."
                    value={adjustNotes}
                    onChange={(e) => setAdjustNotes(e.target.value)}
                    containerClassName="flex-1"
                    required
                  />
                  <Button type="submit">Apply</Button>
                </div>
              </form>
            )}

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {selectedLedger.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                  No ledger entries yet.
                </p>
              ) : (
                selectedLedger.map((entry) => {
                  const isDebit = entry.direction === 'DEBIT';
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isDebit
                              ? 'bg-amber-500/15 text-amber-600'
                              : 'bg-emerald-500/15 text-emerald-600'
                          }`}
                        >
                          {isDebit ? (
                            <ArrowUpRight className="h-4 w-4" />
                          ) : (
                            <ArrowDownLeft className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {entry.entryType.replace(/_/g, ' ')}
                            {entry.billNumber ? ` • ${entry.billNumber}` : ''}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            {new Date(entry.createdAt).toLocaleString('en-IN')} • {entry.notes}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`text-sm font-extrabold tabular-nums ${
                            isDebit ? 'text-amber-600' : 'text-emerald-600'
                          }`}
                        >
                          {isDebit ? '+' : '-'}
                          {formatINR(entry.amountPaise)}
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)] tabular-nums">
                          Bal: {formatINR(entry.balanceAfterPaise)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Create Customer Sheet */}
      <BottomSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="New Customer Profile"
        subtitle="Internal Cashier Khata Directory"
      >
        <form onSubmit={handleCreateCustomer} className="space-y-3.5">
          <Input
            label="Full Name *"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
          <Input
            label="Mobile Number *"
            type="tel"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            required
          />
          <Input
            label="Address"
            value={newAddress}
            onChange={(e) => setNewAddress(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Credit Limit (₹)"
              type="number"
              value={newCreditLimit}
              onChange={(e) => setNewCreditLimit(e.target.value)}
            />
            <Input
              label="Opening Udhaar (₹)"
              type="number"
              value={newOpeningBal}
              onChange={(e) => setNewOpeningBal(e.target.value)}
            />
          </div>
          <Button type="submit" size="lg" className="w-full">
            Save Customer
          </Button>
        </form>
      </BottomSheet>
    </motion.div>
  );
}
