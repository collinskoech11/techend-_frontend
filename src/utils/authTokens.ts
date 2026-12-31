import Cookies from "js-cookie";
import { getResolvedBackendUrl } from "@/utils/backendConfig";

const ACCESS_STORAGE_KEY = "sj_shop_access";
const REFRESH_STORAGE_KEY = "sj_shop_refresh";
const COOKIE_EXPIRY_DAYS = 90;

export function getAuthCookieOptions(): Cookies.CookieAttributes {
  return {
    expires: COOKIE_EXPIRY_DAYS,
    secure:
      typeof window !== "undefined" && window.location.protocol === "https:",
    sameSite: "Lax",
  };
}

function safeLocalGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
}

function safeLocalRemove(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function getShopAccessToken(): string | null {
  const fromCookie = Cookies.get("access");
  if (fromCookie) return fromCookie;
  const fromLocal = safeLocalGet(ACCESS_STORAGE_KEY);
  if (fromLocal) {
    try {
      Cookies.set("access", fromLocal, getAuthCookieOptions());
    } catch {
      // Ignore cookie errors
    }
    return fromLocal;
  }
  return null;
}

export function getShopRefreshToken(): string | null {
  const fromCookie = Cookies.get("refresh");
  if (fromCookie) return fromCookie;
  const fromLocal = safeLocalGet(REFRESH_STORAGE_KEY);
  if (fromLocal) {
    try {
      Cookies.set("refresh", fromLocal, getAuthCookieOptions());
    } catch {
      // Ignore cookie errors
    }
    return fromLocal;
  }
  return null;
}

export function saveShopAuthTokens(access: string, refresh?: string): void {
  const opts = getAuthCookieOptions();
  if (access) {
    Cookies.set("access", access, opts);
    safeLocalSet(ACCESS_STORAGE_KEY, access);
  }
  if (refresh) {
    Cookies.set("refresh", refresh, opts);
    safeLocalSet(REFRESH_STORAGE_KEY, refresh);
  }
}

export function saveShopAuthSession({
  access,
  refresh,
  user,
}: {
  access: string;
  refresh?: string;
  user?: any;
}): void {
  const opts = getAuthCookieOptions();
  saveShopAuthTokens(access, refresh);
  if (user?.username) {
    Cookies.set("username", user.username, opts);
  }
  if (user) {
    Cookies.set("user", JSON.stringify(user), opts);
  }
}

export function clearShopAuthSession(): void {
  Cookies.remove("access");
  Cookies.remove("refresh");
  Cookies.remove("username");
  Cookies.remove("user");
  safeLocalRemove(ACCESS_STORAGE_KEY);
  safeLocalRemove(REFRESH_STORAGE_KEY);
}

export function isJwtExpiredOrExpiringSoon(
  token: string | null | undefined,
  bufferSeconds = 300
): boolean {
  if (!token) return true;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      "="
    );
    const decoded =
      typeof window !== "undefined" && typeof window.atob === "function"
        ? window.atob(padded)
        : Buffer.from(padded, "base64").toString("utf-8");
    const payload = JSON.parse(decoded);
    if (typeof payload?.exp !== "number") return false;
    return payload.exp * 1000 <= Date.now() + bufferSeconds * 1000;
  } catch {
    return true;
  }
}

export type ShopRefreshResult =
  | { status: "ok"; access: string; refresh?: string }
  | { status: "invalid" }
  | { status: "network_error" };

let inFlightShopRefresh: Promise<ShopRefreshResult> | null = null;

export async function refreshShopAuthTokens(): Promise<ShopRefreshResult> {
  if (inFlightShopRefresh) {
    return inFlightShopRefresh;
  }

  const refreshToken = getShopRefreshToken();
  if (!refreshToken) {
    return { status: "invalid" };
  }

  inFlightShopRefresh = (async (): Promise<ShopRefreshResult> => {
    try {
      const baseUrl = getResolvedBackendUrl().replace(/\/?$/, "/");
      const response = await fetch(`${baseUrl}users/api/token/refresh/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data?.access) {
          saveShopAuthTokens(data.access, data.refresh);
          return {
            status: "ok",
            access: data.access,
            refresh: data.refresh,
          };
        }
        return { status: "network_error" };
      }

      if (response.status === 400 || response.status === 401) {
        clearShopAuthSession();
        return { status: "invalid" };
      }

      return { status: "network_error" };
    } catch {
      return { status: "network_error" };
    } finally {
      inFlightShopRefresh = null;
    }
  })();

  return inFlightShopRefresh;
}
