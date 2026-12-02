import { Router } from "express";
import { z } from "zod";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import { NotificationType, Role } from "@prisma/client";
import { prisma } from "../config/db";
import { env, smtpConfigured } from "../config/env";
import { allowRoles, authenticate } from "../middleware/auth";
import { HttpError } from "../utils/http-error";
import { sendEmail } from "../utils/mailer";

const router = Router();
const credentials = z.object({
  email: z.string().email().transform(value => value.toLowerCase()),
  password: z.string().min(8)
});
const registration = z.object({
  name: z.string().trim().min(2).max(200),
  email: z.string().trim().email().max(320).transform(value => value.toLowerCase()),
  password: z.string().min(12).max(200)
});
const authenticationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Try again later." }
});
const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many signup requests. Try again later." }
});
const invitationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many invitation requests. Try again later." }
});
const recoveryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many recovery requests. Try again later." }
});
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const newToken = () => crypto.randomBytes(32).toString("base64url");
const invitationUrl = (token: string) => {
  const url = new URL("/accept-invitation", env.PUBLIC_APP_URL);
  url.searchParams.set("token", token);
  return url.toString();
};
const passwordResetUrl = (token: string) => {
  const url = new URL("/reset-password", env.PUBLIC_APP_URL);
  url.searchParams.set("token", token);
  return url.toString();
};
function accessToken(user: { id: string; email: string; role: Role; authVersion: number }) {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role, version: user.authVersion }, env.JWT_ACCESS_SECRET, { expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions["expiresIn"] });
}
router.post("/register", registrationLimiter, async (req, res) => {
  const input = registration.parse(req.body);
  const passwordHash = await argon2.hash(input.password);
  await prisma.$transaction(async tx => {
    const admins = await tx.user.findMany({
      where: { role: Role.ADMIN, active: true },
      select: { id: true }
    });
    if (!admins.length) throw new HttpError(503, "Signup is unavailable because no active administrator can approve requests");
    const settings = await tx.systemSettings.findUniqueOrThrow({ where: { id: 1 } });

    const user = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: Role.REVIEWER,
        active: false,
        accessRequestStatus: "PENDING",
        reviewerProfile: { create: { maxWorkload: settings.defaultReviewerWorkload } }
      },
      select: { id: true }
    });
    await tx.auditLog.create({
      data: { action: "ACCOUNT_ACCESS_REQUESTED", entityType: "User", entityId: user.id, metadata: { role: Role.REVIEWER }, ipAddress: req.ip }
    });
    await tx.notification.createMany({
      data: admins.map(admin => ({
        userId: admin.id,
        type: "SYSTEM",
        message: `New reviewer signup request: ${input.email}`
      }))
    });
  });
  res.status(202).json({ message: "Signup request submitted. An administrator must approve the account before sign-in." });
});
router.post("/invitations", authenticate, allowRoles("ADMIN", "PROGRAM_OFFICER"), invitationLimiter, async (req, res) => {
  const input = z.object({
    email: z.string().trim().email().max(320).transform(value => value.toLowerCase()),
    role: z.nativeEnum(Role)
  }).parse(req.body);
  if (req.user!.role !== Role.ADMIN && input.role !== Role.REVIEWER) {
    throw new HttpError(403, "Program Officers may invite Reviewers only");
  }
  if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw new HttpError(409, "An account with this email already exists");
  }

  const token = newToken();
  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const invitation = await prisma.$transaction(async tx => {
    const now = new Date();
    await tx.accountInvitation.updateMany({
      where: { email: input.email, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now }
    });
    const created = await tx.accountInvitation.create({
      data: {
        email: input.email,
        role: input.role,
        tokenHash: hashToken(token),
        expiresAt,
        invitedById: req.user!.id
      },
      select: { id: true, email: true, role: true, expiresAt: true }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "INVITATION_CREATED", entityType: "AccountInvitation", entityId: created.id, metadata: { email: created.email, role: created.role }, ipAddress: req.ip }
    });
    return created;
  });
  const link = invitationUrl(token);
  if (smtpConfigured) {
    try {
      await sendEmail({
        to: invitation.email,
        subject: "Invitation to Grant Review",
        text: `You have been invited to Grant Review as ${invitation.role.replaceAll("_", " ")}. Complete setup before ${expiresAt.toISOString()}:\n\n${link}\n\nIf you did not expect this invitation, you can ignore this email.`
      });
    } catch (error) {
      await prisma.accountInvitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
      throw error;
    }
  }
  res.status(201).json({
    ...invitation,
    ...(smtpConfigured ? {} : { invitationUrl: link }),
    emailSent: smtpConfigured
  });
});
router.get("/invitations/validate", async (req, res) => {
  const token = z.string().min(32).max(128).parse(req.query.token);
  const invitation = await prisma.accountInvitation.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) {
    throw new HttpError(400, "Invitation link is invalid or expired");
  }
  res.json({ email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt });
});
router.post("/accept-invitation", async (req, res) => {
  const input = z.object({
    token: z.string().min(32).max(128),
    name: z.string().trim().min(2).max(200),
    password: z.string().min(12).max(200)
  }).parse(req.body);
  const tokenHash = hashToken(input.token);
  const invitation = await prisma.accountInvitation.findUnique({ where: { tokenHash } });
  if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) {
    throw new HttpError(400, "Invitation link is invalid or expired");
  }
  if (await prisma.user.findUnique({ where: { email: invitation.email }, select: { id: true } })) {
    throw new HttpError(409, "An account with this email already exists");
  }
  const passwordHash = await argon2.hash(input.password);
  const user = await prisma.$transaction(async tx => {
    const now = new Date();
    const claimed = await tx.accountInvitation.updateMany({
      where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      data: { acceptedAt: now }
    });
    if (!claimed.count) throw new HttpError(400, "Invitation link is invalid or expired");
    const settings = await tx.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
    const created = await tx.user.create({
      data: {
        name: input.name,
        email: invitation.email,
        passwordHash,
        role: invitation.role,
        active: true,
        ...(invitation.role === Role.REVIEWER ? {
          reviewerProfile: { create: { maxWorkload: settings.defaultReviewerWorkload } }
        } : {})
      },
      select: { id: true, name: true, email: true, role: true }
    });
    await tx.auditLog.create({
      data: { actorId: invitation.invitedById, action: "INVITATION_ACCEPTED", entityType: "User", entityId: created.id, metadata: { role: created.role } }
    });
    await tx.notification.create({
      data: { userId: invitation.invitedById, type: NotificationType.SYSTEM, message: `${created.email} accepted a ${created.role.replaceAll("_", " ")} invitation.` }
    });
    return created;
  });
  res.status(201).json({ message: "Invitation accepted. You can now sign in.", user });
});
router.post("/forgot-password", recoveryLimiter, async (req, res) => {
  const { email } = z.object({ email: z.string().trim().email().max(320).transform(value => value.toLowerCase()) }).parse(req.body);
  if (!smtpConfigured) throw new HttpError(503, "Password recovery email is not configured");
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, active: true } });
  if (user?.active) {
    const token = newToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await prisma.$transaction(async tx => {
      const now = new Date();
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now }
      });
      await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt } });
    });
    try {
      await sendEmail({
        to: user.email,
        subject: "Reset your Grant Review password",
        text: `A password reset was requested for your account. This link expires in one hour:\n\n${passwordResetUrl(token)}\n\nIf you did not request this, you can ignore this email.`
      });
    } catch (error) {
      await prisma.passwordResetToken.updateMany({ where: { tokenHash, usedAt: null }, data: { usedAt: new Date() } });
      console.error("Password reset email delivery failed", error);
    }
  }
  res.status(202).json({ message: "If an active account matches that email, password reset instructions will be sent." });
});
router.post("/reset-password", recoveryLimiter, async (req, res) => {
  const input = z.object({
    token: z.string().min(32).max(128),
    password: z.string().min(12).max(200)
  }).parse(req.body);
  const tokenHash = hashToken(input.token);
  const reset = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  if (!reset || reset.usedAt || reset.expiresAt <= new Date()) throw new HttpError(400, "Password reset link is invalid or expired");
  const passwordHash = await argon2.hash(input.password);
  await prisma.$transaction(async tx => {
    const now = new Date();
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: reset.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now }
    });
    if (!claimed.count) throw new HttpError(400, "Password reset link is invalid or expired");
    await tx.user.update({ where: { id: reset.userId, active: true }, data: { passwordHash, authVersion: { increment: 1 } } });
    await tx.passwordResetToken.updateMany({
      where: { userId: reset.userId, usedAt: null },
      data: { usedAt: now }
    });
    await tx.refreshSession.updateMany({
      where: { userId: reset.userId, revokedAt: null },
      data: { revokedAt: now }
    });
    await tx.auditLog.create({
      data: { action: "PASSWORD_RESET", entityType: "User", entityId: reset.userId }
    });
  });
  res.status(204).send();
});
router.post("/login", authenticationLimiter, async (req, res) => {
  const input = credentials.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !(await argon2.verify(user.passwordHash, input.password))) return res.status(401).json({ error: "Invalid email or password" });
  if (!user.active) return res.status(403).json({ error: "This account is awaiting administrator approval or has been deactivated" });
  const refresh = crypto.randomBytes(48).toString("hex");
  await prisma.refreshSession.create({ data: { userId: user.id, tokenHash: hashToken(refresh), expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 86400000) } });
  res.json({ accessToken: accessToken(user), refreshToken: refresh, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});
router.post("/refresh", authenticationLimiter, async (req, res) => {
  const token = z.string().min(20).parse(req.body.refreshToken);
  const session = await prisma.refreshSession.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!session || session.revokedAt || session.expiresAt < new Date() || !session.user.active) return res.status(401).json({ error: "Refresh session expired" });
  const next = crypto.randomBytes(48).toString("hex");
  await prisma.$transaction(async tx => {
    const now = new Date();
    const rotated = await tx.refreshSession.updateMany({
      where: { id: session.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now }
    });
    if (!rotated.count) throw new HttpError(401, "Refresh session expired or already used");
    await tx.refreshSession.create({
      data: { userId: session.userId, tokenHash: hashToken(next), expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 86400000) }
    });
  });
  res.json({ accessToken: accessToken(session.user), refreshToken: next });
});
router.post("/change-password", authenticate, async (req, res) => {
  const input = z.object({
    currentPassword: z.string().min(8),
    newPassword: z.string().min(12).max(200)
  }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user || !user.active || !(await argon2.verify(user.passwordHash, input.currentPassword))) {
    throw new HttpError(400, "Current password is incorrect");
  }
  const passwordHash = await argon2.hash(input.newPassword);
  await prisma.$transaction(async tx => {
    const now = new Date();
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, authVersion: { increment: 1 } } });
    await tx.refreshSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "PASSWORD_CHANGED", entityType: "User", entityId: user.id, ipAddress: req.ip } });
  });
  res.status(204).send();
});
router.post("/logout", async (req, res) => {
  const token = z.string().min(20).safeParse(req.body.refreshToken);
  if (token.success) await prisma.refreshSession.updateMany({ where: { tokenHash: hashToken(token.data), revokedAt: null }, data: { revokedAt: new Date() } });
  res.status(204).send();
});
router.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { id: true, name: true, email: true, role: true } });
  if (!user) throw new HttpError(401, "Account no longer exists");
  res.json(user);
});
export default router;
