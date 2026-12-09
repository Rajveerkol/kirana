/**
 * Hardware integration helpers with honest browser API detection
 * and manual fallbacks (never fakes connected hardware).
 */

export interface HardwareCapabilities {
  isSecureContext: boolean;
  cameraScannerSupported: boolean;
  webSerialSupported: boolean;
  webBluetoothSupported: boolean;
  hidKeyboardScannerSupported: boolean;
}

export function detectHardwareCapabilities(): HardwareCapabilities {
  const hasNav = typeof navigator !== 'undefined';
  const hasWin = typeof window !== 'undefined';
  const isSecureContext = hasWin ? Boolean(window.isSecureContext) : false;
  return {
    isSecureContext,
    cameraScannerSupported: hasNav && Boolean(navigator.mediaDevices?.getUserMedia),
    webSerialSupported: hasNav && 'serial' in navigator,
    webBluetoothSupported: hasNav && 'bluetooth' in navigator,
    hidKeyboardScannerSupported: hasWin,
  };
}

/**
 * Print ESC/POS receipt over Web Serial (when user pairs a USB/Serial thermal printer).
 */
export async function printViaWebSerial(receiptPlainText: string): Promise<void> {
  const nav = navigator as Navigator & {
    serial?: {
      requestPort: () => Promise<{
        open: (opts: { baudRate: number }) => Promise<void>;
        writable: WritableStream<Uint8Array> | null;
        close: () => Promise<void>;
      }>;
    };
  };

  if (!nav.serial) {
    throw new Error(
      'Web Serial API is not supported in this browser. Use Standard Print / 58mm PDF fallback.',
    );
  }

  const port = await nav.serial.requestPort();
  await port.open({ baudRate: 9600 });

  if (!port.writable) {
    await port.close();
    throw new Error('Selected serial printer port is not writable.');
  }

  const writer = port.writable.getWriter();
  try {
    const initCmd = new Uint8Array([0x1b, 0x40]); // ESC @ Initialize
    const cutCmd = new Uint8Array([0x1d, 0x56, 0x41, 0x10]); // GS V A Partial Cut
    const textBytes = new TextEncoder().encode(`${receiptPlainText}\n\n\n`);
    await writer.write(initCmd);
    await writer.write(textBytes);
    await writer.write(cutCmd);
  } finally {
    writer.releaseLock();
    await port.close();
  }
}

/**
 * Connect to a BLE Weight Scale (standard Weight Scale Service 0x181D) if supported.
 * Never fakes weight readings; requires genuine hardware pairing.
 */
export async function readOnceFromBluetoothScale(): Promise<{ weightGrams: number; deviceName: string }> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: { filters: Array<{ services: number[] }> }) => Promise<{
        name?: string;
        gatt?: {
          connect: () => Promise<{
            getPrimaryService: (uuid: number) => Promise<{
              getCharacteristic: (uuid: number) => Promise<{
                readValue: () => Promise<DataView>;
              }>;
            }>;
            disconnect: () => void;
          }>;
        };
      }>;
    };
  };

  if (!nav.bluetooth) {
    throw new Error('Web Bluetooth is not supported on this browser. Enter weight manually.');
  }

  const device = await nav.bluetooth.requestDevice({
    filters: [{ services: [0x181d] }],
  });

  if (!device.gatt) {
    throw new Error('Selected Bluetooth device does not expose GATT weight service.');
  }

  const server = await device.gatt.connect();
  try {
    const service = await server.getPrimaryService(0x181d);
    const char = await service.getCharacteristic(0x2a9d);
    const dv = await char.readValue();
    const flags = dv.getUint8(0);
    const isImperial = (flags & 0x01) === 1;
    const raw = dv.getUint16(1, true);
    const kg = isImperial ? raw * 0.01 * 0.453592 : raw * 0.005;
    return {
      weightGrams: Math.round(kg * 1000),
      deviceName: device.name ?? 'Bluetooth Scale',
    };
  } finally {
    server.disconnect();
  }
}
