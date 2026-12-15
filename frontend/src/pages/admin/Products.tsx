import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { PageLoader } from '../../components/ui/Spinner';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { useToastStore } from '../../store/useToastStore';
import { Plus, Package as PackageIcon, Pencil, Trash2, Search, ChevronLeft, ChevronRight, UtensilsCrossed } from 'lucide-react';
import { formatCurrency } from '../../lib/formatters';
import { displayImageUrl } from '../../lib/images';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import type { Category, Product } from '../../types';

const emptyForm = { id: '', name: '', price: '', description: '', categoryId: '', taxPercent: '5', imageUrl: '' };

export default function Products() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [searchDebounce, setSearchDebounce] = useState('');

  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('');
  const [productForm, setProductForm] = useState(emptyForm);
  const [formLoading, setFormLoading] = useState(false);

  const [deleteProductId, setDeleteProductId] = useState<string | null>(null);
  const [deleteCategoryId, setDeleteCategoryId] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Set<string>>(new Set());

  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    const handler = setTimeout(() => { setSearchDebounce(search); setPage(1); }, 400);
    return () => clearTimeout(handler);
  }, [search]);

  const fetchCategories = useCallback(async () => {
    try {
      const cRes = await api.get<Category[]>('/categories');
      setCategories(cRes.data);
    } catch (err) {
      console.error(err);
      addToast('error', getErrorMessage(err, 'Failed to load categories'));
    }
  }, [addToast]);

  const fetchProducts = useCallback(async () => {
    try {
      setIsFetching(true);
      const pRes = await api.get<{ data: Product[]; pagination?: { totalPages?: number } }>('/products', {
        params: {
          page,
          limit: 15,
          categoryId: selectedCat || undefined,
          search: searchDebounce,
          // Admin can use the automatic Unsplash fallback as a preview without
          // persisting it as a stored image URL.
          withFallbackImages: true,
        },
      });
      setProducts(pRes.data.data);
      setTotalPages(pRes.data.pagination?.totalPages || 1);
      setImgErrors(new Set());
    } catch (err) {
      console.error(err);
      addToast('error', getErrorMessage(err, 'Failed to load products'));
    } finally {
      setIsFetching(false); setLoading(false);
    }
  }, [page, selectedCat, searchDebounce, addToast]);

  const fetchData = useCallback(async () => { await fetchCategories(); await fetchProducts(); }, [fetchCategories, fetchProducts]);
  useEffect(() => { fetchCategories(); }, [fetchCategories]);
  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  const handleCategoryClick = (catId: string | null) => { setSelectedCat(catId); setPage(1); };

  const handleAddCategory = async () => {
    if (!catName) return; setFormLoading(true);
    try {
      await api.post('/categories', { name: catName, icon: catIcon });
      addToast('success', 'Category created');
      setShowAddCategory(false); setCatName(''); setCatIcon(''); fetchData();
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); } finally { setFormLoading(false); }
  };

  const handleSaveProduct = async () => {
    const categoryId = productForm.categoryId || selectedCat;
    if (!productForm.name || !productForm.price || !categoryId) {
      addToast('error', 'Name, price, and category are required');
      return;
    }
    setFormLoading(true);
    try {
      const payload = {
        ...productForm,
        price: parseFloat(productForm.price),
        categoryId,
        taxPercent: parseFloat(productForm.taxPercent),
        imageUrl: productForm.imageUrl.trim() || null,
      };
      if (productForm.id) { await api.patch(`/products/${productForm.id}`, payload); addToast('success', 'Product updated'); }
      else { await api.post('/products', payload); addToast('success', 'Product created'); }
      setShowAddProduct(false); setProductForm(emptyForm); fetchData();
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); } finally { setFormLoading(false); }
  };

  const openEditProduct = (p: Product) => {
    setProductForm({
      id: p.id, name: p.name, price: p.price.toString(),
      description: p.description || '', categoryId: p.categoryId, taxPercent: p.taxPercent.toString(),
      // Fallback images are display-only; never put them back into the form.
      imageUrl: p.isFallbackImage ? '' : p.imageUrl || '',
    });
    setShowAddProduct(true);
  };

  const handleDeleteProduct = async () => {
    if (!deleteProductId) return;
    try { await api.delete(`/products/${deleteProductId}`); addToast('success', 'Product removed'); fetchData(); }
    catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); }
    finally { setDeleteProductId(null); }
  };

  const handleDeleteCategory = async () => {
    if (!deleteCategoryId) return;
    try {
      await api.delete(`/categories/${deleteCategoryId}`);
      addToast('success', 'Category deleted'); setSelectedCat(null); fetchData();
    } catch (err: unknown) { addToast('error', getErrorMessage(err, 'Failed')); }
    finally { setDeleteCategoryId(null); }
  };

  const toggleProduct = async (id: string, isActive: boolean) => {
    try { await api.patch(`/products/${id}`, { isActive: !isActive }); fetchData(); }
    catch { addToast('error', 'Failed to update'); }
  };

  if (loading) return <PageLoader />;

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-medium text-brand mb-1">Admin console</p>
          <h1 className="font-display text-2xl font-semibold text-ink-primary">Products</h1>
          <p className="text-sm text-ink-muted mt-0.5">Manage your menu, categories, and availability.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" aria-hidden="true" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products…"
              aria-label="Search products"
              className="w-full sm:w-56 min-h-[40px] pl-10 pr-4 py-2 rounded-lg border border-edge bg-surface-1 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/25 outline-none transition-colors"
            />
          </div>
          <Button variant="outline" icon={<Plus className="w-4 h-4" />} onClick={() => setShowAddCategory(true)} size="sm">
            Category
          </Button>
          <Button
            icon={<Plus className="w-4 h-4" />}
            onClick={() => { setProductForm({ ...emptyForm, categoryId: selectedCat || '' }); setShowAddProduct(true); }}
            size="sm"
          >
            Add product
          </Button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-5">
        {/* Category sidebar */}
        <nav className="lg:w-52 shrink-0" aria-label="Categories">
          <p className="text-xs font-medium text-ink-muted px-2 mb-1.5">Categories</p>
          <div className="flex lg:flex-col gap-1 overflow-x-auto pb-1 scrollbar-none">
            <button
              onClick={() => handleCategoryClick(null)}
              aria-pressed={!selectedCat}
              className={`text-left px-3 min-h-[38px] text-sm font-medium rounded-lg whitespace-nowrap transition-colors border-l-2 ${
                !selectedCat
                  ? 'bg-brand-pale text-brand border-brand'
                  : 'text-ink-muted hover:text-ink-secondary hover:bg-surface-2 border-transparent'
              }`}
            >
              All products
            </button>
            {categories.map((cat) => (
              <div key={cat.id} className="relative group shrink-0">
                <button
                  onClick={() => handleCategoryClick(cat.id)}
                  aria-pressed={selectedCat === cat.id}
                  className={`w-full text-left px-3 min-h-[38px] text-sm font-medium rounded-lg whitespace-nowrap transition-colors border-l-2 pr-9 ${
                    selectedCat === cat.id
                      ? 'bg-brand-pale text-brand border-brand'
                      : 'text-ink-muted hover:text-ink-secondary hover:bg-surface-2 border-transparent'
                  }`}
                >
                  {cat.icon} {cat.name}
                  <span className="ml-1 text-xs text-ink-disabled">({cat._count?.products || 0})</span>
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setDeleteCategoryId(cat.id); }}
                  aria-label={`Delete category ${cat.name}`}
                  className="absolute right-2 top-1/2 -translate-y-1/2 grid place-items-center w-6 h-6 rounded-md text-ink-disabled opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-danger hover:bg-danger-pale transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </nav>

        {/* Product grid */}
        <div className="flex-1 flex flex-col relative min-w-0">
          {isFetching && !loading && (
            <div className="absolute inset-0 bg-surface-0/70 z-10 flex items-center justify-center rounded-xl">
              <PageLoader />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-5">
            {products.map((product, i) => {
              const showImage = product.imageUrl && !imgErrors.has(product.id);
              return (
                <motion.article
                  key={product.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className={`bg-surface-1 border rounded-xl overflow-hidden group shadow-soft transition-colors ${
                    product.isActive ? 'border-edge hover:border-surface-4' : 'border-edge opacity-75'
                  }`}
                >
                  <div className="relative aspect-[16/9] overflow-hidden bg-surface-3 border-b border-edge">
                    {showImage ? (
                      <img
                        src={displayImageUrl(product.imageUrl)!}
                        alt={product.name}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        onError={() => setImgErrors(prev => new Set(prev).add(product.id))}
                      />
                    ) : (
                      <div className="w-full h-full grid place-items-center text-ink-disabled">
                        {product.category?.icon
                          ? <span className="text-3xl" aria-hidden="true">{product.category.icon}</span>
                          : <UtensilsCrossed className="w-8 h-8" aria-hidden="true" />}
                      </div>
                    )}

                    {/* Edit / delete */}
                    <div className="absolute top-2 right-2 flex gap-1">
                      <button
                        onClick={() => openEditProduct(product)}
                        aria-label={`Edit ${product.name}`}
                        className="grid place-items-center w-8 h-8 rounded-lg bg-surface-0/80 backdrop-blur-sm text-ink-secondary hover:text-brand hover:bg-surface-0 transition-colors"
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        onClick={() => setDeleteProductId(product.id)}
                        aria-label={`Delete ${product.name}`}
                        className="grid place-items-center w-8 h-8 rounded-lg bg-surface-0/80 backdrop-blur-sm text-ink-secondary hover:text-danger hover:bg-surface-0 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h3 className={`text-sm font-semibold leading-tight truncate ${product.isActive ? 'text-ink-primary' : 'text-ink-muted'}`}>
                        {product.name}
                      </h3>
                      <span className="text-sm font-semibold text-brand shrink-0 tabular-nums">{formatCurrency(product.price)}</span>
                    </div>

                    <div className="flex items-center gap-1.5 mb-2">
                      <span className="text-xs text-ink-muted">{product.category?.name}</span>
                      <span className="w-1 h-1 rounded-full bg-ink-disabled" aria-hidden="true" />
                      <span className="text-xs text-ink-muted">{product.taxPercent}% tax</span>
                    </div>

                    {product.description && (
                      <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed min-h-[2.5em]">{product.description}</p>
                    )}

                    <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-edge">
                      {product.variants.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-surface-3 border border-edge text-2xs text-ink-muted">
                          {product.variants.length} variant{product.variants.length === 1 ? '' : 's'}
                        </span>
                      )}
                      {product.toppings.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-surface-3 border border-edge text-2xs text-ink-muted">
                          {product.toppings.length} topping{product.toppings.length === 1 ? '' : 's'}
                        </span>
                      )}
                      {!product.variants.length && !product.toppings.length && (
                        <span className="text-2xs text-ink-disabled">No customization</span>
                      )}
                    </div>

                    {/* Availability toggle */}
                    <button
                      onClick={() => toggleProduct(product.id, product.isActive)}
                      role="switch"
                      aria-checked={product.isActive}
                      aria-label={`${product.name} availability`}
                      className="mt-3 flex items-center gap-2 min-h-[36px] w-full text-left rounded-lg px-1 hover:bg-surface-2 transition-colors"
                    >
                      <span className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${product.isActive ? 'bg-success' : 'bg-surface-4'}`}>
                        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${product.isActive ? 'translate-x-4' : ''}`} />
                      </span>
                      <span className={`text-xs font-medium ${product.isActive ? 'text-success' : 'text-ink-muted'}`}>
                        {product.isActive ? 'Active' : 'Hidden'}
                      </span>
                    </button>
                  </div>
                </motion.article>
              );
            })}
            {products.length === 0 && (
              <div className="col-span-full text-center py-16 bg-surface-1 border border-edge rounded-xl">
                <PackageIcon className="w-10 h-10 text-ink-disabled mx-auto mb-3" aria-hidden="true" />
                <p className="text-sm text-ink-muted">No products found.</p>
              </div>
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 py-4 mt-auto">
              <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage(p => p - 1)} icon={<ChevronLeft className="w-4 h-4" />}>
                Prev
              </Button>
              <span className="text-sm text-ink-secondary tabular-nums">Page {page} of {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages || isFetching} onClick={() => setPage(p => p + 1)} icon={<ChevronRight className="w-4 h-4" />}>
                Next
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Add category modal */}
      <Modal isOpen={showAddCategory} onClose={() => setShowAddCategory(false)} title="Add category" size="sm">
        <div className="p-6 space-y-4">
          <Input label="Category name" placeholder="e.g. Coffee" value={catName} onChange={(e) => setCatName(e.target.value)} required />
          <Input label="Icon (emoji)" placeholder="☕" value={catIcon} onChange={(e) => setCatIcon(e.target.value)} />
          <div className="flex gap-3 pt-2">
            <Button variant="ghost" onClick={() => setShowAddCategory(false)} className="flex-1 border border-edge">Cancel</Button>
            <Button onClick={handleAddCategory} loading={formLoading} className="flex-1">Create</Button>
          </div>
        </div>
      </Modal>

      {/* Add/edit product modal */}
      <Modal isOpen={showAddProduct} onClose={() => setShowAddProduct(false)} title={productForm.id ? 'Edit product' : 'Add product'}>
        <div className="p-6 space-y-4">
          <Input label="Product name" placeholder="e.g. Cappuccino" value={productForm.name} onChange={(e) => setProductForm(f => ({ ...f, name: e.target.value }))} required />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Price (₹)" type="number" inputMode="decimal" placeholder="200" value={productForm.price} onChange={(e) => setProductForm(f => ({ ...f, price: e.target.value }))} required />
            <Input label="Tax %" type="number" inputMode="decimal" placeholder="5" value={productForm.taxPercent} onChange={(e) => setProductForm(f => ({ ...f, taxPercent: e.target.value }))} />
          </div>
          <div>
            <label htmlFor="product-category" className="block text-xs font-medium text-ink-secondary mb-1.5">Category</label>
            <select
              id="product-category"
              value={productForm.categoryId || selectedCat || ''}
              onChange={(e) => setProductForm(f => ({ ...f, categoryId: e.target.value }))}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-edge bg-surface-2 text-sm text-ink-primary focus:border-brand focus:ring-2 focus:ring-brand/25 outline-none transition-colors"
            >
              <option value="">Select category…</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </select>
          </div>
          <Input label="Description" placeholder="A delicious drink…" value={productForm.description} onChange={(e) => setProductForm(f => ({ ...f, description: e.target.value }))} />
          <Input
            label="Image URL (optional)"
            placeholder="https://…"
            value={productForm.imageUrl}
            onChange={(e) => setProductForm(f => ({ ...f, imageUrl: e.target.value }))}
          />
          <p className="text-xs text-ink-muted -mt-2">Leave blank to use the automatic Unsplash fallback on waiter and self-order menus.</p>
          <div className="flex gap-3 pt-2">
            <Button variant="ghost" onClick={() => setShowAddProduct(false)} className="flex-1 border border-edge">Cancel</Button>
            <Button onClick={handleSaveProduct} loading={formLoading} className="flex-1">{productForm.id ? 'Save changes' : 'Create product'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmModal isOpen={!!deleteProductId} onClose={() => setDeleteProductId(null)} onConfirm={handleDeleteProduct}
        title="Delete product" message="Remove this product from the POS menu permanently?" confirmLabel="Delete" danger />
      <ConfirmModal isOpen={!!deleteCategoryId} onClose={() => setDeleteCategoryId(null)} onConfirm={handleDeleteCategory}
        title="Delete category" message="This only works if no products remain in this category." confirmLabel="Delete category" danger />
    </div>
  );
}
