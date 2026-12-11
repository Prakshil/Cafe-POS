import prisma from './prisma.js';
import { badRequest } from './errors.js';
import { roundMoney, calculateTax, sumMoney } from './money.js';

/**
 * Server-authoritative order pricing.
 *
 * Clients may choose a product, quantity, variant labels and topping names, but
 * they can never supply prices. Every rupee is recalculated from the catalogue
 * at the moment the order is written.
 */

export interface IncomingOrderItem {
  productId?: unknown;
  quantity?: unknown;
  variants?: unknown;
  toppings?: unknown;
}

export interface PricedVariantSnapshot {
  name: string;
  selected: string;
  extraPrice: number;
}

export interface PricedToppingSnapshot {
  name: string;
  price: number;
}

export interface PricedOrderItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  variants?: PricedVariantSnapshot[];
  toppings?: PricedToppingSnapshot[];
  subtotal: number;
  taxPercent: number;
  taxAmount: number;
}

export interface OrderPricing {
  items: PricedOrderItem[];
  subtotal: number;
  taxTotal: number;
  total: number;
}

interface CatalogueVariant {
  name: string;
  options: unknown;
}

interface CatalogueTopping {
  name: string;
  price: number;
}

interface CatalogueProduct {
  id: string;
  name: string;
  price: number;
  taxPercent: number;
  isActive: boolean;
  variants: CatalogueVariant[];
  toppings: CatalogueTopping[];
}

const MAX_LINES = 100;
const MAX_QUANTITY = 50;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function optionLabel(option: Record<string, unknown>): string | null {
  const label = option.label ?? option.value ?? option.name;
  return typeof label === 'string' && label.trim() ? label.trim() : null;
}

function optionExtraPrice(option: Record<string, unknown>): number {
  const value = option.extraPrice ?? option.price ?? option.extra;
  return typeof value === 'number' && Number.isFinite(value) ? roundMoney(value) : 0;
}

function parseVariantSelections(raw: unknown): Map<string, string> {
  const selections = new Map<string, string>();
  if (raw === undefined || raw === null) return selections;
  if (!Array.isArray(raw)) throw badRequest('variants must be an array', 'INVALID_VARIANTS');

  for (const entry of raw) {
    const record = asRecord(entry);
    if (!record) continue;
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const selectedRaw = record.selected ?? record.option ?? record.label ?? record.value;
    const selected = typeof selectedRaw === 'string' ? selectedRaw.trim() : '';
    if (name && selected) selections.set(name, selected);
  }

  return selections;
}

function parseToppingSelections(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw badRequest('toppings must be an array', 'INVALID_TOPPINGS');

  const names: string[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.trim()) {
      names.push(entry.trim());
      continue;
    }
    const record = asRecord(entry);
    const name = record && typeof record.name === 'string' ? record.name.trim() : '';
    if (name) names.push(name);
  }
  return names;
}

function priceVariants(
  product: CatalogueProduct,
  selections: Map<string, string>,
): { extraTotal: number; snapshot: PricedVariantSnapshot[] } {
  const snapshot: PricedVariantSnapshot[] = [];
  let extraTotal = 0;

  for (const [variantName, selectedLabel] of selections) {
    const variant = product.variants.find((v) => v.name.toLowerCase() === variantName.toLowerCase());
    if (!variant) {
      throw badRequest(`Unknown variant "${variantName}" for ${product.name}`, 'INVALID_VARIANT');
    }

    const options = Array.isArray(variant.options) ? variant.options : [];
    const match = options
      .map((option) => asRecord(option))
      .filter((option): option is Record<string, unknown> => Boolean(option))
      .find((option) => optionLabel(option)?.toLowerCase() === selectedLabel.toLowerCase());

    if (!match) {
      throw badRequest(
        `Invalid option "${selectedLabel}" for ${product.name} (${variant.name})`,
        'INVALID_VARIANT',
      );
    }

    const extraPrice = optionExtraPrice(match);
    extraTotal += extraPrice;
    snapshot.push({ name: variant.name, selected: optionLabel(match)!, extraPrice });
  }

  return { extraTotal: roundMoney(extraTotal), snapshot };
}

function priceToppings(
  product: CatalogueProduct,
  selectedNames: string[],
): { extraTotal: number; snapshot: PricedToppingSnapshot[] } {
  const snapshot: PricedToppingSnapshot[] = [];
  let extraTotal = 0;

  for (const name of selectedNames) {
    const topping = product.toppings.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (!topping) {
      throw badRequest(`Unknown topping "${name}" for ${product.name}`, 'INVALID_TOPPING');
    }
    extraTotal += topping.price;
    snapshot.push({ name: topping.name, price: roundMoney(topping.price) });
  }

  return { extraTotal: roundMoney(extraTotal), snapshot };
}

export async function priceOrderItems(rawItems: unknown): Promise<OrderPricing> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw badRequest('At least one order item is required', 'ITEMS_REQUIRED');
  }
  if (rawItems.length > MAX_LINES) {
    throw badRequest(`An order may contain at most ${MAX_LINES} lines`, 'TOO_MANY_ITEMS');
  }

  const normalized = rawItems.map((raw) => {
    const record = asRecord(raw);
    const productId = record && typeof record.productId === 'string' ? record.productId.trim() : '';
    if (!productId) throw badRequest('Every order item needs a productId', 'PRODUCT_REQUIRED');

    const quantityRaw = record?.quantity;
    const quantity = quantityRaw === undefined ? 1 : Number(quantityRaw);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw badRequest(`Quantity must be a whole number between 1 and ${MAX_QUANTITY}`, 'INVALID_QUANTITY');
    }

    return {
      productId,
      quantity,
      variants: parseVariantSelections(record?.variants),
      toppings: parseToppingSelections(record?.toppings),
    };
  });

  const productIds = [...new Set(normalized.map((item) => item.productId))];
  const products = (await prisma.product.findMany({
    where: { id: { in: productIds } },
    include: { variants: true, toppings: true },
  })) as unknown as CatalogueProduct[];

  const productMap = new Map(products.map((product) => [product.id, product]));

  const items: PricedOrderItem[] = normalized.map((line) => {
    const product = productMap.get(line.productId);
    if (!product) throw badRequest(`Product ${line.productId} was not found`, 'PRODUCT_NOT_FOUND');
    if (!product.isActive) throw badRequest(`${product.name} is no longer available`, 'PRODUCT_UNAVAILABLE');

    const variants = priceVariants(product, line.variants);
    const toppings = priceToppings(product, line.toppings);

    const unitPrice = roundMoney(product.price + variants.extraTotal + toppings.extraTotal);
    const subtotal = roundMoney(unitPrice * line.quantity);
    const taxPercent = Number.isFinite(product.taxPercent) ? roundMoney(product.taxPercent) : 0;
    const taxAmount = calculateTax(subtotal, taxPercent);

    return {
      productId: product.id,
      name: product.name,
      unitPrice,
      quantity: line.quantity,
      ...(variants.snapshot.length > 0 && { variants: variants.snapshot }),
      ...(toppings.snapshot.length > 0 && { toppings: toppings.snapshot }),
      subtotal,
      taxPercent,
      taxAmount,
    };
  });

  const subtotal = sumMoney(items.map((item) => item.subtotal));
  const taxTotal = sumMoney(items.map((item) => item.taxAmount));

  return { items, subtotal, taxTotal, total: roundMoney(subtotal + taxTotal) };
}

/** Sum an existing set of persisted order items into a bill total. */
export function totalFromItems(items: Array<{ subtotal: number; taxAmount?: number | null }>): {
  subtotal: number;
  taxTotal: number;
  total: number;
} {
  const subtotal = sumMoney(items.map((item) => item.subtotal));
  const taxTotal = sumMoney(items.map((item) => item.taxAmount ?? 0));
  return { subtotal, taxTotal, total: roundMoney(subtotal + taxTotal) };
}
