/**
 * Product unit & loose-weight conversion engine.
 * Internally stores:
 *  - Weight products (gram / kilogram) in integer grams
 *  - Volume products (millilitre / litre) in integer millilitres
 *  - Discrete products (piece / packet / box / dozen) in integer base pieces/units
 */

export const PRODUCT_UNITS = [
  'piece',
  'packet',
  'box',
  'gram',
  'kilogram',
  'millilitre',
  'litre',
  'dozen',
] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const LOOSE_WEIGHT_PRESETS_GRAMS = [250, 500, 750, 1000, 2000] as const;
export const LOOSE_VOLUME_PRESETS_ML = [250, 500, 750, 1000, 2000] as const;

export function isWeightUnit(unit: ProductUnit): boolean {
  return unit === 'gram' || unit === 'kilogram';
}

export function isVolumeUnit(unit: ProductUnit): boolean {
  return unit === 'millilitre' || unit === 'litre';
}

export function isLooseUnit(unit: ProductUnit): boolean {
  return isWeightUnit(unit) || isVolumeUnit(unit);
}

/**
 * Returns the internal storage base unit label for a product unit.
 */
export function getBaseStorageUnit(unit: ProductUnit): 'grams' | 'ml' | 'units' {
  if (isWeightUnit(unit)) return 'grams';
  if (isVolumeUnit(unit)) return 'ml';
  return 'units';
}

/**
 * Convert a display quantity (in the product's configured unit) to base storage integer units.
 * Examples:
 *  - unit = 'kilogram', displayQty = 25 -> 25000 grams
 *  - unit = 'gram', displayQty = 500 -> 500 grams
 *  - unit = 'litre', displayQty = 10 -> 10000 ml
 *  - unit = 'dozen', displayQty = 2 -> 24 units
 *  - unit = 'piece', displayQty = 12 -> 12 units
 */
export function toBaseQuantity(displayQty: number, unit: ProductUnit): number {
  if (!Number.isFinite(displayQty) || displayQty <= 0) return 0;
  switch (unit) {
    case 'kilogram':
    case 'litre':
      return Math.round(displayQty * 1000);
    case 'dozen':
      return Math.round(displayQty * 12);
    case 'gram':
    case 'millilitre':
    case 'piece':
    case 'packet':
    case 'box':
      return Math.round(displayQty);
  }
}

/**
 * Convert base storage quantity back to display quantity in the product's configured unit.
 */
export function fromBaseQuantity(baseQty: number, unit: ProductUnit): number {
  if (!Number.isFinite(baseQty)) return 0;
  switch (unit) {
    case 'kilogram':
    case 'litre':
      return baseQty / 1000;
    case 'dozen':
      return baseQty / 12;
    case 'gram':
    case 'millilitre':
    case 'piece':
    case 'packet':
    case 'box':
      return baseQty;
  }
}

/**
 * Given a product's selling price per configured unit (e.g. ₹60/kg) and the billed base quantity
 * (e.g. 750 grams), calculate the exact multiplier for pricing (`0.75`).
 */
export function getPriceMultiplierForBaseQty(baseQty: number, productUnit: ProductUnit): number {
  if (!Number.isFinite(baseQty) || baseQty <= 0) return 0;
  switch (productUnit) {
    case 'kilogram':
    case 'litre':
      return baseQty / 1000;
    case 'dozen':
      return baseQty / 12;
    case 'gram':
    case 'millilitre':
    case 'piece':
    case 'packet':
    case 'box':
      return baseQty;
  }
}

/**
 * Calculate line total in paise directly for a loose or packed quantity.
 * Example: Rice rate = ₹60/kg (6000 paise), weight = 750g -> 4500 paise (₹45).
 */
export function computeLoosePricePaise(
  unitPricePaise: number,
  baseQty: number,
  productUnit: ProductUnit,
): number {
  const multiplier = getPriceMultiplierForBaseQty(baseQty, productUnit);
  return Math.max(0, Math.round(unitPricePaise * multiplier));
}

/**
 * Format a base storage quantity cleanly for human display.
 * e.g. 750 grams -> "750g", 2500 grams -> "2.5 kg", 12 units -> "12 pcs"
 */
export function formatBaseQuantity(baseQty: number, unit: ProductUnit): string {
  const qty = Math.round(Number.isFinite(baseQty) ? baseQty : 0);
  if (isWeightUnit(unit)) {
    if (Math.abs(qty) >= 1000) {
      const kg = qty / 1000;
      return `${Number.isInteger(kg) ? kg : Number(kg.toFixed(3))} kg`;
    }
    return `${qty} g`;
  }
  if (isVolumeUnit(unit)) {
    if (Math.abs(qty) >= 1000) {
      const ltr = qty / 1000;
      return `${Number.isInteger(ltr) ? ltr : Number(ltr.toFixed(3))} L`;
    }
    return `${qty} ml`;
  }
  const labelMap: Record<ProductUnit, string> = {
    piece: qty === 1 ? 'pc' : 'pcs',
    packet: qty === 1 ? 'pkt' : 'pkts',
    box: qty === 1 ? 'box' : 'boxes',
    dozen: 'pcs',
    gram: 'g',
    kilogram: 'g',
    millilitre: 'ml',
    litre: 'ml',
  };
  return `${qty} ${labelMap[unit]}`;
}

export function getUnitShortLabel(unit: ProductUnit): string {
  switch (unit) {
    case 'kilogram':
      return 'kg';
    case 'gram':
      return 'g';
    case 'litre':
      return 'L';
    case 'millilitre':
      return 'ml';
    case 'piece':
      return 'pc';
    case 'packet':
      return 'pkt';
    case 'box':
      return 'box';
    case 'dozen':
      return 'doz';
  }
}
