export interface LocalOrderItem {
  id: number | string;
  productId?: number;
  title: string;
  image?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  isCustomized?: boolean;
  customizationFee?: number;
  customizationNotes?: string;
}

export interface LocalSavedOrder {
  orderId: string;
  shopSlug: string;
  shopName: string;
  createdAt: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  fulfillmentType: "pickup" | "delivery";
  pickupLocationName?: string;
  deliveryLocationName?: string;
  address?: string;
  city?: string;
  pinnedLocation?: string;
  paymentMethod: string;
  paymentStatus: string;
  shippingStatus: string;
  paymentMarkedByCustomer?: boolean;
  customerPaymentReference?: string;
  itemsSubtotal: number;
  discountAmount: number;
  discountLabel?: string;
  deliveryFee: number;
  totalAmount: number;
  paidAmount: number;
  balance: number;
  receiptToken?: string;
  riderName?: string | null;
  riderPhone?: string | null;
  items: LocalOrderItem[];
}

const STORAGE_KEY = "sj_placed_orders_v1";
const MAX_SAVED_ORDERS = 20;

const isBrowser = () => typeof window !== "undefined" && typeof window.localStorage !== "undefined";

export const getLocalOrders = (shopSlug?: string): LocalSavedOrder[] => {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is LocalSavedOrder => Boolean(item && item.orderId)
    );
    if (shopSlug) {
      const target = shopSlug.trim().toLowerCase();
      return valid.filter((o) => (o.shopSlug || "").trim().toLowerCase() === target);
    }
    return valid;
  } catch {
    return [];
  }
};

export const getLocalOrderById = (orderId: string | number): LocalSavedOrder | null => {
  const target = String(orderId);
  return getLocalOrders().find((o) => String(o.orderId) === target) || null;
};

export const saveLocalOrder = (order: LocalSavedOrder): LocalSavedOrder[] => {
  if (!isBrowser()) return [];
  try {
    const existing = getLocalOrders();
    const idStr = String(order.orderId);
    const filtered = existing.filter((o) => String(o.orderId) !== idStr);
    const next = [{ ...order, orderId: idStr }, ...filtered].slice(0, MAX_SAVED_ORDERS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("sj-local-orders-updated", { detail: next }));
    return next;
  } catch {
    return [];
  }
};

export const updateLocalOrder = (
  orderId: string | number,
  patch: Partial<LocalSavedOrder>
): LocalSavedOrder | null => {
  if (!isBrowser()) return null;
  try {
    const existing = getLocalOrders();
    const idStr = String(orderId);
    let updatedOrder: LocalSavedOrder | null = null;
    const next = existing.map((o) => {
      if (String(o.orderId) !== idStr) return o;
      updatedOrder = { ...o, ...patch, orderId: idStr };
      return updatedOrder;
    });
    if (updatedOrder) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("sj-local-orders-updated", { detail: next }));
    }
    return updatedOrder;
  } catch {
    return null;
  }
};

export const removeLocalOrder = (orderId: string | number): LocalSavedOrder[] => {
  if (!isBrowser()) return [];
  try {
    const idStr = String(orderId);
    const next = getLocalOrders().filter((o) => String(o.orderId) !== idStr);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("sj-local-orders-updated", { detail: next }));
    return next;
  } catch {
    return [];
  }
};
