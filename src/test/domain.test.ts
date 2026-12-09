import { describe, expect, it } from 'vitest';
import {
  calculateExpectedClosingCash,
  calculateGstBreakdown,
  computeLineItemTotals,
  computeNoteBreakdown,
  formatINR,
  rupeesToPaise,
} from '@/domain/money';
import {
  computeLoosePricePaise,
  formatBaseQuantity,
  toBaseQuantity,
} from '@/domain/units';
import { hashSecret, verifySecret } from '@/domain/security';

describe('Money & GST Engine', () => {
  it('converts rupees to exact integer paise without floating-point drift', () => {
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise('0.10')).toBe(10);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(formatINR(124550)).toBe('₹1,245.50');
  });

  it('calculates GST inclusive and exclusive intra-state CGST+SGST & inter-state IGST accurately', () => {
    const incl = calculateGstBreakdown({
      amountPaise: 10500, // ₹105 inclusive @ 5%
      gstRatePercent: 5,
      isInclusive: true,
    });
    expect(incl.taxablePaise).toBe(10000);
    expect(incl.gstAmountPaise).toBe(500);
    expect(incl.cgstPaise + incl.sgstPaise).toBe(500);
    expect(incl.igstPaise).toBe(0);

    const exclIgst = calculateGstBreakdown({
      amountPaise: 10000, // ₹100 exclusive @ 18%
      gstRatePercent: 18,
      isInclusive: false,
      isInterState: true,
    });
    expect(exclIgst.taxablePaise).toBe(10000);
    expect(exclIgst.igstPaise).toBe(1800);
    expect(exclIgst.totalPaise).toBe(11800);
  });

  it('computes loose rice pricing (750g @ ₹60/kg = ₹45)', () => {
    const riceRatePaise = rupeesToPaise(60); // 6000 paise/kg
    const grams = 750;
    expect(computeLoosePricePaise(riceRatePaise, grams, 'kilogram')).toBe(4500);

    const line = computeLineItemTotals({
      unitPricePaise: riceRatePaise,
      quantityMultiplier: 0.75,
      discountType: 'flat',
      discountValue: 0,
      gstRatePercent: 0,
      gstInclusive: true,
    });
    expect(line.lineTotalPaise).toBe(4500);
  });

  it('computes note-wise change breakdown and expected closing cash formula', () => {
    const change = computeNoteBreakdown(87300); // ₹873 = 500 + 200 + 100 + 50 + 20 + 2 + 1
    expect(change.remainderPaise).toBe(0);
    expect(change.items.map((i) => [i.rupees, i.count])).toEqual([
      [500, 1],
      [200, 1],
      [100, 1],
      [50, 1],
      [20, 1],
      [2, 1],
      [1, 1],
    ]);

    const expected = calculateExpectedClosingCash({
      openingCashPaise: 200000,
      cashSalesPaise: 150000,
      cashRefundsPaise: 10000,
      cashExpensesPaise: 15000,
      cashDepositsPaise: 50000,
    });
    expect(expected).toBe(275000);
  });
});

describe('Units & Loose Weight Engine', () => {
  it('converts display units to integer base storage units and formats back', () => {
    expect(toBaseQuantity(2.5, 'kilogram')).toBe(2500);
    expect(formatBaseQuantity(750, 'kilogram')).toBe('750 g');
    expect(formatBaseQuantity(2500, 'kilogram')).toBe('2.5 kg');
    expect(toBaseQuantity(2, 'dozen')).toBe(24);
  });
});

describe('Security Hashing', () => {
  it('hashes and verifies PINs securely with unique random salts', async () => {
    const h1 = await hashSecret('1234');
    const h2 = await hashSecret('1234');
    expect(h1.salt).not.toBe(h2.salt);
    expect(h1.hash).not.toBe(h2.hash);
    expect(await verifySecret('1234', h1)).toBe(true);
    expect(await verifySecret('9999', h1)).toBe(false);
  });
});
