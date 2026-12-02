import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { Role } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../config/db";

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return res.status(401).json({ error: "Authentication required" });
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
  } catch { return res.status(401).json({ error: "Invalid or expired access token" }); }
  if (typeof payload.sub !== "string" || typeof payload.version !== "number") {
    return res.status(401).json({ error: "Invalid or expired access token" });
  }
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, role: true, active: true, authVersion: true }
  });
  if (!user?.active || payload.version !== user.authVersion) {
    return res.status(401).json({ error: "Invalid or expired access token" });
  }
  req.user = { id: user.id, role: user.role, email: user.email };
  next();
}
export const allowRoles = (...roles: Role[]) => (req: Request, res: Response, next: NextFunction) => {
  if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: "Insufficient permissions" });
  next();
};
