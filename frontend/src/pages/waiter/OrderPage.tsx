import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Button } from '../../components/ui/Button';
import { PageLoader } from '../../components/ui/Spinner';
import { useToastStore } from '../../store/useToastStore';
import { Search, Plus, Minus, Send, ShoppingCart, X, UtensilsCrossed } from 'lucide-react';
import { formatCurrency } from '../../lib/formatters';
import { displayImageUrl } from '../../lib/images';
import api from '../../lib/api';
import { getErrorMessage } from '../../lib/errors';
import type { Category, OrderItemTopping, OrderItemVariant, Product } from '../../types';

interface CartItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  variants: OrderItemVariant[];
  toppings: OrderItemTopping[];
}

interface ProductListResponse {
  data: Product[];
  pagination?: { totalPages?: number };
}

export default function OrderPage() {
  const [searchParams] = useSearchParams();
  const tableId = searchParams.get('tableId') || '';
  const tableNumber = searchParams.get('tableNumber') || '?';

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState('');
  const [searchDebounce, setSearchDebounce] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [imgErrors, setImgErrors] = useState<Set<string>>(new Set());
  const addToast = useToastStore((s) => s.addToast);
  // Tracks whether the first product page has loaded, so the initial load shows
  // the full-page loader instead of the inline "refreshing" overlay.
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    const handler = setTimeout(() => { setSearchDebounce(search); setPage(1); }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const fetchCategories = useCallback(async () => {
    try { const cRes = await api.get<Category[]>('/categories'); setCategories(cRes.data); } catch (err) { addToast('error', getErrorMessage(err, 'Failed to load categories')); }
  }, [addToast]);

  const fetchProducts = useCallback(async () => {
    try {
      if (hasLoadedRef.current) {
        if (page === 1) setIsFetching(true);
        else setIsFetchingMore(true);
      }
      const pRes = await api.get<ProductListResponse>('/products', {
        params: { active: true, withFallbackImages: true, page, limit: 20, categoryId: selectedCat || undefined, search: searchDebounce || undefined },
      });
      if (page === 1) {
        setProducts(pRes.data.data);
        setImgErrors(new Set());
      } else {
        setProducts((prev) => [...prev, ...pRes.data.data]);
      }
      setTotalPages(pRes.data.pagination?.totalPages || 1);
    } catch (err) { addToast('error', getErrorMessage(err, 'Failed to load products')); } finally {
      hasLoadedRef.current = true;
      setLoading(false); setIsFetching(false); setIsFetchingMore(false);
    }
  }, [page, selectedCat, searchDebounce, addToast]);

  useEffect(() => { fetchCategories(); }, [fetchCategories]);
  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  const handleCategoryClick = (catId: string | null) => { setSelectedCat(catId); setPage(1); };

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) return prev.map((i) => (i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { productId: product.id, name: product.name, unitPrice: product.price, quantity: 1, variants: [], toppings: [] }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) => prev.map((i) => (i.productId === productId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i)).filter((i) => i.quantity > 0));
  };

  const total = cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  const handleSend = async () => {
    if (!cart.length) return;
    if (!tableId) {
      addToast('error', 'No table selected. Open a table from the floor view first.');
      return;
    }
    setSending(true);
    try {
      const { data } = await api.post('/orders', { tableId, items: cart });
      addToast('success', `Order ${data.orderNumber} sent to kitchen!`);
      setCart([]);
      setMobileCartOpen(false);
    } catch (err: unknown) {
      addToast('error', getErrorMessage(err, 'Failed to create order'));
    } finally { setSending(false); }
  };

  if (loading) return <PageLoader />;

  const cartPanel = (
    <div className="bg-surface-2 border border-edge rounded-xl flex flex-col overflow-hidden shadow-soft h-full">
      {/* Cart header */}
      <div className="px-4 py-3.5 border-b border-edge flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-warning" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink-primary">Table {tableNumber}</h2>
          </div>
          <p className="text-xs text-ink-muted mt-0.5">
            {cart.length === 0 ? 'Empty order' : `${cartCount} item${cartCount === 1 ? '' : 's'}`}
          </p>
        </div>
        <button
          onClick={() => setMobileCartOpen(false)}
          className="lg:hidden grid place-items-center w-9 h-9 rounded-lg text-ink-muted hover:bg-surface-3"
          aria-label="Close order summary"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Cart items */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {cart.length === 0 ? (
          <p className="text-center text-sm text-ink-muted py-10">Add items to get started</p>
        ) : (
          cart.map((item) => (
            <div key={item.productId} className="flex items-center gap-2 py-2 px-1 border-b border-edge last:border-0">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-ink-primary truncate">{item.name}</p>
                <p className="text-xs text-ink-muted">{formatCurrency(item.unitPrice)} each</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => updateQty(item.productId, -1)}
                  aria-label={`Remove one ${item.name}`}
                  className="w-8 h-8 rounded-md bg-surface-3 grid place-items-center text-ink-secondary hover:text-danger hover:bg-danger-pale transition-colors"
                >
                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span className="text-sm font-semibold text-ink-primary w-6 text-center tabular-nums">{item.quantity}</span>
                <button
                  onClick={() => updateQty(item.productId, 1)}
                  aria-label={`Add one ${item.name}`}
                  className="w-8 h-8 rounded-md bg-surface-3 grid place-items-center text-ink-secondary hover:text-brand hover:bg-brand-pale transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <span className="text-sm font-semibold text-brand w-16 text-right tabular-nums">
                {formatCurrency(item.unitPrice * item.quantity)}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Cart footer */}
      <div className="p-4 border-t border-edge space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-ink-muted">Total</span>
          <span className="text-xl font-semibold text-ink-primary tabular-nums">{formatCurrency(total)}</span>
        </div>
        <Button
          className="w-full"
          size="lg"
          icon={<Send className="w-4 h-4" />}
          loading={sending}
          disabled={!cart.length}
          onClick={handleSend}
        >
          Send to kitchen
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-4 lg:h-[calc(100vh-6.5rem)]">
      {/* Category sidebar (desktop) */}
      <nav className="hidden lg:block w-48 shrink-0 bg-surface-2 border border-edge rounded-xl p-2 overflow-y-auto" aria-label="Categories">
        <p className="px-2 py-2 text-xs font-medium text-ink-muted">Categories</p>
        <button
          onClick={() => handleCategoryClick(null)}
          aria-pressed={!selectedCat}
          className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors border-l-2 ${
            !selectedCat
              ? 'bg-brand-pale text-brand border-brand'
              : 'text-ink-muted hover:text-ink-secondary hover:bg-surface-3 border-transparent'
          }`}
        >
          All products
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => handleCategoryClick(cat.id)}
            aria-pressed={selectedCat === cat.id}
            className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors border-l-2 ${
              selectedCat === cat.id
                ? 'bg-brand-pale text-brand border-brand'
                : 'text-ink-muted hover:text-ink-secondary hover:bg-surface-3 border-transparent'
            }`}
          >
            {cat.icon} {cat.name}
          </button>
        ))}
      </nav>

      {/* Products */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile category chips */}
        <div className="lg:hidden flex items-center gap-1.5 mb-3 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => handleCategoryClick(null)}
            aria-pressed={!selectedCat}
            className={`px-3 min-h-[34px] text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
              !selectedCat ? 'bg-brand text-brand-fg' : 'bg-surface-2 text-ink-muted border border-edge'
            }`}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => handleCategoryClick(cat.id)}
              aria-pressed={selectedCat === cat.id}
              className={`px-3 min-h-[34px] text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
                selectedCat === cat.id ? 'bg-brand text-brand-fg' : 'bg-surface-2 text-ink-muted border border-edge'
              }`}
            >
              {cat.icon} {cat.name}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products…"
            aria-label="Search products"
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-lg border border-edge bg-surface-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/25 outline-none transition-colors"
          />
        </div>

        {/* Product grid */}
        <div className="flex-1 flex flex-col relative overflow-y-auto pb-24 lg:pb-4">
          {isFetching && !loading && (
            <div className="absolute inset-0 bg-surface-0/70 z-10 flex items-center justify-center rounded-lg">
              <PageLoader />
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            {products.map((product) => {
              const inCart = cart.find((i) => i.productId === product.id);
              const showImage = product.imageUrl && !imgErrors.has(product.id);
              return (
                <motion.div key={product.id} whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
                  <button
                    onClick={() => addToCart(product)}
                    className={`w-full text-left bg-surface-2 border rounded-xl overflow-hidden relative transition-colors group shadow-soft hover:shadow-soft-lg ${
                      inCart ? 'border-brand' : 'border-edge hover:border-surface-4'
                    }`}
                    aria-label={`Add ${product.name} to order`}
                  >
                    {inCart && (
                      <span className="absolute top-2 right-2 z-10 w-6 h-6 bg-brand text-brand-fg text-xs font-semibold rounded-full grid place-items-center shadow-soft" aria-label={`${inCart.quantity} in order`}>
                        {inCart.quantity}
                      </span>
                    )}

                    <div className="relative aspect-[16/10] overflow-hidden bg-surface-3 border-b border-edge">
                      {showImage ? (
                        <img
                          src={displayImageUrl(product.imageUrl)!}
                          alt={product.name}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          loading="lazy"
                          onError={() => setImgErrors(prev => new Set(prev).add(product.id))}
                        />
                      ) : (
                        <div className="w-full h-full grid place-items-center text-ink-disabled">
                          <UtensilsCrossed className="w-7 h-7" aria-hidden="true" />
                        </div>
                      )}
                    </div>

                    <div className="p-3">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <h3 className="text-sm font-medium text-ink-primary leading-tight line-clamp-2">{product.name}</h3>
                        <span className="text-sm font-semibold text-brand shrink-0 tabular-nums">{formatCurrency(product.price)}</span>
                      </div>
                      {product.description && (
                        <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">{product.description}</p>
                      )}
                    </div>
                  </button>
                </motion.div>
              );
            })}

            {products.length === 0 && !loading && (
              <div className="col-span-full text-center py-10">
                <p className="text-sm text-ink-muted">No products found.</p>
              </div>
            )}

            {page < totalPages && (
              <div className="col-span-full pt-4 flex justify-center">
                <Button variant="outline" loading={isFetchingMore} onClick={() => setPage((p) => p + 1)} size="sm">
                  Load more
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cart (desktop) */}
      <aside className="hidden lg:block w-80 shrink-0" aria-label="Current order">
        {cartPanel}
      </aside>

      {/* Mobile cart trigger */}
      {cart.length > 0 && !mobileCartOpen && (
        <div className="lg:hidden fixed bottom-4 left-4 right-4 z-30">
          <button
            onClick={() => setMobileCartOpen(true)}
            className="w-full min-h-[52px] flex items-center justify-between gap-3 px-4 bg-brand text-brand-fg rounded-xl shadow-soft-lg font-semibold"
            aria-label={`View order, ${cartCount} items, total ${formatCurrency(total)}`}
          >
            <span className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4" aria-hidden="true" />
              {cartCount} item{cartCount === 1 ? '' : 's'}
            </span>
            <span className="tabular-nums">{formatCurrency(total)}</span>
          </button>
        </div>
      )}

      {/* Mobile cart sheet */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileCartOpen(false)} aria-hidden="true" />
          <div className="absolute bottom-0 left-0 right-0 max-h-[80vh] flex flex-col rounded-t-2xl overflow-hidden bg-surface-2 shadow-modal">
            {cartPanel}
          </div>
        </div>
      )}
    </div>
  );
}
