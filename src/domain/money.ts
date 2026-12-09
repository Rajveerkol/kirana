/**
 * Integer paise financial arithmetic and GST calculation engine.
 * 1 INR = 100 paise. All monetary calculations use integer arithmetic
 * to eliminate IEEE-754 floating-point drift.
 */

export type Paise = number;

export const CURRENCY_DENOMINATIONS_PAISE = [
  50000, // ₹500
  20000, // ₹200
  10000, // ₹100
  5000,  // ₹50
  2000,  // ₹20
  1000,  // ₹10
  500,   // ₹5
  200,   // ₹2
  100,   // ₹1
] as const;

export const CURRENCY_DENOMINATIONS_RUPEES = [
  500, 200, 100, 50, 20, 10, 5, 2, 1,
] as const;

/**
 * Convert rupees (number or numeric string) safely to integer paise.
 */
export function rupeesToPaise(rupees: number | string): Paise {
  const num = typeof rupees === 'string' ? Number.parseFloat(rupees) : rupees;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer paise to rupees (for numeric inputs/exports).
 */
export function paiseToRupees(paise: Paise): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

/**
 * Format integer paise in Indian numbering format (e.g., ₹1,24,500.50).
 */
export function formatINR(paise: Paise, options?: { showDecimals?: boolean; compact?: boolean }): string {
  const safePaise = Math.round(Number.isFinite(paise) ? paise : 0);
  const absRupees = Math.abs(safePaise) / 100;
  const sign = safePaise < 0 ? '-' : '';

  if (options?.compact && absRupees >= 100000) {
    if (absRupees >= 10000000) {
      return `${sign}₹${(absRupees / 10000000).toFixed(2)}Cr`;
    }
    return `${sign}₹${(absRupees / 100000).toFixed(2)}L`;
  }

  const showDecimals = options?.showDecimals ?? (safePaise % 100 !== 0);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(absRupees);

  return `${sign}₹${formatted}`;
}

export function formatINRAlwaysDecimals(paise: Paise): string {
  return formatINR(paise, { showDecimals: true });
}

export interface GstSplit {
  taxablePaise: Paise;
  gstAmountPaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  totalPaise: Paise;
}

/**
 * Calculate GST breakdown using integer paise math.
 * Supports GST-inclusive and GST-exclusive pricing, as well as intra-state (CGST+SGST)
 * vs inter-state (IGST).
 */
export function calculateGstBreakdown(params: {
  amountPaise: Paise;
  gstRatePercent: number;
  isInclusive: boolean;
  isInterState?: boolean;
}): GstSplit {
  const amount = Math.max(0, Math.round(params.amountPaise));
  const rate = Math.max(0, params.gstRatePercent);

  if (rate === 0 || amount === 0) {
    return {
      taxablePaise: amount,
      gstAmountPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalPaise: amount,
    };
  }

  let taxablePaise: Paise;
  let gstAmountPaise: Paise;
  let totalPaise: Paise;

  if (params.isInclusive) {
    // taxable = round(total * 100 / (100 + rate))
    taxablePaise = Math.round((amount * 100) / (100 + rate));
    gstAmountPaise = amount - taxablePaise;
    totalPaise = amount;
  } else {
    taxablePaise = amount;
    gstAmountPaise = Math.round((amount * rate) / 100);
    totalPaise = taxablePaise + gstAmountPaise;
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;

  if (params.isInterState) {
    igstPaise = gstAmountPaise;
  } else {
    cgstPaise = Math.floor(gstAmountPaise / 2);
    sgstPaise = gstAmountPaise - cgstPaise;
  }

  return {
    taxablePaise,
    gstAmountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalPaise,
  };
}

export interface LineItemComputation {
  grossPaise: Paise;
  discountPaise: Paise;
  netBeforeBillDiscountPaise: Paise;
  taxablePaise: Paise;
  gstAmountPaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  lineTotalPaise: Paise;
}

/**
 * Compute single line item totals cleanly with discount validation.
 */
export function computeLineItemTotals(params: {
  unitPricePaise: Paise;
  quantityMultiplier: number; // e.g., 2 pieces, or 0.75 for 750g of a per-kg price
  discountType: 'flat' | 'percent';
  discountValue: number; // paise if flat, 0-100 if percent
  gstRatePercent: number;
  gstInclusive: boolean;
  isInterState?: boolean;
}): LineItemComputation {
  const grossPaise = Math.max(0, Math.round(params.unitPricePaise * params.quantityMultiplier));
  let discountPaise = 0;
  if (params.discountType === 'percent') {
    const pct = Math.min(100, Math.max(0, params.discountValue));
    discountPaise = Math.round((grossPaise * pct) / 100);
  } else {
    discountPaise = Math.min(grossPaise, Math.max(0, Math.round(params.discountValue)));
  }

  const afterDiscount = Math.max(0, grossPaise - discountPaise);
  const gst = calculateGstBreakdown({
    amountPaise: afterDiscount,
    gstRatePercent: params.gstRatePercent,
    isInclusive: params.gstInclusive,
    isInterState: params.isInterState,
  });

  return {
    grossPaise,
    discountPaise,
    netBeforeBillDiscountPaise: afterDiscount,
    taxablePaise: gst.taxablePaise,
    gstAmountPaise: gst.gstAmountPaise,
    cgstPaise: gst.cgstPaise,
    sgstPaise: gst.sgstPaise,
    igstPaise: gst.igstPaise,
    lineTotalPaise: gst.totalPaise,
  };
}

export interface DenominationItem {
  rupees: number;
  paise: Paise;
  count: number;
  subtotalPaise: Paise;
}

/**
 * Compute greedy note-wise Indian currency change breakdown (₹500 down to ₹1).
 */
export function computeNoteBreakdown(changePaise: Paise): {
  items: DenominationItem[];
  remainderPaise: Paise;
} {
  let remaining = Math.max(0, Math.round(changePaise));
  const items: DenominationItem[] = [];

  for (const denomPaise of CURRENCY_DENOMINATIONS_PAISE) {
    const count = Math.floor(remaining / denomPaise);
    if (count > 0) {
      items.push({
        rupees: denomPaise / 100,
        paise: denomPaise,
        count,
        subtotalPaise: count * denomPaise,
      });
      remaining -= count * denomPaise;
    }
  }

  return { items, remainderPaise: remaining };
}

/**
 * Sum denomination counts map (e.g. { 500: 4, 200: 2 }) into integer paise.
 */
export function sumDenominationsToPaise(counts: Record<number, number>): Paise {
  let total = 0;
  for (const rupees of CURRENCY_DENOMINATIONS_RUPEES) {
    const count = Math.max(0, Math.floor(counts[rupees] || 0));
    total += count * rupees * 100;
  }
  return total;
}

/**
 * Expected Closing Cash formula:
 * Opening Cash + Cash Sales - Cash Refunds - Cash Expenses - Cash Deposits
 */
export function calculateExpectedClosingCash(params: {
  openingCashPaise: Paise;
  cashSalesPaise: Paise;
  cashRefundsPaise: Paise;
  cashExpensesPaise: Paise;
  cashDepositsPaise: Paise;
}): Paise {
  return (
    Math.round(params.openingCashPaise) +
    Math.round(params.cashSalesPaise) -
    Math.round(params.cashRefundsPaise) -
    Math.round(params.cashExpensesPaise) -
    Math.round(params.cashDepositsPaise)
  );
}
