import { Router } from "express";
import { z } from "zod";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { prisma } from "../config/db";
import { env } from "../config/env";
import { authenticate } from "../middleware/auth";

const router = Router();
const credentials = z.object({ email: z.string().email(), password: z.string().min(8) });
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
function accessToken(user: { id: string; email: string; role: any }) {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role }, env.JWT_ACCESS_SECRET, { expiresIn: env.ACCESS_TOKEN_TTL as any });
}
router.post("/login", async (req, res) => {
  const input = credentials.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !user.active || !(await argon2.verify(user.passwordHash, input.password))) return res.status(401).json({ error: "Invalid email or password" });
  const refresh = crypto.randomBytes(48).toString("hex");
  await prisma.refreshSession.create({ data: { userId: user.id, tokenHash: hashToken(refresh), expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 86400000) } });
  res.json({ accessToken: accessToken(user), refreshToken: refresh, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});
router.post("/refresh", async (req, res) => {
  const token = z.string().min(20).parse(req.body.refreshToken);
  const session = await prisma.refreshSession.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!session || session.revokedAt || session.expiresAt < new Date() || !session.user.active) return res.status(401).json({ error: "Refresh session expired" });
  const next = crypto.randomBytes(48).toString("hex");
  await prisma.$transaction([
    prisma.refreshSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } }),
    prisma.refreshSession.create({ data: { userId: session.userId, tokenHash: hashToken(next), expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 86400000) } })
  ]);
  res.json({ accessToken: accessToken(session.user), refreshToken: next });
});
router.post("/logout", async (req, res) => {
  const token = z.string().min(20).safeParse(req.body.refreshToken);
  if (token.success) await prisma.refreshSession.updateMany({ where: { tokenHash: hashToken(token.data), revokedAt: null }, data: { revokedAt: new Date() } });
  res.status(204).send();
});
router.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { id: true, name: true, email: true, role: true } });
  res.json(user);
});
export default router;
