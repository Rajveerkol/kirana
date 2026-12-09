import { useState } from 'react';
import { motion } from 'motion/react';
import { Lock, LogOut, Unlock } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { Button } from '@/design/components/Button';
import { Card } from '@/design/components/Card';
import { Input } from '@/design/components/Input';

export function LockScreen() {
  const { session, unlock, logout } = useAuthStore();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!session) return null;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await unlock(pin);
      if (!res.ok) {
        setError(res.error ?? 'Wrong PIN');
        setPin('');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4"
    >
      <Card elevated className="w-full max-w-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-indigo-600/15 text-indigo-500 flex items-center justify-center">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Session Locked</h2>
            <p className="text-xs text-[var(--text-muted)]">
              {session.displayName} ({session.role === 'CASHIER' ? 'Cashier' : 'Stock Manager'})
            </p>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3">
          <Input
            label="Enter PIN to Resume"
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            error={error}
            placeholder="••••"
          />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void logout()}
              leftIcon={<LogOut className="h-4 w-4" />}
              className="flex-1"
            >
              Sign Out
            </Button>
            <Button
              type="submit"
              loading={loading}
              leftIcon={<Unlock className="h-4 w-4" />}
              className="flex-1"
            >
              Unlock
            </Button>
          </div>
        </form>
      </Card>
    </motion.div>
  );
}
