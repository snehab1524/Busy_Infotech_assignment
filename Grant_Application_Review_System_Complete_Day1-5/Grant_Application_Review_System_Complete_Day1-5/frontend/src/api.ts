export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:4000/api/v1";
let accessToken = localStorage.getItem("accessToken") || "";
export function setToken(token: string) { accessToken = token; if (token) localStorage.setItem("accessToken", token); else localStorage.removeItem("accessToken"); }
export function getToken() { return accessToken; }
let refreshRequest: Promise<boolean> | undefined;

async function send(path: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  });
}

async function refreshAccessToken(): Promise<boolean> {
  if (refreshRequest) return refreshRequest;
  const refreshToken = localStorage.getItem("refreshToken");
  if (!refreshToken) return false;
  refreshRequest = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken })
      });
      if (!response.ok) {
        setToken("");
        localStorage.removeItem("refreshToken");
        return false;
      }
      const result = await response.json() as { accessToken: string; refreshToken: string };
      setToken(result.accessToken);
      localStorage.setItem("refreshToken", result.refreshToken);
      return true;
    } finally {
      refreshRequest = undefined;
    }
  })();
  return refreshRequest;
}

async function authenticatedFetch(path: string, options: RequestInit): Promise<Response> {
  let response = await send(path, options);
  if (response.status === 401 && !["/auth/login", "/auth/refresh", "/auth/logout"].includes(path)) {
    if (await refreshAccessToken()) response = await send(path, options);
  }
  return response;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await authenticatedFetch(path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function apiBlob(path: string): Promise<Blob> {
  const response = await authenticatedFetch(path, {});
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  return response.blob();
}
