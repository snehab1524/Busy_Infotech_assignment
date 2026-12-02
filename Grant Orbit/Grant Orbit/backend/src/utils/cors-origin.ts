export function isAllowedCorsOrigin(
  origin: string | undefined,
  configuredOrigins: string,
  nodeEnv: string
): boolean {
  if (!origin) return true;
  const allowedOrigins = configuredOrigins.split(",").map(value => value.trim()).filter(Boolean);
  if (allowedOrigins.includes(origin)) return true;
  if (nodeEnv !== "development") return false;

  const localViteOrigin = /^http:\/\/(localhost|127\.0\.0\.1):(\d+)$/.exec(origin);
  if (!localViteOrigin) return false;
  const port = Number(localViteOrigin[2]);
  return port >= 5173 && port <= 5199;
}
