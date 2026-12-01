import { Request, Response, NextFunction } from "express";
export function notFound(_req: Request, res: Response) { res.status(404).json({ error: "Route not found" }); }
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const message = err instanceof Error ? err.message : "Unexpected server error";
  console.error(err);
  res.status(400).json({ error: message });
}
