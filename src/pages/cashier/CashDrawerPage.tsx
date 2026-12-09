import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { ArrowDownCircle, ArrowUpCircle, Lock, Unlock, Vault } from 'lucide-react';
import { db } from '@/db/database';
import type { CashMovement, CashMovementType } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from '@/store/useUIStore';
import {
  closeCashDrawerSession,
  computeLiveDrawerMetrics,
  openCashDrawerSession,
  recordCashDrawerMovement,
  type LiveCashDrawerMetrics,
} from '@/services/financeService';
import {
  CURRENCY_DENOMINATIONS_RUPEES,
  formatINR,
  sumDenominationsToPaise,
} from '@/domain/money';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { Badge } from '@/design/components/Badge';
import { BottomSheet } from '@/design/components/BottomSheet';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function CashDrawerPage() {
  const session = useAuthStore((s) => s.session);
  const sessions =
    useLiveQuery(() => db.cash_drawer_sessions.orderBy('openedAt').reverse().toArray(), []) ?? [];
  const activeSession = sessions.find((s) => s.status === 'OPEN') ?? null;

  const [metrics, setMetrics] = useState<LiveCashDrawerMetrics | null>(null);
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({});
  const [notes, setNotes] = useState('');
  const [movementSheetOpen, setMovementSheetOpen] = useState(false);
  const [movementType, setMovementType] = useState<CashMovementType>('DEPOSIT_TO_BANK');
  const [movementAmount, setMovementAmount] = useState('');
  const [movementReason, setMovementReason] = useState('');
  const [closeSheetOpen, setCloseSheetOpen] = useState(false);

  const activeMovements =
    useLiveQuery(
      (): Promise<CashMovement[]> =>
        activeSession
          ? db.cash_movements.where('sessionId').equals(activeSession.id).toArray()
          : Promise.resolve([]),
      [activeSession?.id],
      [] as CashMovement[],
    );

  const paymentsCount = useLiveQuery(() => db.payments.count(), []) ?? 0;

  useEffect(() => {
    if (!activeSession) {
      setMetrics(null);
      return;
    }
    void computeLiveDrawerMetrics(activeSession).then(setMetrics);
  }, [activeSession, activeMovements.length, paymentsCount]);

  const currentDenomPaise = sumDenominationsToPaise(denomCounts);

  const handleOpenDrawer = async () => {
    if (!session) return;
    try {
      await openCashDrawerSession({ denominations: denomCounts, notes }, session);
      setDenomCounts({});
      setNotes('');
      toast.success('Cash Drawer Opened');
    } catch (err) {
      toast.error('Failed to open drawer', (err as Error).message);
    }
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !activeSession) return;
    try {
      await recordCashDrawerMovement(
        {
          sessionId: activeSession.id,
          movementType,
          amountRupees: Number.parseFloat(movementAmount || '0'),
          reason: movementReason,
        },
        session,
      );
      setMovementSheetOpen(false);
      setMovementAmount('');
      setMovementReason('');
      toast.success('Cash Movement Recorded');
    } catch (err) {
      toast.error('Failed', (err as Error).message);
    }
  };

  const handleCloseDrawer = async () => {
    if (!session || !activeSession) return;
    try {
      const closed = await closeCashDrawerSession(
        {
          sessionId: activeSession.id,
          closingDenominations: denomCounts,
          notes,
        },
        session,
      );
      setCloseSheetOpen(false);
      setDenomCounts({});
      setNotes('');
      toast.success(
        'Cash Drawer Closed',
        `Variance: ${formatINR(closed.variancePaise ?? 0)}`,
      );
    } catch (err) {
      toast.error('Failed to close drawer', (err as Error).message);
    }
  };

  const renderDenominationGrid = () => (
    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
      {CURRENCY_DENOMINATIONS_RUPEES.map((rupees) => (
        <div
          key={rupees}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2.5 flex flex-col gap-1"
        >
          <span className="text-xs font-extrabold text-[var(--text-primary)]">₹{rupees}</span>
          <input
            type="number"
            min={0}
            placeholder="0"
            value={denomCounts[rupees] || ''}
            onChange={(e) =>
              setDenomCounts((prev) => ({
                ...prev,
                [rupees]: Math.max(0, Number.parseInt(e.target.value || '0', 10)),
              }))
            }
            className="w-full min-h-[36px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-right text-sm font-bold tabular-nums"
          />
        </div>
      ))}
    </div>
  );

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5"
    >
      <motion.div variants={staggerItemVariants} className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-[var(--text-primary)]">Cash Drawer</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Opening cash, live cash tally, bank deposits &amp; denomination reconciliation
          </p>
        </div>
        {activeSession && <Badge tone="success">Session Open</Badge>}
      </motion.div>

      {!activeSession ? (
        <Card className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-500/12 text-indigo-600 flex items-center justify-center">
              <Vault className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Open Cash Drawer Session
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Count opening float notes &amp; coins
              </p>
            </div>
          </div>

          {renderDenominationGrid()}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <div>
              <span className="text-xs text-[var(--text-muted)]">Opening Cash Total</span>
              <p className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {formatINR(currentDenomPaise)}
              </p>
            </div>
            <Button onClick={() => void handleOpenDrawer()} leftIcon={<Unlock className="h-4 w-4" />}>
              Open Drawer
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {metrics && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <Card>
                <p className="text-[11px] font-semibold text-[var(--text-muted)]">Opening Cash</p>
                <p className="text-lg font-extrabold mt-1 tabular-nums">
                  {formatINR(metrics.openingCashPaise)}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-emerald-600">+ Cash Sales</p>
                <p className="text-lg font-extrabold text-emerald-600 mt-1 tabular-nums">
                  {formatINR(metrics.cashSalesPaise)}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-red-500">- Cash Refunds</p>
                <p className="text-lg font-extrabold text-red-500 mt-1 tabular-nums">
                  {formatINR(metrics.cashRefundsPaise)}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-amber-600">- Cash Expenses</p>
                <p className="text-lg font-extrabold text-amber-600 mt-1 tabular-nums">
                  {formatINR(metrics.cashExpensesPaise)}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-blue-500">- Bank Deposits</p>
                <p className="text-lg font-extrabold text-blue-500 mt-1 tabular-nums">
                  {formatINR(metrics.cashDepositsPaise)}
                </p>
              </Card>
              <Card className="border-indigo-500/30 bg-indigo-500/[0.06]">
                <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                  Expected Cash
                </p>
                <p className="text-lg font-extrabold text-indigo-600 dark:text-indigo-300 mt-1 tabular-nums">
                  {formatINR(metrics.expectedCashPaise)}
                </p>
              </Card>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="outline"
              onClick={() => setMovementSheetOpen(true)}
              leftIcon={<ArrowUpCircle className="h-4 w-4" />}
            >
              Record Deposit / Float
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setDenomCounts({});
                setCloseSheetOpen(true);
              }}
              leftIcon={<Lock className="h-4 w-4" />}
            >
              Close &amp; Reconcile Drawer
            </Button>
          </div>
        </div>
      )}

      {/* Historical Sessions */}
      <Card className="space-y-3">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Drawer Shift History ({sessions.length})
        </h2>
        <div className="space-y-2">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[var(--text-primary)]">{s.sessionDate}</span>
                  <Badge tone={s.status === 'OPEN' ? 'success' : 'neutral'}>{s.status}</Badge>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Opened by {s.openedByName} • Opening {formatINR(s.openingCashPaise)}
                </p>
              </div>
              {s.status === 'CLOSED' && (
                <div className="text-right tabular-nums">
                  <p className="font-bold">
                    Counted: {formatINR(s.closingCountedCashPaise ?? 0)} / Exp:{' '}
                    {formatINR(s.expectedCashPaise ?? 0)}
                  </p>
                  <p
                    className={`font-semibold ${
                      (s.variancePaise ?? 0) === 0
                        ? 'text-emerald-600'
                        : (s.variancePaise ?? 0) > 0
                          ? 'text-blue-600'
                          : 'text-red-500'
                    }`}
                  >
                    Variance: {formatINR(s.variancePaise ?? 0)}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Cash Movement Sheet */}
      <BottomSheet
        open={movementSheetOpen}
        onClose={() => setMovementSheetOpen(false)}
        title="Cash Drawer Movement"
        subtitle="Record bank deposit, float addition or safe withdrawal"
      >
        <form onSubmit={handleRecordMovement} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'DEPOSIT_TO_BANK', label: 'Bank Deposit', icon: ArrowUpCircle },
                { id: 'FLOAT_ADDED', label: 'Add Float', icon: ArrowDownCircle },
                { id: 'CASH_WITHDRAWAL', label: 'Withdrawal', icon: ArrowUpCircle },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMovementType(id)}
                className={`min-h-[52px] rounded-xl border p-2 flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
                  movementType === id
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-app)]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
          <Input
            label="Amount (₹) *"
            type="number"
            step="0.01"
            value={movementAmount}
            onChange={(e) => setMovementAmount(e.target.value)}
            required
          />
          <Input
            label="Reason / Slip Ref *"
            value={movementReason}
            onChange={(e) => setMovementReason(e.target.value)}
            required
          />
          <Button type="submit" size="lg" className="w-full">
            Save Cash Movement
          </Button>
        </form>
      </BottomSheet>

      {/* Close & Reconcile Sheet */}
      <BottomSheet
        open={closeSheetOpen}
        onClose={() => setCloseSheetOpen(false)}
        title="Close & Reconcile Cash Drawer"
        subtitle="Enter physically counted cash notes & coins"
        maxWidthClass="sm:max-w-xl"
      >
        <div className="space-y-4">
          {renderDenominationGrid()}
          {metrics && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Expected Closing Cash</span>
                <span className="font-bold tabular-nums">{formatINR(metrics.expectedCashPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Physically Counted</span>
                <span className="font-bold tabular-nums">{formatINR(currentDenomPaise)}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[var(--border-subtle)] text-sm font-extrabold">
                <span>Shortage / Excess</span>
                <span
                  className={`tabular-nums ${
                    currentDenomPaise - metrics.expectedCashPaise === 0
                      ? 'text-emerald-600'
                      : 'text-amber-600'
                  }`}
                >
                  {formatINR(currentDenomPaise - metrics.expectedCashPaise)}
                </span>
              </div>
            </div>
          )}
          <Input
            label="Closing Remarks"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Button variant="danger" size="lg" onClick={() => void handleCloseDrawer()} className="w-full">
            Finalize &amp; Close Shift Drawer
          </Button>
        </div>
      </BottomSheet>
    </motion.div>
  );
}
