import { describe, expect, it } from "vitest";
import { isAllowedCorsOrigin } from "./cors-origin";

describe("CORS origin policy", () => {
  it("allows the configured origin in every environment", () => {
    expect(isAllowedCorsOrigin("https://grants.example.com", "https://grants.example.com", "production")).toBe(true);
  });

  it("supports Vite's fallback localhost ports in development", () => {
    expect(isAllowedCorsOrigin("http://localhost:5174", "http://localhost:5173", "development")).toBe(true);
    expect(isAllowedCorsOrigin("http://127.0.0.1:5199", "http://localhost:5173", "development")).toBe(true);
  });

  it("rejects unconfigured origins outside the local Vite development ports", () => {
    expect(isAllowedCorsOrigin("http://localhost:5174", "http://localhost:5173", "production")).toBe(false);
    expect(isAllowedCorsOrigin("https://attacker.example", "http://localhost:5173", "development")).toBe(false);
    expect(isAllowedCorsOrigin("http://localhost:5200", "http://localhost:5173", "development")).toBe(false);
  });

  it("supports multiple explicitly configured origins", () => {
    expect(isAllowedCorsOrigin("https://admin.example.com", "https://app.example.com,https://admin.example.com", "production")).toBe(true);
  });
});
