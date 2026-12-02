import argon2 from "argon2";
import { randomUUID } from "node:crypto";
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

describe("administrator management API", () => {
  const suffix = randomUUID();
  const password = "Admin-Integration-Password-2026!";
  const adminEmail = `admin-controls-${suffix}@example.invalid`;
  const officerEmail = `officer-controls-${suffix}@example.invalid`;
  const approveEmail = `reviewer-approve-${suffix}@example.invalid`;
  const rejectEmail = `reviewer-reject-${suffix}@example.invalid`;
  const sessionsEmail = `reviewer-sessions-${suffix}@example.invalid`;
  const resetEmail = `reviewer-reset-${suffix}@example.invalid`;
  let baseUrl: string;
  let server: Server | undefined;
  let userIds: string[] = [];
  let originalSettings: Record<string, unknown> | undefined;

  beforeAll(async () => {
    const [{ default: app }, { prisma }, { Role, AccessRequestStatus }] = await Promise.all([
      import("../app"),
      import("../config/db"),
      import("@prisma/client")
    ]);
    originalSettings = await prisma.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
    const passwordHash = await argon2.hash(password);
    const [admin, officer, approveRequest, rejectRequest, sessionsReviewer, resetReviewer] = await Promise.all([
      prisma.user.create({ data: { name: "Control Test Admin", email: adminEmail, passwordHash, role: Role.ADMIN } }),
      prisma.user.create({ data: { name: "Control Test Officer", email: officerEmail, passwordHash, role: Role.PROGRAM_OFFICER } }),
      prisma.user.create({ data: { name: "Approval Request", email: approveEmail, passwordHash, role: Role.REVIEWER, active: false, accessRequestStatus: AccessRequestStatus.PENDING, reviewerProfile: { create: {} } } }),
      prisma.user.create({ data: { name: "Rejected Request", email: rejectEmail, passwordHash, role: Role.REVIEWER, active: false, accessRequestStatus: AccessRequestStatus.PENDING, reviewerProfile: { create: {} } } }),
      prisma.user.create({ data: { name: "Session Revocation", email: sessionsEmail, passwordHash, role: Role.REVIEWER, reviewerProfile: { create: {} } } }),
      prisma.user.create({ data: { name: "Password Reset", email: resetEmail, passwordHash, role: Role.REVIEWER, reviewerProfile: { create: {} } } })
    ]);
    userIds = [admin.id, officer.id, approveRequest.id, rejectRequest.id, sessionsReviewer.id, resetReviewer.id];
    const listeningServer = app.listen(0, "127.0.0.1");
    server = listeningServer;
    await new Promise<void>(resolve => listeningServer.once("listening", resolve));
    const address = listeningServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  }, 30000);

  afterAll(async () => {
    const { prisma } = await import("../config/db");
    await prisma.$transaction(async tx => {
      if (originalSettings) {
        await tx.systemSettings.update({
          where: { id: 1 },
          data: {
            defaultReviewDueDays: originalSettings.defaultReviewDueDays as number,
            minimumSubmittedReviews: originalSettings.minimumSubmittedReviews as number,
            defaultReviewerWorkload: originalSettings.defaultReviewerWorkload as number,
            defaultCriterionMaxScore: originalSettings.defaultCriterionMaxScore as number,
            defaultCriterionWeight: originalSettings.defaultCriterionWeight as number,
            remindersEnabled: originalSettings.remindersEnabled as boolean,
            reminderLeadHours: originalSettings.reminderLeadHours as number,
            updatedById: null
          }
        });
      }
      if (userIds.length) {
        await tx.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
        await tx.refreshSession.deleteMany({ where: { userId: { in: userIds } } });
        await tx.notification.deleteMany({ where: { userId: { in: userIds } } });
        await tx.auditLog.deleteMany({
          where: {
            OR: [
              { actorId: { in: userIds } },
              { entityId: { in: userIds } }
            ]
          }
        });
        await tx.reviewerProfile.deleteMany({ where: { userId: { in: userIds } } });
        await tx.user.deleteMany({ where: { id: { in: userIds } } });
      }
    });
    if (server?.listening) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    await prisma.$disconnect();
  }, 30000);

  it("enforces admin boundaries and completes account, access, and system-control workflows", async () => {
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

    const adminLogin = await call("/auth/login", "POST", { email: adminEmail, password });
    const officerLogin = await call("/auth/login", "POST", { email: officerEmail, password });
    const sessionsLogin = await call("/auth/login", "POST", { email: sessionsEmail, password });
    const resetLogin = await call("/auth/login", "POST", { email: resetEmail, password });
    expect(adminLogin.status).toBe(200);
    expect(officerLogin.status).toBe(200);
    expect(sessionsLogin.status).toBe(200);
    expect(resetLogin.status).toBe(200);
    const adminToken = adminLogin.data.accessToken as string;
    const officerToken = officerLogin.data.accessToken as string;

    expect((await call("/admin/overview", "GET", undefined, adminToken)).status).toBe(200);
    const overview = await call("/admin/overview", "GET", undefined, adminToken);
    expect(overview.data).toHaveProperty("requestedThisMonth");
    expect(overview.data).toHaveProperty("activeConflicts");
    expect((await call("/admin/conflicts", "GET", undefined, adminToken)).status).toBe(200);
    expect((await call("/admin/settings", "GET", undefined, adminToken)).status).toBe(200);
    expect((await call("/admin/overview", "GET", undefined, officerToken)).status).toBe(403);
    expect((await call("/admin/conflicts", "GET", undefined, officerToken)).status).toBe(403);
    expect((await call("/admin/settings", "PATCH", { remindersEnabled: false }, officerToken)).status).toBe(403);
    expect((await call("/admin/users", "POST", {
      name: "Unauthorized Admin",
      email: `unauthorized-${suffix}@example.invalid`,
      password,
      role: "ADMIN"
    }, officerToken)).status).toBe(403);

    const reviewerDirectory = await call("/admin/users", "GET", undefined, officerToken);
    expect(reviewerDirectory.status).toBe(200);
    expect(reviewerDirectory.data.every((account: { role: string }) => account.role === "REVIEWER")).toBe(true);

    expect((await call(`/admin/users/${userIds[2]}/access-request`, "PATCH", { action: "APPROVE" }, adminToken)).status).toBe(200);
    expect((await call("/auth/login", "POST", { email: approveEmail, password })).status).toBe(200);
    expect((await call(`/admin/users/${userIds[3]}/access-request`, "PATCH", { action: "REJECT" }, adminToken)).status).toBe(400);
    expect((await call(`/admin/users/${userIds[3]}/access-request`, "PATCH", {
      action: "REJECT",
      reason: "Registration does not meet the eligibility policy."
    }, adminToken)).status).toBe(200);
    expect((await call("/auth/login", "POST", { email: rejectEmail, password })).status).toBe(403);

    expect((await call(`/admin/users/${userIds[0]}`, "PATCH", { active: false }, adminToken)).status).toBe(409);
    expect((await call(`/admin/users/${userIds[4]}/revoke-sessions`, "POST", undefined, adminToken)).data.revokedCount).toBeGreaterThan(0);
    expect((await call("/auth/me", "GET", undefined, sessionsLogin.data.accessToken)).status).toBe(401);

    const resetResult = await call(`/admin/users/${userIds[5]}/reset-password`, "POST", undefined, adminToken);
    expect(resetResult.status).toBe(201);
    expect(resetResult.data.emailSent).toBe(false);
    const resetToken = new URL(resetResult.data.resetUrl).searchParams.get("token");
    expect(resetToken).toBeTruthy();
    expect((await call("/auth/me", "GET", undefined, resetLogin.data.accessToken)).status).toBe(401);
    expect((await call("/auth/reset-password", "POST", {
      token: resetToken,
      password: "Reset-Integration-Password-2026!"
    })).status).toBe(204);
    expect((await call("/auth/login", "POST", {
      email: resetEmail,
      password: "Reset-Integration-Password-2026!"
    })).status).toBe(200);

    const settings = await call("/admin/settings", "GET", undefined, adminToken);
    const patchedSettings = await call("/admin/settings", "PATCH", {
      defaultReviewDueDays: settings.data.defaultReviewDueDays + 1,
      minimumSubmittedReviews: settings.data.minimumSubmittedReviews,
      defaultReviewerWorkload: settings.data.defaultReviewerWorkload,
      defaultCriterionMaxScore: settings.data.defaultCriterionMaxScore,
      defaultCriterionWeight: settings.data.defaultCriterionWeight,
      remindersEnabled: settings.data.remindersEnabled,
      reminderLeadHours: settings.data.reminderLeadHours
    }, adminToken);
    expect(patchedSettings.status).toBe(200);
    expect(patchedSettings.data.defaultReviewDueDays).toBe(settings.data.defaultReviewDueDays + 1);
    expect((await call("/reports/audit?page=1&pageSize=100", "GET", undefined, adminToken)).data.items.some((entry: { action: string }) => entry.action === "SYSTEM_SETTINGS_UPDATED")).toBe(true);
  }, 30000);
});
