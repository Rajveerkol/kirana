import { z } from 'zod';
import { PRODUCT_UNITS } from './units';
import { EXPENSE_CATEGORIES } from '@/db/schema';

export const productFormSchema = z.object({
  name: z.string().trim().min(2, 'Product name must be at least 2 characters').max(120),
  sku: z.string().trim().min(2, 'SKU is required').max(40),
  barcode: z.string().trim().min(3, 'Barcode is required').max(64),
  categoryId: z.string().min(1, 'Category is required'),
  brand: z.string().trim().max(60).default('Generic'),
  unit: z.enum(PRODUCT_UNITS),
  purchasePriceRupees: z.coerce.number().min(0, 'Purchase price cannot be negative'),
  sellingPriceRupees: z.coerce.number().positive('Selling price must be greater than 0'),
  mrpRupees: z.coerce.number().min(0).optional(),
  gstRatePercent: z.coerce.number().min(0).max(28),
  gstInclusive: z.boolean(),
  hsnCode: z.string().trim().max(16).optional(),
  openingStockDisplay: z.coerce.number().min(0, 'Opening stock cannot be negative'),
  minStockDisplay: z.coerce.number().min(0, 'Minimum stock cannot be negative'),
  maxStockDisplay: z.coerce.number().min(0, 'Maximum stock cannot be negative'),
  expiryDate: z.string().optional(),
  supplierId: z.string().optional(),
  description: z.string().trim().max(300).optional(),
  imageDataUrl: z.string().optional(),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;

export const customerFormSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required').max(80),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$|^\d{10,12}$/, 'Enter a valid 10-digit mobile number'),
  address: z.string().trim().max(200).optional(),
  creditLimitRupees: z.coerce.number().min(0, 'Credit limit cannot be negative').default(5000),
  openingBalanceRupees: z.coerce.number().min(0, 'Opening balance cannot be negative').default(0),
});

export type CustomerFormValues = z.infer<typeof customerFormSchema>;

export const supplierFormSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(100),
  phone: z.string().trim().min(10, 'Valid phone required').max(15),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  address: z.string().trim().min(3, 'Address is required').max(220),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GSTIN format')
    .optional(),
  openingBalanceRupees: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(300).optional(),
});

export type SupplierFormValues = z.infer<typeof supplierFormSchema>;

export const expenseFormSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  title: z.string().trim().min(2, 'Expense title is required').max(100),
  amountRupees: z.coerce.number().positive('Amount must be greater than 0'),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date required'),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK']),
  notes: z.string().trim().max(250).optional(),
});

export type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

export const storeProfileSchema = z.object({
  storeName: z.string().trim().min(2, 'Store name is required').max(100),
  tagline: z.string().trim().max(120).optional(),
  phone: z.string().trim().min(10, 'Phone number is required').max(15),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  address: z.string().trim().min(3, 'Address is required').max(200),
  city: z.string().trim().min(2, 'City is required').max(60),
  state: z.string().trim().min(2, 'State is required').max(60),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter 6-digit pincode'),
  gstin: z.string().trim().max(15).optional(),
  fssaiNumber: z.string().trim().max(20).optional(),
  upiId: z.string().trim().max(80).optional(),
  upiName: z.string().trim().max(80).optional(),
  receiptFooter: z.string().trim().min(2).max(160),
});

export type StoreProfileFormValues = z.infer<typeof storeProfileSchema>;
