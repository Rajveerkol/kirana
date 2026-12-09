import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Camera, Keyboard, ScanBarcode, TriangleAlert } from 'lucide-react';
import { BottomSheet } from '@/design/components/BottomSheet';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { detectHardwareCapabilities } from '@/services/hardwareService';

interface BarcodeScannerSheetProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

export function BarcodeScannerSheet({ open, onClose, onDetected }: BarcodeScannerSheetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const capabilities = detectHardwareCapabilities();

  useEffect(() => {
    if (!open) return;
    if (!capabilities.cameraScannerSupported) {
      setCameraError('Camera API unavailable in this browser/context. Use USB scanner or enter code manually.');
      return;
    }

    let active = true;
    const reader = new BrowserMultiFormatReader();
    let controls: { stop: () => void } | undefined;

    const startCamera = async () => {
      setCameraError(null);
      setScanning(true);
      try {
        if (!videoRef.current) return;
        controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result) => {
            if (!active || !result) return;
            const code = result.getText().trim();
            if (code) {
              onDetected(code);
              onClose();
            }
          },
        );
      } catch (err) {
        if (active) {
          setCameraError(
            (err as Error).message ||
              'Camera permission denied or no camera found. Use manual input or USB barcode scanner.',
          );
          setScanning(false);
        }
      }
    };

    void startCamera();

    return () => {
      active = false;
      setScanning(false);
      controls?.stop();
    };
  }, [open, capabilities.cameraScannerSupported, onDetected, onClose]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    onDetected(trimmed);
    setManualCode('');
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Barcode Scanner"
      subtitle="Camera scan, USB/Bluetooth HID scanner, or manual code entry"
    >
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-slate-950 aspect-[4/3] flex items-center justify-center">
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            muted
            playsInline
          />
          {scanning && !cameraError && (
            <div className="pointer-events-none absolute inset-6 border-2 border-indigo-400/80 rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]">
              <div className="absolute inset-x-4 top-1/2 h-0.5 bg-indigo-400 animate-pulse" />
            </div>
          )}
          {cameraError && (
            <div className="absolute inset-0 bg-slate-950/90 p-5 flex flex-col items-center justify-center text-center gap-2.5 text-slate-200">
              <TriangleAlert className="h-8 w-8 text-amber-400" />
              <p className="text-xs font-medium max-w-xs leading-relaxed">{cameraError}</p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] bg-[var(--bg-app)] rounded-xl p-3 border border-[var(--border-subtle)]">
          <Keyboard className="h-4 w-4 text-indigo-500 shrink-0" />
          <span>
            USB &amp; Bluetooth HID scanners work automatically anywhere on the POS screen.
          </span>
        </div>

        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <Input
            placeholder="Enter or scan barcode manually..."
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            leftIcon={<ScanBarcode className="h-4 w-4" />}
            containerClassName="flex-1"
            autoFocus={!capabilities.cameraScannerSupported}
          />
          <Button type="submit" leftIcon={<Camera className="h-4 w-4" />}>
            Find
          </Button>
        </form>
      </div>
    </BottomSheet>
  );
}
