import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  Plus,
  ReceiptIndianRupee,
} from 'lucide-react';
import { db, todayDateStr } from '@/db/database';
import { EXPENSE_CATEGORIES, type Expense, type ExpenseCategory } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from '@/store/useUIStore';
import { addExpense, editExpenseWithAudit } from '@/services/financeService';
import { formatINR, paiseToRupees } from '@/domain/money';
import { downloadTextFile, exportTabularReportPdf, generateCsvContent } from '@/domain/exports';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { Select } from '@/design/components/Select';
import { Badge } from '@/design/components/Badge';
import { BottomSheet } from '@/design/components/BottomSheet';
import { AnimatedNumber } from '@/design/components/AnimatedNumber';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function ExpensesPage() {
  const session = useAuthStore((s) => s.session);
  const expenses = useLiveQuery(() => db.expenses.orderBy('expenseDate').reverse().toArray(), []) ?? [];
  const storeProfile = useLiveQuery(() => db.store_profiles.toCollection().first(), []) ?? null;

  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);

  const [category, setCategory] = useState<ExpenseCategory>('Miscellaneous');
  const [title, setTitle] = useState('');
  const [amountRs, setAmountRs] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayDateStr());
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'BANK'>('CASH');
  const [notes, setNotes] = useState('');
  const [editReason, setEditReason] = useState('');

  const filtered = useMemo(
    () => expenses.filter((e) => catFilter === 'ALL' || e.category === catFilter),
    [expenses, catFilter],
  );

  const totalPaise = useMemo(
    () => filtered.reduce((acc, e) => acc + e.amountPaise, 0),
    [filtered],
  );

  const openAdd = () => {
    setEditing(null);
    setCategory('Miscellaneous');
    setTitle('');
    setAmountRs('');
    setExpenseDate(todayDateStr());
    setPaymentMode('CASH');
    setNotes('');
    setEditReason('');
    setFormOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    setCategory(exp.category);
    setTitle(exp.title);
    setAmountRs(String(paiseToRupees(exp.amountPaise)));
    setExpenseDate(exp.expenseDate);
    setPaymentMode(exp.paymentMode);
    setNotes(exp.notes ?? '');
    setEditReason('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      if (editing) {
        await editExpenseWithAudit(
          {
            expenseId: editing.id,
            category,
            title,
            amountRupees: Number.parseFloat(amountRs || '0'),
            expenseDate,
            paymentMode,
            notes,
            editReason,
          },
          session,
        );
        toast.success('Expense Updated with Audit Trail');
      } else {
        await addExpense(
          {
            category,
            title,
            amountRupees: Number.parseFloat(amountRs || '0'),
            expenseDate,
            paymentMode,
            notes,
          },
          session,
        );
        toast.success('Expense Recorded');
      }
      setFormOpen(false);
    } catch (err) {
      toast.error('Failed', (err as Error).message);
    }
  };

  const handleExportCsv = () => {
    const csv = generateCsvContent(
      ['Date', 'Category', 'Title', 'Payment Mode', 'Amount (INR)', 'Notes'],
      filtered.map((e) => [
        e.expenseDate,
        e.category,
        e.title,
        e.paymentMode,
        (e.amountPaise / 100).toFixed(2),
        e.notes ?? '',
      ]),
    );
    downloadTextFile(`expenses-${todayDateStr()}.csv`, csv);
  };

  const handleExportPdf = () => {
    exportTabularReportPdf({
      title: 'Store Expenses Report',
      subtitle: `Filter: ${catFilter} • Total: ${formatINR(totalPaise)}`,
      storeName: storeProfile?.storeName ?? 'KIRANA OS',
      headers: ['Date', 'Category', 'Title', 'Mode', 'Amount'],
      rows: filtered.map((e) => [
        e.expenseDate,
        e.category,
        e.title,
        e.paymentMode,
        formatINR(e.amountPaise),
      ]),
      filename: `expenses-${todayDateStr()}.pdf`,
    });
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      <motion.div variants={staggerItemVariants} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[var(--text-primary)]">Store Expenses</h1>
          <p className="text-xs text-[var(--text-muted)]">
            8 operating expense categories with immutable edit audit trails
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={handleExportCsv} leftIcon={<FileSpreadsheet className="h-4 w-4" />}>
            CSV
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportPdf} leftIcon={<Download className="h-4 w-4" />}>
            PDF
          </Button>
          <Button size="sm" onClick={openAdd} leftIcon={<Plus className="h-4 w-4" />}>
            Add Expense
          </Button>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card className="flex items-center justify-between">
          <div>
            <p className="text-xs text-[var(--text-muted)]">Total Filtered Expenses</p>
            <p className="text-2xl font-extrabold text-red-600 dark:text-red-400 mt-1 tabular-nums">
              <AnimatedNumber value={totalPaise} format="inr" />
            </p>
          </div>
          <ReceiptIndianRupee className="h-8 w-8 text-red-500/40" />
        </Card>

        <Card className="flex items-center">
          <Select
            label="Filter Category"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            options={[
              { value: 'ALL', label: 'All 8 Categories' },
              ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
            ]}
            containerClassName="w-full"
          />
        </Card>
      </div>

      <div className="space-y-2.5">
        {filtered.map((exp) => (
          <Card key={exp.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-[var(--text-primary)]">{exp.title}</span>
                <Badge tone="neutral">{exp.category}</Badge>
                <Badge tone="blue">{exp.paymentMode}</Badge>
                {exp.editHistory.length > 0 && (
                  <Badge tone="warning" icon={<History className="h-3 w-3" />}>
                    Edited ({exp.editHistory.length})
                  </Badge>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {exp.expenseDate} • By {exp.recordedByName} {exp.notes ? `• ${exp.notes}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-base font-extrabold tabular-nums">
                {formatINR(exp.amountPaise)}
              </span>
              <Button size="icon" variant="ghost" onClick={() => openEdit(exp)} aria-label="Edit expense">
                <Edit3 className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Expense (Audit Logged)' : 'Record Expense'}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <Select
            label="Category *"
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
            options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))}
          />
          <Input label="Title *" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2.5">
            <Input
              label="Amount (₹) *"
              type="number"
              step="0.01"
              value={amountRs}
              onChange={(e) => setAmountRs(e.target.value)}
              required
            />
            <Input
              label="Date *"
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
            />
          </div>
          <Select
            label="Payment Mode"
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value as 'CASH' | 'UPI' | 'BANK')}
            options={[
              { value: 'CASH', label: 'Cash (Deducts from Cash Drawer)' },
              { value: 'UPI', label: 'UPI' },
              { value: 'BANK', label: 'Bank Account' },
            ]}
          />
          <Input label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          {editing && (
            <Input
              label="Reason for Edit *"
              placeholder="Required for financial audit trail"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              required
            />
          )}
          <Button type="submit" size="lg" className="w-full">
            {editing ? 'Save Audited Update' : 'Save Expense'}
          </Button>
        </form>
      </BottomSheet>
    </motion.div>
  );
}
