import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileCheck2,
  Upload,
} from 'lucide-react';
import { db } from '@/db/database';
import {
  createBackupPayload,
  restoreFromBackup,
  validateBackupJson,
  type BackupPayload,
  type RestoreMode,
} from '@/db/backup';
import { downloadTextFile } from '@/domain/exports';
import { toast } from '@/store/useUIStore';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Badge } from '@/design/components/Badge';
import { BottomSheet } from '@/design/components/BottomSheet';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function BackupPage() {
  const settings = useLiveQuery(() => db.settings.where('key').equals('app_settings').first(), []) ?? null;

  const [generatedBackup, setGeneratedBackup] = useState<BackupPayload | null>(null);
  const [busy, setBusy] = useState(false);

  const [uploadedPayload, setUploadedPayload] = useState<BackupPayload | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('REPLACE');

  const handleCreateBackup = async () => {
    setBusy(true);
    try {
      const payload = await createBackupPayload();
      setGeneratedBackup(payload);
      toast.success('Backup Snapshot Created', `${payload.totalRecords} total records captured`);
    } catch (err) {
      toast.error('Backup Failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBusy(true);
    try {
      const payload = generatedBackup ?? (await createBackupPayload());
      setGeneratedBackup(payload);
      const stamp = payload.exportedAt.slice(0, 19).replace(/[:T]/g, '-');
      downloadTextFile(
        `kirana-os-backup-${stamp}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8;',
      );
      toast.success('Backup Downloaded');
    } catch (err) {
      toast.error('Download Failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const result = validateBackupJson(raw);
      if (!result.valid || !result.payload) {
        setUploadedPayload(null);
        setValidationError(result.error ?? 'Invalid backup file.');
        toast.error('Backup Validation Failed', result.error);
        return;
      }
      setValidationError(null);
      setUploadedPayload(result.payload);
      toast.success('Backup Validated', `${result.payload.totalRecords} records ready to inspect`);
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!uploadedPayload) return;
    setBusy(true);
    try {
      const summary = await restoreFromBackup(uploadedPayload, restoreMode);
      // Offer automatic recovery backup download for safety
      const recoveryStamp = summary.recoveryBackup.exportedAt.slice(0, 19).replace(/[:T]/g, '-');
      downloadTextFile(
        `kirana-os-pre-restore-recovery-${recoveryStamp}.json`,
        JSON.stringify(summary.recoveryBackup, null, 2),
        'application/json;charset=utf-8;',
      );
      setRestoreConfirmOpen(false);
      setUploadedPayload(null);
      toast.success(
        'Restore Complete',
        `Restored ${summary.restoredCount} records (${summary.skippedDuplicates} duplicates skipped). Recovery backup saved.`,
      );
    } catch (err) {
      toast.error('Restore Failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      <motion.div variants={staggerItemVariants}>
        <h1 className="text-xl font-extrabold text-[var(--text-primary)]">
          Local Backup &amp; Restore
        </h1>
        <p className="text-xs text-[var(--text-muted)]">
          Full offline IndexedDB export, schema validation, recovery snapshot &amp; duplicate-safe restore
        </p>
      </motion.div>

      <Card className="border-amber-500/25 bg-amber-500/[0.06] flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-xs text-[var(--text-secondary)] space-y-1">
          <p className="font-bold text-[var(--text-primary)]">
            Device-Local Data Notice (No Automatic Cloud Sync)
          </p>
          <p>
            KIRANA OS stores all financial, product, Khata, and inventory records inside this browser on this device. Always download a JSON backup regularly before clearing browser data or switching devices.
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Export Section */}
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2">
              <DatabaseBackup className="h-4.5 w-4.5 text-indigo-500" />
              Create &amp; Download Backup
            </h2>
            {settings?.lastBackupAt && (
              <Badge tone="success">
                Last: {new Date(settings.lastBackupAt).toLocaleDateString('en-IN')}
              </Badge>
            )}
          </div>

          <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] p-3.5 text-xs space-y-1">
            <p className="font-semibold text-[var(--text-primary)]">Last Backup Information</p>
            <p className="text-[var(--text-muted)]">
              {settings?.lastBackupAt
                ? `${new Date(settings.lastBackupAt).toLocaleString('en-IN')} (${
                    settings.lastBackupRecordCount ?? 0
                  } records)`
                : 'No backup downloaded on this device yet.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              loading={busy}
              onClick={() => void handleCreateBackup()}
              leftIcon={<FileCheck2 className="h-4 w-4" />}
            >
              Create Backup
            </Button>
            <Button
              loading={busy}
              onClick={() => void handleDownloadBackup()}
              leftIcon={<Download className="h-4 w-4" />}
            >
              Download Backup
            </Button>
          </div>

          {generatedBackup && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3 text-xs space-y-1.5">
              <p className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> Snapshot Ready ({generatedBackup.totalRecords}{' '}
                records)
              </p>
              <p className="text-[var(--text-muted)]">
                Products: {generatedBackup.recordCounts.products} • Bills:{' '}
                {generatedBackup.recordCounts.bills} • Customers:{' '}
                {generatedBackup.recordCounts.customers} • Suppliers:{' '}
                {generatedBackup.recordCounts.suppliers}
              </p>
            </div>
          )}
        </Card>

        {/* Restore Section */}
        <Card className="space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Upload className="h-4.5 w-4.5 text-emerald-500" />
            Validate &amp; Restore Backup
          </h2>

          <label className="min-h-[84px] rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-app)] flex flex-col items-center justify-center gap-1.5 p-4 text-center cursor-pointer hover:border-indigo-500/50 transition-colors">
            <Upload className="h-5 w-5 text-indigo-500" />
            <span className="text-xs font-bold text-[var(--text-primary)]">
              Select KIRANA OS Backup JSON
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              Validates schema version &amp; previews record counts before writing
            </span>
            <input type="file" accept=".json,application/json" onChange={handleFileUpload} className="hidden" />
          </label>

          {validationError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3 text-xs text-red-600 dark:text-red-300 font-semibold">
              {validationError}
            </div>
          )}

          {uploadedPayload && (
            <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/[0.04] p-3.5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[var(--text-primary)]">
                  {uploadedPayload.storeName}
                </span>
                <Badge tone="indigo">Schema v{uploadedPayload.schemaVersion}</Badge>
              </div>
              <p className="text-[var(--text-muted)]">
                Exported: {new Date(uploadedPayload.exportedAt).toLocaleString('en-IN')} •{' '}
                <strong>{uploadedPayload.totalRecords}</strong> total records
              </p>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <span>Products: {uploadedPayload.recordCounts.products ?? 0}</span>
                <span>Bills: {uploadedPayload.recordCounts.bills ?? 0}</span>
                <span>Customers: {uploadedPayload.recordCounts.customers ?? 0}</span>
                <span>Suppliers: {uploadedPayload.recordCounts.suppliers ?? 0}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRestoreMode('MERGE');
                    setRestoreConfirmOpen(true);
                  }}
                >
                  Validated Merge
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    setRestoreMode('REPLACE');
                    setRestoreConfirmOpen(true);
                  }}
                >
                  Replace Store Data
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      <BottomSheet
        open={restoreConfirmOpen}
        onClose={() => setRestoreConfirmOpen(false)}
        title={`Confirm ${restoreMode === 'REPLACE' ? 'Full Replacement' : 'Validated Merge'}`}
        subtitle="A recovery snapshot will be automatically exported before restoring"
      >
        <div className="space-y-4 text-xs text-[var(--text-secondary)]">
          <p>
            {restoreMode === 'REPLACE'
              ? 'All existing local records will be replaced with the uploaded backup after saving a pre-restore recovery JSON download.'
              : 'New missing records will be merged cleanly while skipping duplicate IDs, barcodes, SKUs, and customer phone numbers.'}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setRestoreConfirmOpen(false)} className="flex-1">
              Cancel
            </Button>
            <Button
              variant={restoreMode === 'REPLACE' ? 'danger' : 'primary'}
              loading={busy}
              onClick={() => void handleConfirmRestore()}
              className="flex-1"
            >
              Confirm Restore
            </Button>
          </div>
        </div>
      </BottomSheet>
    </motion.div>
  );
}
