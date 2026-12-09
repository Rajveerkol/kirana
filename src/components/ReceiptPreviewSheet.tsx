import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Download,
  MessageCircle,
  Printer,
  Usb,
} from 'lucide-react';
import type { Bill, BillItem, StoreProfile } from '@/db/schema';
import { BottomSheet } from '@/design/components/BottomSheet';
import { Button } from '@/design/components/Button';
import { SegmentedTabs } from '@/design/components/Tabs';
import { formatINR } from '@/domain/money';
import { formatBaseQuantity } from '@/domain/units';
import { buildWhatsAppBillShareUrl, exportBillPdf } from '@/domain/exports';
import { printViaWebSerial } from '@/services/hardwareService';
import { toast } from '@/store/useUIStore';

interface ReceiptPreviewSheetProps {
  open: boolean;
  onClose: () => void;
  bill: Bill | null;
  items: BillItem[];
  store: StoreProfile | null;
  showSuccessBanner?: boolean;
}

export function ReceiptPreviewSheet({
  open,
  onClose,
  bill,
  items,
  store,
  showSuccessBanner = false,
}: ReceiptPreviewSheetProps) {
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>('58mm');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!open || !bill || !store?.upiId) {
      setQrDataUrl('');
      return;
    }
    const rupees = (bill.grandTotalPaise / 100).toFixed(2);
    const upiUri = `upi://pay?pa=${encodeURIComponent(store.upiId)}&pn=${encodeURIComponent(
      store.storeName,
    )}&am=${rupees}&cu=INR&tn=${encodeURIComponent(bill.billNumber)}`;
    QRCode.toDataURL(upiUri, { width: 120, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [open, bill, store]);

  if (!bill || !store) return null;

  const buildThermalPlainText = () => {
    const line = paperWidth === '58mm' ? '--------------------------------' : '------------------------------------------';
    return [
      store.storeName.toUpperCase(),
      `${store.address}, ${store.city}`,
      `Ph: ${store.phone}${store.gstin ? ` | GSTIN: ${store.gstin}` : ''}`,
      line,
      `Bill: ${bill.billNumber}`,
      `Date: ${new Date(bill.billDate).toLocaleString('en-IN')}`,
      bill.customerName ? `Cust: ${bill.customerName}` : '',
      line,
      ...items.map(
        (it) =>
          `${it.productName.slice(0, 20)}\n  ${formatBaseQuantity(it.quantityBase, it.unit)} x ${formatINR(
            it.unitSellingPricePaise,
          )} = ${formatINR(it.lineTotalPaise)}`,
      ),
      line,
      `Subtotal: ${formatINR(bill.subtotalPaise)}`,
      bill.totalDiscountPaise > 0 ? `Discount: -${formatINR(bill.totalDiscountPaise)}` : '',
      `Tax (GST): ${formatINR(bill.totalTaxPaise)}`,
      `GRAND TOTAL: ${formatINR(bill.grandTotalPaise)}`,
      `Mode: ${bill.paymentMode}`,
      line,
      store.receiptFooter,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleSerialPrint = async () => {
    try {
      await printViaWebSerial(buildThermalPlainText());
      toast.success('Sent to Thermal Printer');
    } catch (err) {
      toast.warning('Serial Printer Unavailable', (err as Error).message);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Receipt • ${bill.billNumber}`}
      subtitle="Thermal preview, print, PDF & WhatsApp share"
      maxWidthClass="sm:max-w-xl"
    >
      <div className="space-y-4">
        {showSuccessBanner && (
          <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/25 p-3 flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                Bill Completed &amp; Stock Updated
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Paid {formatINR(bill.grandTotalPaise)} via {bill.paymentMode}
                {bill.changeReturnedPaise > 0
                  ? ` • Change Returned: ${formatINR(bill.changeReturnedPaise)}`
                  : ''}
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <SegmentedTabs
            layoutId="receipt-width-tabs"
            value={paperWidth}
            onChange={setPaperWidth}
            options={[
              { id: '58mm', label: '58mm Thermal' },
              { id: '80mm', label: '80mm Thermal' },
            ]}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportBillPdf(bill, items, store)}
            leftIcon={<Download className="h-4 w-4" />}
          >
            PDF
          </Button>
        </div>

        {/* Thermal Receipt Paper Surface */}
        <div className="flex justify-center bg-[var(--bg-app)] p-3 rounded-2xl border border-[var(--border-subtle)] overflow-x-auto">
          <div
            id="thermal-receipt-printable"
            style={{ width: paperWidth === '58mm' ? '260px' : '340px' }}
            className="bg-white text-slate-900 font-mono text-[11px] leading-relaxed p-4 rounded-lg shadow-sm border border-slate-200"
          >
            <div className="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
              <p className="font-bold text-sm uppercase tracking-wide">{store.storeName}</p>
              <p className="text-[10px] text-slate-600">
                {store.address}, {store.city} - {store.pincode}
              </p>
              <p className="text-[10px] text-slate-600">Ph: {store.phone}</p>
              {store.gstin && <p className="text-[10px] font-semibold">GSTIN: {store.gstin}</p>}
            </div>

            <div className="text-[10px] space-y-0.5 border-b border-dashed border-slate-300 pb-2 mb-2">
              <div className="flex justify-between">
                <span>Bill: {bill.billNumber}</span>
                <span>{bill.paymentMode}</span>
              </div>
              <div>Date: {new Date(bill.billDate).toLocaleString('en-IN')}</div>
              <div>Cashier: {bill.cashierName}</div>
              {bill.customerName && (
                <div>
                  Customer: {bill.customerName} ({bill.customerPhone})
                </div>
              )}
            </div>

            <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2 mb-2">
              <div className="flex justify-between font-bold text-[10px] text-slate-700">
                <span>ITEM</span>
                <span>AMT</span>
              </div>
              {items.map((item) => (
                <div key={item.id}>
                  <div className="flex justify-between gap-2 font-semibold">
                    <span className="truncate">{item.productName}</span>
                    <span className="tabular-nums shrink-0">{formatINR(item.lineTotalPaise)}</span>
                  </div>
                  <div className="text-[10px] text-slate-500 flex justify-between">
                    <span>
                      {formatBaseQuantity(item.quantityBase, item.unit)} ×{' '}
                      {formatINR(item.unitSellingPricePaise)}
                    </span>
                    {item.gstRatePercent > 0 && <span>GST {item.gstRatePercent}%</span>}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-[11px] border-b border-dashed border-slate-300 pb-2 mb-2">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatINR(bill.subtotalPaise)}</span>
              </div>
              {bill.totalDiscountPaise > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="tabular-nums">-{formatINR(bill.totalDiscountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-[10px] text-slate-600">
                <span>Taxable Value</span>
                <span className="tabular-nums">{formatINR(bill.taxablePaise)}</span>
              </div>
              {bill.igstPaise > 0 ? (
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>IGST</span>
                  <span className="tabular-nums">{formatINR(bill.igstPaise)}</span>
                </div>
              ) : (
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>CGST + SGST</span>
                  <span className="tabular-nums">
                    {formatINR(bill.cgstPaise)} + {formatINR(bill.sgstPaise)}
                  </span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-200">
                <span>TOTAL</span>
                <span className="tabular-nums">{formatINR(bill.grandTotalPaise)}</span>
              </div>
              {bill.cashTenderedPaise > 0 && (
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>Cash Tendered / Change</span>
                  <span className="tabular-nums">
                    {formatINR(bill.cashTenderedPaise)} / {formatINR(bill.changeReturnedPaise)}
                  </span>
                </div>
              )}
            </div>

            {qrDataUrl && (
              <div className="flex flex-col items-center py-1">
                <img src={qrDataUrl} alt="UPI QR" className="w-20 h-20" />
                <span className="text-[9px] text-slate-500">Scan to Pay via UPI</span>
              </div>
            )}

            <p className="text-center text-[10px] text-slate-600 pt-1">{store.receiptFooter}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Button
            variant="primary"
            onClick={() => window.print()}
            leftIcon={<Printer className="h-4 w-4" />}
          >
            Print
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleSerialPrint()}
            leftIcon={<Usb className="h-4 w-4" />}
          >
            USB Thermal
          </Button>
          <a
            href={buildWhatsAppBillShareUrl(bill, items, store)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp
          </a>
        </div>
      </div>
    </BottomSheet>
  );
}
