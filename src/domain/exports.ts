import type { Bill, BillItem, Customer, CustomerLedgerEntry, StoreProfile } from '@/db/schema';
import { formatINR } from './money';
import { formatBaseQuantity } from './units';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvContent(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/csv;charset=utf-8;'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportBillPdf(bill: Bill, items: BillItem[], store: StoreProfile): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(store.storeName, 14, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${store.address}, ${store.city}, ${store.state} - ${store.pincode}`, 14, y);
  y += 4.5;
  doc.text(`Phone: ${store.phone}${store.gstin ? ` | GSTIN: ${store.gstin}` : ''}`, 14, y);
  y += 7;

  doc.setDrawColor(210);
  doc.line(14, y, 196, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Tax Invoice: ${bill.billNumber}`, 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Date: ${new Date(bill.billDate).toLocaleString('en-IN')}`, 130, y);
  y += 5;
  doc.text(`Cashier: ${bill.cashierName}`, 14, y);
  if (bill.customerName) {
    doc.text(`Customer: ${bill.customerName} (${bill.customerPhone ?? ''})`, 130, y);
  }
  y += 7;

  // Table header
  doc.setFillColor(242, 245, 250);
  doc.rect(14, y - 4, 182, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.text('Item', 16, y);
  doc.text('Qty', 102, y);
  doc.text('Rate', 126, y);
  doc.text('Tax', 150, y);
  doc.text('Total', 174, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  for (const item of items) {
    if (y > 270) {
      doc.addPage();
      y = 18;
    }
    const qtyLabel = formatBaseQuantity(item.quantityBase, item.unit);
    const gstTotal = item.cgstPaise + item.sgstPaise + item.igstPaise;
    doc.text(item.productName.slice(0, 42), 16, y);
    doc.text(qtyLabel, 102, y);
    doc.text(formatINR(item.unitSellingPricePaise), 126, y);
    doc.text(formatINR(gstTotal), 150, y);
    doc.text(formatINR(item.lineTotalPaise), 174, y);
    y += 5.5;
  }

  y += 3;
  doc.line(14, y, 196, y);
  y += 6;

  doc.text(`Subtotal: ${formatINR(bill.subtotalPaise)}`, 140, y);
  y += 5;
  if (bill.totalDiscountPaise > 0) {
    doc.text(`Discount: -${formatINR(bill.totalDiscountPaise)}`, 140, y);
    y += 5;
  }
  doc.text(`Taxable: ${formatINR(bill.taxablePaise)}`, 140, y);
  y += 5;
  if (bill.igstPaise > 0) {
    doc.text(`IGST: ${formatINR(bill.igstPaise)}`, 140, y);
    y += 5;
  } else {
    doc.text(`CGST: ${formatINR(bill.cgstPaise)} | SGST: ${formatINR(bill.sgstPaise)}`, 140, y);
    y += 5;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Grand Total: ${formatINR(bill.grandTotalPaise)}`, 140, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Payment Mode: ${bill.paymentMode}`, 14, y);
  y += 8;
  doc.text(store.receiptFooter, 14, y);

  doc.save(`${bill.billNumber}.pdf`);
}

export async function exportTabularReportPdf(params: {
  title: string;
  subtitle: string;
  storeName: string;
  headers: string[];
  rows: string[][];
  filename: string;
}): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(params.storeName, 14, y);
  y += 6;

  doc.setFontSize(12);
  doc.text(params.title, 14, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${params.subtitle} • Generated ${new Date().toLocaleString('en-IN')}`, 14, y);
  y += 7;

  const colWidth = 182 / Math.max(1, params.headers.length);
  doc.setFillColor(242, 245, 250);
  doc.rect(14, y - 4, 182, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  params.headers.forEach((h, idx) => {
    doc.text(h.slice(0, 20), 15 + idx * colWidth, y);
  });
  y += 6;

  doc.setFont('helvetica', 'normal');
  for (const row of params.rows) {
    if (y > 275) {
      doc.addPage();
      y = 16;
    }
    row.forEach((cell, idx) => {
      doc.text(String(cell ?? '').slice(0, 22), 15 + idx * colWidth, y);
    });
    y += 5.5;
  }

  doc.save(params.filename);
}

export async function exportCustomerLedgerPdf(
  customer: Customer,
  entries: CustomerLedgerEntry[],
  store: StoreProfile,
): Promise<void> {
  await exportTabularReportPdf({
    title: `Udhaar Khata Statement — ${customer.name}`,
    subtitle: `Phone: ${customer.phone} | Current Balance: ${formatINR(customer.currentBalancePaise)}`,
    storeName: store.storeName,
    headers: ['Date', 'Type', 'Mode', 'Amount', 'Balance'],
    rows: entries.map((e) => [
      new Date(e.createdAt).toLocaleDateString('en-IN'),
      e.entryType.replace(/_/g, ' '),
      e.paymentMode ?? '-',
      `${e.direction === 'DEBIT' ? '+' : '-'}${formatINR(e.amountPaise)}`,
      formatINR(e.balanceAfterPaise),
    ]),
    filename: `khata-${customer.name.toLowerCase().replace(/\s+/g, '-')}.pdf`,
  });
}

export function buildWhatsAppBillShareUrl(bill: Bill, items: BillItem[], store: StoreProfile): string {
  const lines = [
    `*${store.storeName}*`,
    `Bill: *${bill.billNumber}*`,
    `Date: ${new Date(bill.billDate).toLocaleString('en-IN')}`,
    `----------------`,
    ...items.slice(0, 12).map(
      (it) =>
        `${it.productName} (${formatBaseQuantity(it.quantityBase, it.unit)}) - ${formatINR(it.lineTotalPaise)}`,
    ),
    ...(items.length > 12 ? [`...and ${items.length - 12} more item(s)`] : []),
    `----------------`,
    `*Total: ${formatINR(bill.grandTotalPaise)}*`,
    `Mode: ${bill.paymentMode}`,
    store.upiId ? `UPI ID: ${store.upiId}` : '',
    store.receiptFooter,
  ].filter(Boolean);

  const phoneClean = (bill.customerPhone ?? '').replace(/\D/g, '');
  const targetPhone = phoneClean.length === 10 ? `91${phoneClean}` : phoneClean;
  const encoded = encodeURIComponent(lines.join('\n'));
  return targetPhone ? `https://wa.me/${targetPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildWhatsAppKhataReminderUrl(customer: Customer, store: StoreProfile): string {
  const text = [
    `Namaste ${customer.name} ji,`,
    `Friendly reminder from *${store.storeName}*.`,
    `Your pending Udhaar balance is *${formatINR(customer.currentBalancePaise)}*.`,
    store.upiId ? `You may pay via UPI: ${store.upiId}` : '',
    `Thank you!`,
  ]
    .filter(Boolean)
    .join('\n');

  const phoneClean = customer.phone.replace(/\D/g, '');
  const targetPhone = phoneClean.length === 10 ? `91${phoneClean}` : phoneClean;
  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}`;
}
