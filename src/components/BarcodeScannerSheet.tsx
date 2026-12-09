import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  Camera,
  ImageUp,
  Keyboard,
  RefreshCw,
  ScanBarcode,
  SwitchCamera,
  TriangleAlert,
} from 'lucide-react';
import { BottomSheet } from '@/design/components/BottomSheet';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { detectHardwareCapabilities } from '@/services/hardwareService';
import { toast } from '@/store/useUIStore';

interface BarcodeScannerSheetProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

type FacingMode = 'environment' | 'user';

export function BarcodeScannerSheet({ open, onClose, onDetected }: BarcodeScannerSheetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;

  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [retryToken, setRetryToken] = useState(0);

  const capabilities = detectHardwareCapabilities();

  useEffect(() => {
    if (!open) return;

    if (!capabilities.isSecureContext && !capabilities.cameraScannerSupported) {
      setCameraError(
        'Mobile browsers block live camera access over plain HTTP. Open KIRANA OS via https:// (or localhost), or use Photo Scan / Manual Barcode below.',
      );
      return;
    }

    if (!capabilities.cameraScannerSupported) {
      setCameraError(
        'Live camera API is unavailable in this browser. Use Photo Scan, USB scanner, or manual code entry below.',
      );
      return;
    }

    let active = true;
    const reader = new BrowserMultiFormatReader();
    let controls: { stop: () => void } | undefined;
    let activeStream: MediaStream | undefined;
    let rafId = 0;

    const stopStreams = () => {
      if (rafId) cancelAnimationFrame(rafId);
      try {
        controls?.stop();
      } catch {
        // Ignore cleanup errors
      }
      if (activeStream) {
        activeStream.getTracks().forEach((track) => track.stop());
        activeStream = undefined;
      }
      if (videoRef.current?.srcObject instanceof MediaStream) {
        videoRef.current.srcObject.getTracks().forEach((track) => track.stop());
        videoRef.current.srcObject = null;
      }
      try {
        BrowserMultiFormatReader.releaseAllStreams();
      } catch {
        // Ignore cleanup errors
      }
    };

    const waitForVideoElement = (): Promise<HTMLVideoElement | null> =>
      new Promise((resolve) => {
        if (videoRef.current) {
          resolve(videoRef.current);
          return;
        }
        let tries = 0;
        const poll = () => {
          if (!active) {
            resolve(null);
            return;
          }
          if (videoRef.current) {
            resolve(videoRef.current);
            return;
          }
          tries += 1;
          if (tries > 20) {
            resolve(null);
            return;
          }
          rafId = requestAnimationFrame(poll);
        };
        rafId = requestAnimationFrame(poll);
      });

    const startCamera = async () => {
      stopStreams();
      setCameraError(null);
      setVideoReady(false);
      setScanning(true);

      try {
        const videoEl = await waitForVideoElement();
        if (!videoEl || !active) return;

        // Ensure critical mobile inline autoplay attributes are set directly on the DOM node
        videoEl.muted = true;
        videoEl.playsInline = true;
        videoEl.autoplay = true;
        videoEl.setAttribute('muted', 'true');
        videoEl.setAttribute('playsinline', 'true');
        videoEl.setAttribute('autoplay', 'true');

        const constraints: MediaStreamConstraints = selectedDeviceId
          ? {
              video: {
                deviceId: { exact: selectedDeviceId },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            }
          : {
              video: {
                facingMode: { ideal: facingMode },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            };

        try {
          activeStream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch {
          activeStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        if (!active) {
          stopStreams();
          return;
        }

        // Attach & start live video preview immediately before starting decode loop
        videoEl.srcObject = activeStream;
        await videoEl.play().catch(() => {});
        if (active) setVideoReady(true);

        try {
          const available = await BrowserMultiFormatReader.listVideoInputDevices();
          if (active) setDevices(available);
        } catch {
          // Non-fatal
        }

        controls = await reader.decodeFromStream(activeStream, videoEl, (result) => {
          if (!active || !result) return;
          const code = result.getText().trim();
          if (code) {
            stopStreams();
            onDetectedRef.current(code);
            onCloseRef.current();
          }
        });
      } catch (err) {
        if (!active) return;
        const msg = (err as Error).message || 'Unable to access camera.';
        setCameraError(
          `${msg}. Ensure camera permission is allowed and no other app is holding the camera, or use Photo Scan / manual code.`,
        );
        setScanning(false);
      }
    };

    void startCamera();

    return () => {
      active = false;
      setScanning(false);
      setVideoReady(false);
      stopStreams();
    };
  }, [
    open,
    facingMode,
    selectedDeviceId,
    retryToken,
    capabilities.cameraScannerSupported,
    capabilities.isSecureContext,
  ]);

  const handleToggleFacing = () => {
    setSelectedDeviceId('');
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    try {
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(objectUrl);
      const code = result.getText().trim();
      if (code) {
        onDetectedRef.current(code);
        onCloseRef.current();
      }
    } catch {
      toast.warning(
        'Barcode Not Detected in Photo',
        'Try holding the barcode closer and sharper, or type the code manually.',
      );
    } finally {
      URL.revokeObjectURL(objectUrl);
      e.target.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    onDetectedRef.current(trimmed);
    setManualCode('');
    onCloseRef.current();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Barcode Scanner"
      subtitle="Switch Front/Back camera, scan photo, or enter barcode"
    >
      <div className="space-y-3.5">
        {/* Camera Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={facingMode === 'environment' && !selectedDeviceId ? 'primary' : 'outline'}
              onClick={() => {
                setSelectedDeviceId('');
                setFacingMode('environment');
              }}
            >
              Back Camera
            </Button>
            <Button
              type="button"
              size="sm"
              variant={facingMode === 'user' && !selectedDeviceId ? 'primary' : 'outline'}
              onClick={() => {
                setSelectedDeviceId('');
                setFacingMode('user');
              }}
            >
              Front Camera
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleToggleFacing}
            leftIcon={<SwitchCamera className="h-4 w-4" />}
          >
            Flip
          </Button>
        </div>

        {devices.length > 1 && (
          <select
            aria-label="Select camera lens"
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] px-3 text-xs font-semibold text-[var(--text-primary)]"
          >
            <option value="">
              Auto ({facingMode === 'user' ? 'Front Camera' : 'Back Camera'})
            </option>
            {devices.map((d, idx) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Camera ${idx + 1}`}
              </option>
            ))}
          </select>
        )}

        <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-black aspect-[4/3] flex items-center justify-center">
          <video
            ref={videoRef}
            onPlaying={() => setVideoReady(true)}
            onLoadedMetadata={() => setVideoReady(true)}
            className={`relative z-0 w-full h-full object-cover ${
              facingMode === 'user' && !selectedDeviceId ? '-scale-x-100' : ''
            }`}
            autoPlay
            muted
            playsInline
          />
          {scanning && !videoReady && !cameraError && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-950/70 text-xs font-semibold text-slate-200">
              Starting camera stream...
            </div>
          )}
          {scanning && !cameraError && (
            <div className="pointer-events-none absolute inset-6 z-10 border-2 border-indigo-400/90 rounded-2xl">
              <div className="absolute inset-x-4 top-1/2 h-0.5 bg-indigo-400 animate-pulse" />
            </div>
          )}
          {cameraError && (
            <div className="absolute inset-0 z-20 bg-slate-950/92 p-5 flex flex-col items-center justify-center text-center gap-3 text-slate-200">
              <TriangleAlert className="h-8 w-8 text-amber-400" />
              <p className="text-xs font-medium max-w-xs leading-relaxed">{cameraError}</p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setRetryToken((t) => t + 1)}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Retry Camera
              </Button>
            </div>
          )}
        </div>

        {/* Native Phone Camera Photo Scan Fallback (works even over non-HTTPS!) */}
        <label className="w-full min-h-[44px] rounded-xl border border-indigo-500/30 bg-indigo-500/8 px-3.5 py-2 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-300 cursor-pointer hover:bg-indigo-500/15 transition-colors">
          <ImageUp className="h-4 w-4" />
          Capture / Upload Barcode Photo (Mobile Fallback)
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handlePhotoScan(e)}
            className="hidden"
          />
        </label>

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
