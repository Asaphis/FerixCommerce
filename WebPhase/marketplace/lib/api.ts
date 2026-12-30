/**
 * The customer app's only door to the outside world.
 *
 * Every screen and every action goes through here, so nothing in the UI ever
 * holds its own data. The app uses the existing hosted commerce REST API and
 * never connects directly to PostgreSQL/Neon or runs an AI backend.
 */


// All three frontends use the existing hosted REST API by default. Set both
// server and public overrides only when this deployment uses another API host.
export const apiBase = resolveApiBase();

/**
 * Resolve a catalogue image to something the browser can load.
 *
 * The API returns bundled artwork as a root-relative path (`/media/...`) and
 * CMS uploads as an absolute URL. Relative paths are resolved against the API
 * origin so the storefront works whether the API is local or deployed.
 */
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^(https?:)?\/\//.test(path) || path.startsWith("data:")) return path;
  // Anything under the storefront's own public directory is served by the
  // storefront. Prefixing it with the API base is what sent the browser to
  // 127.0.0.1 for a photograph - the visitor's own machine, which has no file.
  if (/^\/(banners|media)(\/|$)/.test(path)) return path;
  if (/^(banners|media)\//.test(path)) return `/${path}`;
  return `${apiBase.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

export type Brand = {
  template: string;
  canvas: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
  displayFont: string;
  radius: number;
  hero: string;
};

export type Merchant = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  location: string;
  rating: number | null;
  reviewCount: number | null;
  followers: number;
  verified: boolean;
  brand: Brand;
  plan: string;
  since: string;
  productCount?: number;
  categories?: string[];
  logo?: string | null;
  cover?: string | null;
  businessEmail?: string;
  businessPhone?: string;
};

export type Variant = { name: string; values: string[] };

export type Product = {
  id: string;
  slug: string;
  title: string;
  merchantId: string;
  merchantName: string;
  merchantSlug: string;
  /** Who is selling this: the platform's own catalogue, or an independent store. */
  ownership?: "platform" | "seller";
  /** Display name for the seller line: "Ferixas" for the platform's own listings. */
  soldBy?: string;
  brand?: string;
  brandSlug?: string;
  brandName?: string;
  category: string;
  collections: string[];
  description: string;
  bullets: string[];
  price: number;
  compareAt: number | null;
  discount: number | null;
  stockStatus?: "in_stock" | "limited" | "out_of_stock";
  availableQuantity?: number;
  rating: number | null;
  reviewCount: number;
  ratingBreakdown: Record<string, number>;
  variants: Variant[];
  plates: number;
  images?: string[];
  tags: string[];
  createdAt: string;
  sectionId?: string;
  sectionDocumentId?: string;
  sectionPlacementId?: string;
  sectionPrice?: number;
  sectionLabel?: string;
  sectionBadgeColor?: string;
  sectionRemaining?: number;
  /** Placement-specific availability window, separate from its parent section. */
  placementStartsAt?: string;
  placementEndsAt?: string;
  basePrice?: number;
  baseCompareAt?: number | null;
  baseDiscount?: number | null;
};

export type Category = {
  slug: string; name: string; glyph: string; blurb: string; count: number; image?: string | null;
  showInNav?: boolean; showAsTile?: boolean; showAsText?: boolean; visible?: boolean; position?: number;
};
export type CatalogueBrand = {
  id: string; slug: string; name: string; description?: string; imageUrl?: string | null;
  /** The API returns this field; the card draws it on the brand's colour. */
  logo?: string | null;
  /** Read out of the logo when the brand was saved, never typed in. */
  brandColor?: string | null;
  brandCard?: string | null;
  brandInk?: string | null;
  /** True when the logo already carries its own coloured shape. */
  brandPlate?: boolean | null;
  featured?: boolean; visible?: boolean; position?: number;
};
export type Collection = { slug: string; name: string; blurb: string; count: number; image?: string | null; products?: Product[] };

export type BannerOverlay = {
  enabled: boolean;
  align: "left" | "center" | "right";
  vertical: "top" | "middle" | "bottom";
  scrim: number;
  tone: "light" | "dark";
  width: number;
  showText: boolean;
  showButtons: boolean;
};

export type Banner = {
  id: string;
  kind: "image" | "video";
  eyebrow: string;
  headline: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  secondaryLabel: string;
  secondaryHref: string;
  accent: string;
  mediaUrl: string | null;
  posterNote: string;
  duration: number;
  overlay: BannerOverlay;

  // Whether this banner shows its words. Absent means shown, so every banner that
  // already exists keeps behaving as it did.
  showText?: boolean;
  showButtons?: boolean;
};

export type HomeFeed = {
  banners: Banner[];
  content: { sections?: { id: string; type: string; title?: string; subtitle?: string; ctaLabel?: string; ctaHref?: string; position: number; visible: boolean }[] };
  placements: Record<string, Product[]>;
  flashSale: {
    id: string;
    name: string;
    headline: string;
    endsAt: string;
    bannerUrl: string;
    products: Product[];
  } | null;
  categories: Category[];
  brands: CatalogueBrand[];
  collections: Collection[];
  featured: Product[];
  trending: Product[];
  newArrivals: Product[];
  under100: Product[];
  official: Product[];
  stores: Merchant[];
  stats: { products: number; merchants: number; categories: number };
};

export type Facets = {
  categories: { slug: string; name: string; count: number }[];
  stores: { slug: string; name: string; count: number }[];
  priceBuckets: { id: string; label: string; count: number }[];
};

export type ProductList = {
  items: Product[];
  total: number;
  page: number;
  perPage: number;
  pages: number;
  facets: Facets;
};

export type Review = {
  id: string;
  productId: string;
  author?: string;
  rating: number;
  title: string;
  body: string;
  date: string;
  helpful: number;
  verified: boolean;
  product?: Product | null;
};

export type ProductDetail = {
  product: Product;
  merchant: Merchant;
  reviews: Review[];
  related: Product[];
  shipping: { label: string; detail: string }[];
  returns: string;
};

export type CartLine = {
  key: string;
  product: Product;
  variant: string | null;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  merchant: Merchant;
  inStock: boolean;
  documentId?: string | null;
  sectionId?: string | null;
  sectionUnavailable?: boolean;
  sectionLabel?: string | null;
};

export type CartGroup = {
  merchant: Merchant;
  items: CartLine[];
  subtotal: number;
  shipping: number;
  freeShipping: boolean;
};

export type Cart = {
  cartId: string | null;
  lines: CartLine[];
  merchants: CartGroup[];
  count: number;
  distinctItems: number;
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  freeShippingOver: number;
};

export type Address = {
  id: string;
  label: string;
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string;
  postcode: string;
  country: string;
  isDefault: boolean;
};

export type OrderItem = {
  productId: string;
  title: string;
  image?: string | null;
  slug?: string | null;
  variant: string | null;
  qty: number;
  price: number;
  merchantId: string;
  merchantName: string;
};

export type Order = {
  id: string;
  number: string;
  placedAt: string;
  channel: string;
  items: OrderItem[];
  merchantIds: string[];
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  commission: number;
  payment: string;
  fulfillment: string;
  carrier: string | null;
  tracking: string | null;
  address: Address;
  note: string | null;
  timeline: { label: string; at: string | null }[];
};

export type AccountUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatarInitials: string;
  createdAt: string;
  /** Shopper tier reported by the store's backend, e.g. "vip". */
  segment?: string;
  settings: Record<string, unknown>;
};

export type Account = {
  user: AccountUser;
  orders: Order[];
  activeOrders: number;
  wishlist: Product[];
  addresses: Address[];
  reviews: Review[];
  follows: string[];
  stats: {
    orderCount: number;
    spent: number;
    averageOrder: number;
    wishlistCount: number;
    addressCount: number;
    reviewCount: number;
    since: string;
  };
};

export type ShippingOption = { id: string; label: string; eta: string; price: number };
export type PaymentMethod = { id: string; label: string; detail: string };

export type CheckoutQuote = {
  cart: Cart;
  groups: CartGroup[];
  address: Address | null;
  shippingOption: ShippingOption;
  totals: { subtotal: number; shipping: number; tax: number; total: number; commission: number; itemCount: number };
  freeShippingOver: number;
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * True when the backend itself is the problem — it never answered (status 0) or
 * it answered with a server fault. The UI shows a "come back shortly" notice for
 * these and reserves "sign in again" for a real 401.
 */
export function isServiceDown(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

type Creds = { session?: string | null; cartId?: string | null };
type Params = Record<string, string | number | boolean | undefined | null>;

async function call<T>(
  method: string,
  path: string,
  opts: { params?: Params; body?: Record<string, unknown>; creds?: Creds } = {},
): Promise<T> {
  const url = new URL(`${apiBase}/${path}`);
  for (const [key, value] of Object.entries(opts.params ?? {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }

  // The backend does not receive custom headers through the runtime proxy, so
  // the session and cart travel inside the request itself.
  const payload: Record<string, unknown> = { ...(opts.body ?? {}) };
  if (opts.creds?.session) {
    payload.session = opts.creds.session;
    if (method === "GET") url.searchParams.set("session", opts.creds.session);
  }
  if (opts.creds?.cartId) {
    payload.cartId = opts.creds.cartId;
    if (method === "GET") url.searchParams.set("cartId", opts.creds.cartId);
  }

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    // A refused connection, a DNS failure or a timeout: the store's service is
    // unreachable. Status 0 marks it as an infrastructure fault, not a 4xx.
    throw new ApiError(0, "The store service could not be reached.");
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const parsed = (await response.json()) as { detail?: string };
      if (parsed?.detail) detail = parsed.detail;
    } catch {
      // keep the status message
    }
    throw new ApiError(response.status, detail);
  }
  return (await response.json()) as T;
}

// ── Catalogue ──────────────────────────────────────────────────────────

export const getHome = () => call<HomeFeed>("GET", "catalog/home");

/** A published storefront page: title and the sections that build it. */
export type CatalogueSection = {
  id: string;
  type: string;
  name?: string;
  title?: string;
  subtitle?: string;
  ctaLabel?: string;
  ctaHref?: string;
  eyebrow?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
  mediaUrl?: string;
  /** A saved campaign in the banner library this section reuses, when one is chosen. */
  bannerId?: string;
  kind?: string;
  source?: string;
  mediaOnly?: boolean | string;
  showText?: boolean | string;
  align?: string;
  vertical?: string;
  tone?: string;
  scrim?: number | string;
  href?: string;
  sponsor?: string;
  adEvery?: number;
  limit?: number;
  placement?: string;
  position?: number;
  visible?: boolean;
  startsAt?: string;
  endsAt?: string;
  showCountdown?: boolean | string;

  // How a section arranges what it holds, as the listing reads it. JSON from the database,
  // so a switch may be the word rather than a boolean.
  across?: number | string;
  layout?: string;
  rowsPerSet?: number | string;
  interruptAfter?: number | string;
  seeAll?: boolean | string;
  columns?: number;
  perPage?: number;
  showAsTile?: boolean | string;
};

/** One band of the Explore page, as the console named it. */
export type ExploreBlock = {
  id: string;
  label: string;
  title: string;
  visible: boolean;
  position: number;
};

/** Explore's own controls: the heading, page size, sort and its four bands. */
/** The banner that opens Explore. Image or video: `kind` is a hint, the file
 *  extension decides when it is absent. */
export type ExploreBanner = {
  mediaUrl?: string;
  kind?: "image" | "video" | string;
  eyebrow?: string;
  title?: string;
  description?: string;
  ctaLabel?: string;
  ctaHref?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
  heightClassName?: string;
};

export type ExploreSettings = {
  heading?: string;
  intro?: string;
  perPage?: number;
  defaultSort?: string;
  showFilters?: boolean;
  blocks?: ExploreBlock[];
  banner?: ExploreBanner;
};

export type CataloguePage = {
  page: { id: string; title: string; documentType: string } | null;
  sections: CatalogueSection[];
  placements?: Record<string, Product[]>;
  content?: Record<string, unknown>;
  settings?: ExploreSettings;
};

export type Advert = {
  id: string;
  name?: string;
  headline?: string;
  body?: string;
  mediaUrl?: string;
  kind?: string;
  href?: string;
  sponsor?: string;
  placement?: string;
};

export const getCataloguePage = (type: string) =>
  call<CataloguePage>("GET", "catalog/page", { params: { type } });

/** Content fields for an information page (About, Contact, FAQ, ...). */
export const getPageContent = async (type: string): Promise<{ content: Record<string, unknown> }> => {
  const result = await call<CataloguePage>("GET", "catalog/page", { params: { type } });
  return { content: (result.content ?? {}) as Record<string, unknown> };
};

/** Advertisements running right now for one placement. */
export const listAdverts = (placement: string) =>
  call<{ adverts: Advert[]; count: number }>("GET", "catalog/adverts", { params: { placement } });

export const listProducts = (params: Params) => call<ProductList>("GET", "catalog/products", { params });

export const getProduct = (slug: string, context?: { documentId?: string; sectionId?: string }) => call<ProductDetail>("GET", "catalog/product", {
  params: { slug, document_id: context?.documentId, section_id: context?.sectionId },
});

export const getCategories = async () => {
  return call<{ categories: Category[] }>("GET", "catalog/categories");
};

export const getBrands = () => call<{ brands: CatalogueBrand[] }>("GET", "catalog/brands");

export const getCategory = (slug: string, sort = "relevance") =>
  call<{ category: Category } & ProductList>("GET", "catalog/category", { params: { slug, sort } });

export const getCollections = () => call<{ collections: Collection[] }>("GET", "catalog/collections");

export const getCollection = (slug: string, sort = "relevance") =>
  call<{ collection: Collection } & ProductList>("GET", "catalog/collection", { params: { slug, sort } });

/**
 * The API returns a merchant's wide photograph as `image`; the storefront reads it
 * as `cover`. Normalising here keeps every caller honest instead of each page
 * reaching for a different field name and one of them silently getting nothing.
 */
export function withMerchantCover<T extends Merchant>(store: T): T {
  if (!store) return store;
  const raw = store as T & { image?: string | null };
  return store.cover || !raw.image ? store : { ...store, cover: raw.image };
}

export const listStores = (params: Params = {}) =>
  call<{ stores: Merchant[]; total: number }>("GET", "catalog/stores", { params }).then((r) => ({
    ...r,
    stores: (r.stores || []).map(withMerchantCover),
  }));

/**
 * The totals the menu prints beside Departments, Stores, Brands and Collections.
 *
 * Every call degrades to nothing rather than blocking the header: a count is a
 * nicety, the menu is not.
 */
export const getMenuCounts = async (): Promise<{
  departments: number;
  stores: number;
  brands: number;
  collections: number;
}> => {
  const [categories, stores, brands, collections] = await Promise.all([
    getCategories().catch(() => ({ categories: [] as Category[] })),
    listStores({ perPage: 1 }).catch(() => ({ stores: [] as Merchant[], total: 0 })),
    getBrands().catch(() => ({ brands: [] as CatalogueBrand[] })),
    getCollections().catch(() => ({ collections: [] as Collection[] })),
  ]);
  return {
    departments: categories.categories.length,
    stores: Number(stores.total) || stores.stores.length,
    brands: brands.brands.length,
    collections: collections.collections.length,
  };
};

export const getStore = (slug: string) =>
  call<{
    store: Merchant;
    about: string;
    responseRate: number | null;
    fulfilmentRate: number | null;
    products: Product[];
    /* The store's own bands. Each is answered by a stored row - a live sale price,
       the seller's pin list, units actually ordered - never by a guess. */
    onSale?: Product[];
    /** One entry per live sale the seller owns, each with its own items. */
    sales?: {
      id: string;
      name: string;
      endsAt?: string | null;
      products: Product[];
    }[];
    picks?: Product[];
    bestSellers?: Product[];
    bestSellerUnits?: Record<string, number>;
    categories: { slug: string; name: string; count: number }[];
    stats: { products: number; rating: number | null; reviewCount: number | null; followers: number };
  }>("GET", "catalog/store", { params: { slug } }).then((r) => ({ ...r, store: withMerchantCover(r.store) }));

export const searchAll = (q: string) =>
  call<{ query: string; products: Product[]; stores: Merchant[]; categories: Category[]; suggestions: string[] }>(
    "GET",
    "search",
    { params: { q } },
  );

// ── Auth ───────────────────────────────────────────────────────────────

export const register = (body: { name: string; email: string; password: string }, creds?: Creds) =>
  call<{ token: string; user: AccountUser; cartId: string }>("POST", "auth/register", { body, creds });

export const login = (body: { email: string; password: string }, creds?: Creds) =>
  call<{ token: string; user: AccountUser; cartId: string }>("POST", "auth/login", { body, creds });

export const logout = (creds: Creds) => call<{ ok: boolean }>("POST", "auth/logout", { creds });

export const getUser = (creds: Creds) => call<{ user: AccountUser | null }>("GET", "auth/me", { creds });

// ── Cart ───────────────────────────────────────────────────────────────

export const getCart = (creds: Creds) => call<Cart>("GET", "cart", { creds });

export const addCartItem = (body: { productId: string; variant?: string | null; qty?: number; documentId?: string | null; sectionId?: string | null; expectedPrice?: number }, creds: Creds) =>
  call<Cart>("POST", "cart/items", { body, creds });

export const setCartQty = (body: { key: string; qty: number }, creds: Creds) =>
  call<Cart>("PATCH", "cart/items", { body, creds });

export const removeCartItem = (body: { key: string }, creds: Creds) =>
  call<Cart>("DELETE", "cart/items", { body, creds });

export const saveForLater = (body: { key: string }, creds: Creds) =>
  call<Cart>("POST", "cart/save-for-later", { body, creds });

export const clearCart = (creds: Creds) => call<Cart>("POST", "cart/clear", { creds });

// ── Account ────────────────────────────────────────────────────────────

export const getAccount = (creds: Creds) => call<Account>("GET", "account", { creds });

export const getOrders = (creds: Creds, status?: string) =>
  call<{ orders: Order[]; counts: Record<string, number> }>("GET", "account/orders", { params: { status }, creds });

export const getOrder = (orderId: string, creds: Creds) =>
  call<{ order: Order; merchants: (Merchant & { items: OrderItem[] })[] }>("GET", "account/orders/detail", {
    params: { orderId },
    creds,
  });

export const reorder = (orderId: string, creds: Creds) =>
  call<{ added: number; cart: Cart }>("POST", "account/orders/reorder", { body: { orderId }, creds });

export const getAddresses = (creds: Creds) => call<{ addresses: Address[] }>("GET", "account/addresses", { creds });

export const addAddress = (body: Omit<Address, "id">, creds: Creds) =>
  call<{ addresses: Address[]; address: Address }>("POST", "account/addresses", {
    body: body as unknown as Record<string, unknown>,
    creds,
  });

export const updateAddress = (body: Partial<Address> & { id: string }, creds: Creds) =>
  call<{ addresses: Address[]; address: Address }>("PATCH", "account/addresses", {
    body: body as unknown as Record<string, unknown>,
    creds,
  });

export const deleteAddress = (id: string, creds: Creds) =>
  call<{ addresses: Address[] }>("DELETE", "account/addresses", { body: { id }, creds });

export const getWishlist = (creds: Creds) => call<{ wishlist: Product[] }>("GET", "account/wishlist", { creds });

export const toggleWishlist = (productId: string, creds: Creds) =>
  call<{ saved: boolean; wishlist: Product[] }>("POST", "account/wishlist/toggle", { body: { productId }, creds });

/** Follow / unfollow a seller. Only signed-in shoppers can follow. */
export const followSeller = (slug: string, creds: Creds) =>
  call<{ following: boolean; follower_count: number }>("POST", `sellers/${slug}/follow`, { creds });

export const unfollowSeller = (slug: string, creds: Creds) =>
  call<{ following: boolean; follower_count: number }>("DELETE", `sellers/${slug}/follow`, { creds });

export const checkFollowing = (slug: string, creds: Creds) =>
  call<{ following: boolean }>("GET", `sellers/${slug}/following`, { creds });

export const getMyReviews = (creds: Creds) => call<{ reviews: Review[] }>("GET", "account/reviews", { creds });

export const createReview = (body: { productId: string; rating: number; title: string; body: string }, creds: Creds) =>
  call<{ reviews: Review[] }>("POST", "account/reviews", { body, creds });

export const updateReview = (body: { id: string; rating?: number; title?: string; body?: string }, creds: Creds) =>
  call<{ reviews: Review[] }>("PATCH", "account/reviews", { body, creds });

export const deleteReview = (id: string, creds: Creds) =>
  call<{ reviews: Review[] }>("DELETE", "account/reviews", { body: { id }, creds });

export const getSettings = (creds: Creds) =>
  call<{ user: AccountUser; settings: Record<string, unknown> }>("GET", "account/settings", { creds });

export const updateSettings = (body: Record<string, unknown>, creds: Creds) =>
  call<{ user: AccountUser; settings: Record<string, unknown> }>("PATCH", "account/settings", { body, creds });

// ── Checkout ───────────────────────────────────────────────────────────

export const getShipping = () =>
  call<{ options: ShippingOption[]; paymentMethods: PaymentMethod[]; freeShippingOver: number; taxRate: number }>(
    "GET",
    "shipping/options",
  );

// A guest has no saved address and no session: the email is what the total belongs to.
export const quoteCheckout = (
  body: { addressId: string; shippingMethod: string; email?: string },
  creds: Creds,
) =>
  call<CheckoutQuote>("POST", "checkout/quote", { body, creds });

export const placeOrder = (
  body: { addressId: string; shippingMethod: string; paymentMethod: string; note?: string },
  creds: Creds,
) => call<{ order: Order }>("POST", "checkout/place", { body, creds });



/**
 * Resolve the hosted API address. The storefront calls the REST API only and
 * never connects directly to the database. An explicit deployment override
 * wins; otherwise use the shared platform API hostname.
 */
function resolveApiBase(): string {
  // Rendering on the server has no page origin, so it must have an absolute
  // address and talks to the API over loopback. In the browser the same-origin
  // path is used and Next proxies it, so a public API host is never needed.
  const onServer = typeof window === "undefined";
  const explicit = onServer
    ? (process.env.FERIX_API_BASE ??
       process.env.NEXT_PUBLIC_API_URL ??
       process.env.NEXT_PUBLIC_FERIX_API_BASE ??
       process.env.API_BASE_URL ??
       process.env.NEXT_PUBLIC_API_BASE ??
       process.env.API_URL)
    : (process.env.NEXT_PUBLIC_API_URL ??
       process.env.NEXT_PUBLIC_FERIX_API_BASE ??
       process.env.FERIX_API_BASE ??
       process.env.API_BASE_URL ??
       process.env.NEXT_PUBLIC_API_BASE ??
       process.env.API_URL);

  if (explicit?.trim()) return explicit.trim().replace(/\/+$/, "");
  // There is deliberately no default. A fallback here meant a missing
  // environment variable silently pointed the app at production.
  throw new Error(
    "API base URL is not configured. Set FERIX_API_BASE (or NEXT_PUBLIC_FERIX_API_BASE) in the environment.",
  );
}
