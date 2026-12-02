import argon2 from "argon2";
import { createHash, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

dotenv.config({ path: resolve(process.cwd(), "../.env") });

vi.mock("../config/env", async importOriginal => {
  const actual = await importOriginal<typeof import("../config/env")>();
  return { ...actual, smtpConfigured: false };
});

describe("authentication API integration", () => {
  const password = "Integration-Admin-2026!";
  const reviewerPassword = "Integration-Reviewer-2026!";
  const adminEmail = `integration-admin-${randomUUID()}@example.invalid`;
  const reviewerEmail = `integration-reviewer-${randomUUID()}@example.invalid`;
  const expiredEmail = `integration-expired-${randomUUID()}@example.invalid`;
  const revokedEmail = `integration-revoked-${randomUUID()}@example.invalid`;
  let baseUrl: string;
  let server: Server | undefined;
  let adminId: string | undefined;

  beforeAll(async () => {
    const [{ default: app }, { prisma }, { Role }] = await Promise.all([
      import("../app"),
      import("../config/db"),
      import("@prisma/client")
    ]);
    const admin = await prisma.user.create({
      data: {
        name: "Integration Admin",
        email: adminEmail,
        passwordHash: await argon2.hash(password),
        role: Role.ADMIN
      },
      select: { id: true }
    });
    adminId = admin.id;
    const listeningServer = app.listen(0, "127.0.0.1");
    server = listeningServer;
    await new Promise<void>(resolve => listeningServer.once("listening", resolve));
    const address = listeningServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  }, 30000);

  afterAll(async () => {
    const [{ prisma }] = await Promise.all([import("../config/db")]);
    if (adminId) {
      await prisma.$transaction(async tx => {
        const users = await tx.user.findMany({
          where: { email: { in: [adminEmail, reviewerEmail] } },
          select: { id: true }
        });
        const userIds = users.map(user => user.id);
        const invitations = await tx.accountInvitation.findMany({
          where: { invitedById: adminId },
          select: { id: true }
        });
        const invitationIds = invitations.map(invitation => invitation.id);
        await tx.accountInvitation.deleteMany({ where: { id: { in: invitationIds } } });
        await tx.reviewerProfile.deleteMany({ where: { userId: { in: userIds } } });
        await tx.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
        await tx.refreshSession.deleteMany({ where: { userId: { in: userIds } } });
        await tx.notification.deleteMany({ where: { userId: { in: userIds } } });
        await tx.auditLog.deleteMany({
          where: {
            OR: [
              { actorId: { in: userIds } },
              { entityId: { in: [...userIds, ...invitationIds] } }
            ]
          }
        });
        await tx.user.deleteMany({ where: { id: { in: userIds } } });
      });
    }
    if (server?.listening) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    await prisma.$disconnect();
  }, 30000);

  it("enforces invitation role, one-time use, expiry, revocation, and API authorization", async () => {
    const call = async (path: string, method = "GET", body?: unknown, token?: string) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      const text = await response.text();
      return { status: response.status, data: text ? JSON.parse(text) : null };
    };
    const login = await call("/auth/login", "POST", { email: adminEmail, password });
    expect(login.status).toBe(200);
    const adminToken = login.data.accessToken as string;

    const created = await call("/auth/invitations", "POST", { email: reviewerEmail, role: "REVIEWER" }, adminToken);
    expect(created.status).toBe(201);
    const reviewerToken = new URL(created.data.invitationUrl).searchParams.get("token") as string;
    const accepted = await call("/auth/accept-invitation", "POST", {
      token: reviewerToken,
      name: "Integration Reviewer",
      password: reviewerPassword,
      role: "ADMIN"
    });
    expect(accepted.status).toBe(201);
    expect(accepted.data.user.role).toBe("REVIEWER");
    expect((await call("/auth/accept-invitation", "POST", {
      token: reviewerToken,
      name: "Second Attempt",
      password: reviewerPassword
    })).status).toBe(400);

    const reviewerLogin = await call("/auth/login", "POST", { email: reviewerEmail, password: reviewerPassword });
    expect(reviewerLogin.status).toBe(200);
    expect((await call("/admin/users", "GET", undefined, reviewerLogin.data.accessToken)).status).toBe(403);

    const expired = await call("/auth/invitations", "POST", { email: expiredEmail, role: "REVIEWER" }, adminToken);
    expect(expired.status).toBe(201);
    const expiredToken = new URL(expired.data.invitationUrl).searchParams.get("token") as string;
    const [{ prisma }] = await Promise.all([import("../config/db")]);
    const tokenHash = createHash("sha256").update(expiredToken).digest("hex");
    await prisma.accountInvitation.update({
      where: { tokenHash },
      data: { expiresAt: new Date(Date.now() - 1000) }
    });
    expect((await call(`/auth/invitations/validate?token=${encodeURIComponent(expiredToken)}`)).status).toBe(400);
    expect((await call("/auth/accept-invitation", "POST", {
      token: expiredToken,
      name: "Expired Reviewer",
      password: reviewerPassword
    })).status).toBe(400);

    const revoked = await call("/auth/invitations", "POST", { email: revokedEmail, role: "REVIEWER" }, adminToken);
    expect(revoked.status).toBe(201);
    const revokedToken = new URL(revoked.data.invitationUrl).searchParams.get("token") as string;
    const revokedHash = createHash("sha256").update(revokedToken).digest("hex");
    const invitation = await prisma.accountInvitation.findUnique({ where: { tokenHash: revokedHash }, select: { id: true } });
    expect(invitation).not.toBeNull();
    expect((await call(`/admin/invitations/${invitation!.id}`, "DELETE", undefined, adminToken)).status).toBe(204);
    expect((await call(`/auth/invitations/validate?token=${encodeURIComponent(revokedToken)}`)).status).toBe(400);
  }, 30000);
});
