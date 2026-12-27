/** The one place that talks to the API. */

// On the server there is no page origin, so use an absolute loopback address.
// In the browser use the same-origin path that Next proxies to the API.
const RAW = (
  (typeof window === "undefined"
    ? process.env.FERIX_API_BASE ||
      process.env.NEXT_PUBLIC_FERIX_API_BASE ||
      process.env.NEXT_PUBLIC_API_URL
    : process.env.NEXT_PUBLIC_FERIX_API_BASE ||
      process.env.FERIX_API_BASE ||
      process.env.NEXT_PUBLIC_API_URL) ||
  "https://shopapi.ferixas.com"
).replace(/\/$/, "");

export const API = RAW;
const KEY = "ferix.session";

export const getToken = () => (typeof window === "undefined" ? "" : localStorage.getItem(KEY) || "");
export const setToken = (t: string) => localStorage.setItem(KEY, t);
export const clearToken = () => localStorage.removeItem(KEY);

export async function api(path: string, init: RequestInit = {}): Promise<any> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
  const token = getToken();
  if (token) headers["X-Ferix-Session"] = token;
  if (init.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const res = await fetch(API + path, { ...init, headers, cache: "no-store" });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }
  if (!res.ok) {
    const message = (data && (data.detail || data.message)) || `Request failed (${res.status})`;
    throw new Error(typeof message === "string" ? message : "Request failed");
  }
  return data;
}

export const login = (email: string, password: string) =>
  api("/admin/login", { method: "POST", body: JSON.stringify({ email, password }) });

export const logout = () => api("/admin/logout", { method: "POST", body: JSON.stringify({}) }).catch(() => null);

export const uploadPhoto = (file: File) => {
  const body = new FormData();
  body.append("file", file);
  body.append("kind", "image");
  body.append("folder", "platform");
  body.append("alt", file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]/g, " "));
  return api("/admin/media/upload", { method: "POST", body });
};

/**
 * Where a picture actually lives.
 *
 * Uploaded files are served by the API under /uploads. The seeded demo
 * photographs ship inside the storefront's public folder, so /media/demo is
 * served there. Guessing one base for both is how pictures "disappear".
 */
export const photo = (value?: string | null) => {
  if (!value) return "";
  if (/^https?:\/\//i.test(value) || value.startsWith("data:")) return value;
  const path = value.startsWith("/") ? value : "/" + value;
  // Demo pictures come back through this app's own /media/demo rewrite, so they
  // are addressed relatively and survive any change of host.
  if (path.startsWith("/media/demo")) return path;
  return API + path;
};

export const money = (value: unknown, currency = "USD") => {
  const n = Number(value || 0);
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `$${n.toFixed(2)}`;
  }
};

export const when = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};
