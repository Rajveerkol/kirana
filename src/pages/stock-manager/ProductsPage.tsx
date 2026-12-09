import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  Barcode,
  Edit3,
  FolderPlus,
  ImagePlus,
  Package,
  Plus,
  Printer,
  Search,
  Sparkles,
} from 'lucide-react';
import { db } from '@/db/database';
import type { Product } from '@/db/schema';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from '@/store/useUIStore';
import {
  createCategory,
  createProduct,
  generateUniqueBarcode,
  toggleProductArchive,
  updateProduct,
} from '@/services/productService';
import { formatINR, paiseToRupees } from '@/domain/money';
import {
  formatBaseQuantity,
  fromBaseQuantity,
  getUnitShortLabel,
  PRODUCT_UNITS,
  type ProductUnit,
} from '@/domain/units';
import { Card } from '@/design/components/Card';
import { Button } from '@/design/components/Button';
import { Input } from '@/design/components/Input';
import { Select } from '@/design/components/Select';
import { Switch } from '@/design/components/Switch';
import { Badge } from '@/design/components/Badge';
import { BottomSheet } from '@/design/components/BottomSheet';
import { EmptyState } from '@/design/components/EmptyState';
import { staggerContainerVariants, staggerItemVariants } from '@/design/animations';

export function ProductsPage() {
  const session = useAuthStore((s) => s.session);
  const products = useLiveQuery(() => db.products.orderBy('name').toArray(), []) ?? [];
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []) ?? [];
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), []) ?? [];

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [unit, setUnit] = useState<ProductUnit>('packet');
  const [purchaseRs, setPurchaseRs] = useState('');
  const [sellingRs, setSellingRs] = useState('');
  const [mrpRs, setMrpRs] = useState('');
  const [gstRate, setGstRate] = useState('5');
  const [gstInclusive, setGstInclusive] = useState(true);
  const [hsnCode, setHsnCode] = useState('');
  const [openingStock, setOpeningStock] = useState('10');
  const [minStock, setMinStock] = useState('5');
  const [maxStock, setMaxStock] = useState('50');
  const [expiryDate, setExpiryDate] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [description, setDescription] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#4f46e5');

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (!showArchived && !p.isActive) return false;
      if (showArchived && p.isActive) return false;
      if (catFilter !== 'ALL' && p.categoryId !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q)
      );
    });
  }, [products, showArchived, catFilter, query]);

  const openCreateForm = () => {
    setEditing(null);
    setName('');
    setSku(`SKU-${Math.floor(1000 + Math.random() * 9000)}`);
    setBarcode(generateUniqueBarcode());
    setCategoryId(categories[0]?.id ?? '');
    setBrand('');
    setUnit('packet');
    setPurchaseRs('');
    setSellingRs('');
    setMrpRs('');
    setGstRate('5');
    setGstInclusive(true);
    setHsnCode('');
    setOpeningStock('10');
    setMinStock('5');
    setMaxStock('50');
    setExpiryDate('');
    setSupplierId('');
    setDescription('');
    setImageDataUrl(undefined);
    setFormOpen(true);
  };

  const openEditForm = (p: Product) => {
    setEditing(p);
    setName(p.name);
    setSku(p.sku);
    setBarcode(p.barcode);
    setCategoryId(p.categoryId);
    setBrand(p.brand);
    setUnit(p.unit);
    setPurchaseRs(String(paiseToRupees(p.purchasePricePaise)));
    setSellingRs(String(paiseToRupees(p.sellingPricePaise)));
    setMrpRs(p.mrpPaise ? String(paiseToRupees(p.mrpPaise)) : '');
    setGstRate(String(p.gstRatePercent));
    setGstInclusive(p.gstInclusive);
    setHsnCode(p.hsnCode ?? '');
    setOpeningStock(String(fromBaseQuantity(p.currentStockBase, p.unit)));
    setMinStock(String(fromBaseQuantity(p.minStockBase, p.unit)));
    setMaxStock(String(fromBaseQuantity(p.maxStockBase, p.unit)));
    setExpiryDate(p.expiryDate ?? '');
    setSupplierId(p.supplierId ?? '');
    setDescription(p.description ?? '');
    setImageDataUrl(p.imageDataUrl);
    setFormOpen(true);
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setSaving(true);
    try {
      const payload = {
        name,
        sku,
        barcode,
        categoryId: categoryId || categories[0]?.id || '',
        brand,
        unit,
        purchasePriceRupees: Number.parseFloat(purchaseRs || '0'),
        sellingPriceRupees: Number.parseFloat(sellingRs || '0'),
        mrpRupees: mrpRs ? Number.parseFloat(mrpRs) : undefined,
        gstRatePercent: Number.parseFloat(gstRate || '0'),
        gstInclusive,
        hsnCode,
        minStockDisplay: Number.parseFloat(minStock || '0'),
        maxStockDisplay: Number.parseFloat(maxStock || '0'),
        expiryDate: expiryDate || undefined,
        supplierId: supplierId || undefined,
        description,
        imageDataUrl,
      };

      if (editing) {
        await updateProduct(editing.id, payload, session);
        toast.success('Product Updated', name);
      } else {
        await createProduct(
          { ...payload, openingStockDisplay: Number.parseFloat(openingStock || '0') },
          session,
        );
        toast.success('Product Created', name);
      }
      setFormOpen(false);
    } catch (err) {
      toast.error('Save Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !newCatName.trim()) return;
    try {
      await createCategory({ name: newCatName, color: newCatColor }, session);
      setNewCatName('');
      toast.success('Category Created');
    } catch (err) {
      toast.error('Failed', (err as Error).message);
    }
  };

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      <motion.div variants={staggerItemVariants} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[var(--text-primary)]">Product Catalogue</h1>
          <p className="text-xs text-[var(--text-muted)]">
            SKUs, barcodes, loose units, GST rates &amp; printable barcode labels
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCatSheetOpen(true)}
            leftIcon={<FolderPlus className="h-4 w-4" />}
          >
            Categories
          </Button>
          <Button size="sm" onClick={openCreateForm} leftIcon={<Plus className="h-4 w-4" />}>
            Add Product
          </Button>
        </div>
      </motion.div>

      <motion.div variants={staggerItemVariants} className="flex flex-col sm:flex-row gap-2.5">
        <Input
          placeholder="Search name, SKU, barcode or brand..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
          containerClassName="flex-1"
        />
        <div className="flex gap-2">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter by category"
            className="h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold leading-normal"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Button
            variant={showArchived ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setShowArchived((s) => !s)}
          >
            {showArchived ? 'Archived' : 'Active'}
          </Button>
        </div>
      </motion.div>

      {filteredProducts.length === 0 ? (
        <EmptyState
          icon={<Package className="h-7 w-7" />}
          title="No Products Found"
          description="Add Kirana items with loose-weight or packed units, GST rates, and barcodes."
          action={
            <Button onClick={openCreateForm} leftIcon={<Plus className="h-4 w-4" />}>
              Add Product
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredProducts.map((p) => {
            const cat = catMap.get(p.categoryId);
            return (
              <Card key={p.id} className="space-y-3">
                <div className="flex items-start gap-3">
                  {p.imageDataUrl ? (
                    <img
                      src={p.imageDataUrl}
                      alt={p.name}
                      className="h-14 w-14 rounded-xl object-cover border border-[var(--border-subtle)] shrink-0"
                    />
                  ) : (
                    <div className="h-14 w-14 rounded-xl bg-[var(--bg-app)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
                      <Package className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                        {cat?.name ?? 'General'}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">{p.sku}</span>
                    </div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] truncate mt-1">
                      {p.name}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {p.brand} • Barcode: {p.barcode}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-app)] p-2.5 text-xs">
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)]">Selling</span>
                    <p className="font-extrabold tabular-nums">
                      {formatINR(p.sellingPricePaise)}/{getUnitShortLabel(p.unit)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)]">Cost</span>
                    <p className="font-bold tabular-nums">{formatINR(p.purchasePricePaise)}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--text-muted)]">Stock</span>
                    <p className="font-bold tabular-nums">
                      {formatBaseQuantity(p.currentStockBase, p.unit)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <Badge tone={p.gstRatePercent > 0 ? 'indigo' : 'neutral'}>
                    GST {p.gstRatePercent}% ({p.gstInclusive ? 'Incl' : 'Excl'})
                  </Badge>
                  <div className="flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setLabelProduct(p)}
                      aria-label="Barcode Label"
                    >
                      <Barcode className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => openEditForm(p)}
                      aria-label="Edit Product"
                    >
                      <Edit3 className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        session && void toggleProductArchive(p.id, !p.isActive, session)
                      }
                      aria-label={p.isActive ? 'Archive product' : 'Restore product'}
                    >
                      {p.isActive ? (
                        <Archive className="h-4 w-4 text-amber-600" />
                      ) : (
                        <ArchiveRestore className="h-4 w-4 text-emerald-600" />
                      )}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Product Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add New Product'}
        subtitle="Configure pricing, loose/packed unit, GST & thresholds"
        maxWidthClass="sm:max-w-2xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Product Name *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              containerClassName="sm:col-span-2"
              required
            />
            <Input label="SKU *" value={sku} onChange={(e) => setSku(e.target.value)} required />
            <Input
              label="Barcode *"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              rightSlot={
                <button
                  type="button"
                  onClick={() => setBarcode(generateUniqueBarcode())}
                  className="text-[11px] font-bold text-indigo-600 px-2 py-1 cursor-pointer flex items-center gap-1"
                >
                  <Sparkles className="h-3 w-3" /> Gen
                </button>
              }
              required
            />
            <Select
              label="Category *"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
            />
            <Input label="Brand" value={brand} onChange={(e) => setBrand(e.target.value)} />
            <Select
              label="Unit *"
              value={unit}
              onChange={(e) => setUnit(e.target.value as ProductUnit)}
              options={PRODUCT_UNITS.map((u) => ({
                value: u,
                label: u.charAt(0).toUpperCase() + u.slice(1),
              }))}
            />
            <Select
              label="Primary Supplier"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              options={[
                { value: '', label: 'None / Walk-in' },
                ...suppliers.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
            <Input
              label={`Purchase Price (₹ / ${getUnitShortLabel(unit)}) *`}
              type="number"
              step="0.01"
              value={purchaseRs}
              onChange={(e) => setPurchaseRs(e.target.value)}
              required
            />
            <Input
              label={`Selling Price (₹ / ${getUnitShortLabel(unit)}) *`}
              type="number"
              step="0.01"
              value={sellingRs}
              onChange={(e) => setSellingRs(e.target.value)}
              required
            />
            <Input
              label="MRP (₹)"
              type="number"
              step="0.01"
              value={mrpRs}
              onChange={(e) => setMrpRs(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-2">
              <Select
                label="GST %"
                value={gstRate}
                onChange={(e) => setGstRate(e.target.value)}
                options={[
                  { value: '0', label: '0% (Exempt)' },
                  { value: '5', label: '5%' },
                  { value: '12', label: '12%' },
                  { value: '18', label: '18%' },
                  { value: '28', label: '28%' },
                ]}
              />
              <Input
                label="HSN Code"
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value)}
              />
            </div>

            {!editing && (
              <Input
                label={`Opening Stock (${getUnitShortLabel(unit)})`}
                type="number"
                step="any"
                value={openingStock}
                onChange={(e) => setOpeningStock(e.target.value)}
              />
            )}
            <Input
              label={`Min Stock (${getUnitShortLabel(unit)})`}
              type="number"
              step="any"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
            />
            <Input
              label={`Max Stock (${getUnitShortLabel(unit)})`}
              type="number"
              step="any"
              value={maxStock}
              onChange={(e) => setMaxStock(e.target.value)}
            />
            <Input
              label="Expiry Date"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
            />
          </div>

          <Switch
            checked={gstInclusive}
            onCheckedChange={setGstInclusive}
            label="GST Inclusive Selling Price"
            description="Tax is extracted from selling price instead of added on top"
          />

          <div className="flex items-center gap-3">
            <label className="min-h-[42px] px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-app)] inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <ImagePlus className="h-4 w-4 text-indigo-500" />
              {imageDataUrl ? 'Change Image' : 'Upload Product Photo'}
              <input type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
            </label>
            {imageDataUrl && (
              <img src={imageDataUrl} alt="Preview" className="h-10 w-10 rounded-lg object-cover" />
            )}
          </div>

          <Button type="submit" size="lg" loading={saving} className="w-full">
            {editing ? 'Update Product' : 'Save Product'}
          </Button>
        </form>
      </BottomSheet>

      {/* Categories Sheet */}
      <BottomSheet
        open={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        title="Product Categories"
        subtitle="Organize POS filter chips & catalog"
      >
        <div className="space-y-4">
          <form onSubmit={handleAddCategory} className="flex gap-2">
            <Input
              placeholder="New category name..."
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              containerClassName="flex-1"
              required
            />
            <input
              type="color"
              value={newCatColor}
              onChange={(e) => setNewCatColor(e.target.value)}
              className="h-[44px] w-12 rounded-xl border border-[var(--border-strong)] cursor-pointer"
            />
            <Button type="submit">Add</Button>
          </form>

          <div className="space-y-2">
            {categories.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 flex items-center justify-between text-xs font-bold"
              >
                <span className="flex items-center gap-2.5">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: c.color }} />
                  {c.name}
                </span>
                <span className="text-[var(--text-muted)]">
                  {products.filter((p) => p.categoryId === c.id && p.isActive).length} items
                </span>
              </div>
            ))}
          </div>
        </div>
      </BottomSheet>

      {/* Printable Barcode Label Sheet */}
      <BottomSheet
        open={Boolean(labelProduct)}
        onClose={() => setLabelProduct(null)}
        title="Barcode Shelf & Sticker Label"
        subtitle={labelProduct?.name ?? ''}
      >
        {labelProduct && (
          <div className="space-y-4">
            <div
              id="thermal-receipt-printable"
              className="rounded-2xl border-2 border-dashed border-slate-300 bg-white text-slate-900 p-5 text-center space-y-1.5"
            >
              <p className="text-sm font-extrabold">{labelProduct.name}</p>
              <p className="text-xs text-slate-500">SKU: {labelProduct.sku}</p>
              <p className="text-xl font-black tabular-nums">
                {formatINR(labelProduct.sellingPricePaise)} / {getUnitShortLabel(labelProduct.unit)}
              </p>
              <div className="py-2 flex justify-center gap-0.5">
                {labelProduct.barcode.split('').map((ch, idx) => (
                  <span
                    key={idx}
                    className="inline-block bg-slate-900"
                    style={{
                      width: Number(ch) % 2 === 0 ? '2px' : '4px',
                      height: '38px',
                    }}
                  />
                ))}
              </div>
              <p className="font-mono text-xs tracking-[0.25em] font-bold">
                {labelProduct.barcode}
              </p>
            </div>
            <Button onClick={() => window.print()} leftIcon={<Printer className="h-4 w-4" />} className="w-full">
              Print Shelf / Sticker Label
            </Button>
          </div>
        )}
      </BottomSheet>
    </motion.div>
  );
}
