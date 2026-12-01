const API = import.meta.env.VITE_API_URL || "http://localhost:4000/api/v1";
let accessToken = localStorage.getItem("accessToken") || "";
export function setToken(token: string) { accessToken = token; if (token) localStorage.setItem("accessToken", token); else localStorage.removeItem("accessToken"); }
export function getToken() { return accessToken; }
export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...(options.headers || {}) }
  });
  if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || `Request failed (${response.status})`); }
  if (response.status === 204) return undefined as T;
  return response.json();
}
