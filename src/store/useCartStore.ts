import { create } from 'zustand';
import type { HeldBill, Product } from '@/db/schema';
import { isLooseUnit } from '@/domain/units';

export interface CartItemState {
  productId: string;
  quantityBase: number;
  discountType: 'flat' | 'percent';
  discountValue: number;
}

interface CartState {
  items: CartItemState[];
  customerId?: string;
  billDiscountType: 'flat' | 'percent';
  billDiscountValue: number;
  redeemLoyaltyPoints: number;
  isInterState: boolean;
  resumedHeldBillId?: string;
  notes: string;
  lastAddedProductId?: string;
  addProduct: (product: Product, customQtyBase?: number) => void;
  setItemQuantity: (productId: string, quantityBase: number) => void;
  incrementItem: (product: Product) => void;
  decrementItem: (product: Product) => void;
  setItemDiscount: (productId: string, discountType: 'flat' | 'percent', discountValue: number) => void;
  removeItem: (productId: string) => void;
  setCustomer: (customerId?: string) => void;
  setBillDiscount: (discountType: 'flat' | 'percent', discountValue: number) => void;
  setRedeemLoyaltyPoints: (points: number) => void;
  setIsInterState: (interState: boolean) => void;
  setNotes: (notes: string) => void;
  loadHeldBill: (held: HeldBill) => void;
  clearCart: () => void;
}

export const useCartStore = create<CartState>((set, get) => ({
  items: [],
  customerId: undefined,
  billDiscountType: 'flat',
  billDiscountValue: 0,
  redeemLoyaltyPoints: 0,
  isInterState: false,
  resumedHeldBillId: undefined,
  notes: '',
  lastAddedProductId: undefined,

  addProduct: (product, customQtyBase) => {
    const defaultQty =
      customQtyBase ??
      (isLooseUnit(product.unit)
        ? product.unit === 'kilogram' || product.unit === 'litre'
          ? 1000
          : 250
        : product.unit === 'dozen'
          ? 12
          : 1);

    const existing = get().items.find((i) => i.productId === product.id);
    if (existing) {
      set({
        items: get().items.map((i) =>
          i.productId === product.id
            ? { ...i, quantityBase: i.quantityBase + defaultQty }
            : i,
        ),
        lastAddedProductId: product.id,
      });
    } else {
      set({
        items: [
          ...get().items,
          {
            productId: product.id,
            quantityBase: defaultQty,
            discountType: 'flat',
            discountValue: 0,
          },
        ],
        lastAddedProductId: product.id,
      });
    }
  },

  setItemQuantity: (productId, quantityBase) => {
    if (quantityBase <= 0) {
      set({ items: get().items.filter((i) => i.productId !== productId) });
      return;
    }
    set({
      items: get().items.map((i) =>
        i.productId === productId ? { ...i, quantityBase: Math.round(quantityBase) } : i,
      ),
    });
  },

  incrementItem: (product) => {
    const step =
      product.unit === 'kilogram' || product.unit === 'litre'
        ? 250
        : product.unit === 'gram' || product.unit === 'millilitre'
          ? 100
          : 1;
    const existing = get().items.find((i) => i.productId === product.id);
    if (!existing) {
      get().addProduct(product);
      return;
    }
    get().setItemQuantity(product.id, existing.quantityBase + step);
  },

  decrementItem: (product) => {
    const step =
      product.unit === 'kilogram' || product.unit === 'litre'
        ? 250
        : product.unit === 'gram' || product.unit === 'millilitre'
          ? 100
          : 1;
    const existing = get().items.find((i) => i.productId === product.id);
    if (!existing) return;
    get().setItemQuantity(product.id, existing.quantityBase - step);
  },

  setItemDiscount: (productId, discountType, discountValue) =>
    set({
      items: get().items.map((i) =>
        i.productId === productId ? { ...i, discountType, discountValue } : i,
      ),
    }),

  removeItem: (productId) =>
    set({ items: get().items.filter((i) => i.productId !== productId) }),

  setCustomer: (customerId) => set({ customerId, redeemLoyaltyPoints: 0 }),

  setBillDiscount: (billDiscountType, billDiscountValue) =>
    set({ billDiscountType, billDiscountValue }),

  setRedeemLoyaltyPoints: (redeemLoyaltyPoints) => set({ redeemLoyaltyPoints }),

  setIsInterState: (isInterState) => set({ isInterState }),

  setNotes: (notes) => set({ notes }),

  loadHeldBill: (held) =>
    set({
      items: held.items.map((i) => ({ ...i })),
      customerId: held.customerId,
      billDiscountType: held.billDiscountType,
      billDiscountValue: held.billDiscountValue,
      resumedHeldBillId: held.id,
      notes: held.notes ?? '',
      redeemLoyaltyPoints: 0,
    }),

  clearCart: () =>
    set({
      items: [],
      customerId: undefined,
      billDiscountType: 'flat',
      billDiscountValue: 0,
      redeemLoyaltyPoints: 0,
      resumedHeldBillId: undefined,
      notes: '',
      lastAddedProductId: undefined,
    }),
}));
