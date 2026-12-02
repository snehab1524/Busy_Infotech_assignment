import argon2 from "argon2";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REQUIRED_REVIEW_CRITERIA } from "../utils/review-criteria";

dotenv.config({ path: resolve(process.cwd(), "../.env") });

describe("review and decision API integration", () => {
  const suffix = randomUUID();
  const adminEmail = `review-flow-admin-${suffix}@example.invalid`;
  const officerEmail = `review-flow-officer-${suffix}@example.invalid`;
  const conflictedEmail = `review-flow-conflicted-${suffix}@example.invalid`;
  const replacementEmail = `review-flow-replacement-${suffix}@example.invalid`;
  const secondReviewerEmail = `review-flow-second-${suffix}@example.invalid`;
  const thirdReviewerEmail = `review-flow-third-${suffix}@example.invalid`;
  const pendingReviewerEmail = `review-flow-pending-${suffix}@example.invalid`;
  const password = "Review-Flow-Integration-2026!";
  let baseUrl: string;
  let server: Server | undefined;
  let userIds: string[] = [];
  let fundingRoundId: string | undefined;
  let applicationId: string | undefined;
  let initialAssignmentId: string | undefined;
  let criterionIds: Record<string, string> = {};

  beforeAll(async () => {
    const [{ default: app }, { prisma }, { Role, ProgramStatus, ApplicationStatus, AssignmentStatus }] = await Promise.all([
      import("../app"),
      import("../config/db"),
      import("@prisma/client")
    ]);
    const passwordHash = await argon2.hash(password);
    const [admin, officer, conflictedReviewer, replacementReviewer, secondReviewer, thirdReviewer, pendingReviewer] = await Promise.all([
      prisma.user.create({ data: { name: "Review Flow Admin", email: adminEmail, passwordHash, role: Role.ADMIN } }),
      prisma.user.create({ data: { name: "Review Flow Officer", email: officerEmail, passwordHash, role: Role.PROGRAM_OFFICER } }),
      prisma.user.create({ data: { name: "Conflicted Reviewer", email: conflictedEmail, passwordHash, role: Role.REVIEWER, reviewerProfile: { create: {} } } }),
      prisma.user.create({ data: { name: "Replacement Reviewer", email: replacementEmail, passwordHash, role: Role.REVIEWER, reviewerProfile: { create: {} } } }),
      prisma.user.create({ data: { name: "Second Reviewer", email: secondReviewerEmail, passwordHash, role: Role.REVIEWER, reviewerProfile: { create: {} } } }),
      prisma.user.create({ data: { name: "Third Reviewer", email: thirdReviewerEmail, passwordHash, role: Role.REVIEWER, reviewerProfile: { create: {} } } }),
      prisma.user.create({ data: { name: "Pending Reviewer", email: pendingReviewerEmail, passwordHash, role: Role.REVIEWER, reviewerProfile: { create: {} } } })
    ]);
    userIds = [admin.id, officer.id, conflictedReviewer.id, replacementReviewer.id, secondReviewer.id, thirdReviewer.id, pendingReviewer.id];
    const round = await prisma.fundingRound.create({
      data: {
        name: `Review flow ${suffix}`,
        opensAt: new Date(Date.now() - 86400000),
        closesAt: new Date(Date.now() + 30 * 86400000),
        budget: 10000,
        status: ProgramStatus.ACTIVE
      }
    });
    fundingRoundId = round.id;
    for (const criterion of REQUIRED_REVIEW_CRITERIA) {
      const created = await prisma.reviewCriterion.create({ data: { ...criterion, fundingRoundId: round.id } });
      criterionIds[criterion.name] = created.id;
    }
    const application = await prisma.application.create({
      data: {
        referenceCode: `RF-${suffix.slice(0, 12)}`,
        title: "Replacement reviewer decision flow",
        organization: "Integration Test Organization",
        summary: "A temporary record used to verify conflict replacement and decision eligibility.",
        requestedAmount: 1000,
        applicantId: admin.id,
        fundingRoundId: round.id,
        status: ApplicationStatus.UNDER_REVIEW
      }
    });
    applicationId = application.id;
    const initialAssignment = await prisma.reviewAssignment.create({
      data: {
        applicationId: application.id,
        reviewerId: conflictedReviewer.id,
        status: AssignmentStatus.ACCEPTED
      }
    });
    initialAssignmentId = initialAssignment.id;
    const listeningServer = app.listen(0, "127.0.0.1");
    server = listeningServer;
    await new Promise<void>(resolve => listeningServer.once("listening", resolve));
    const address = listeningServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  }, 30000);

  afterAll(async () => {
    const { prisma } = await import("../config/db");
    await prisma.$transaction(async tx => {
      if (applicationId) {
        await tx.auditLog.deleteMany({ where: { entityId: applicationId } });
        await tx.application.deleteMany({ where: { id: applicationId } });
      }
      if (fundingRoundId) await tx.fundingRound.deleteMany({ where: { id: fundingRoundId } });
      if (userIds.length) {
        await tx.refreshSession.deleteMany({ where: { userId: { in: userIds } } });
        await tx.reviewerProfile.deleteMany({ where: { userId: { in: userIds } } });
        await tx.notification.deleteMany({ where: { userId: { in: userIds } } });
        await tx.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
        await tx.user.deleteMany({ where: { id: { in: userIds } } });
      }
    });
    if (server?.listening) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    await prisma.$disconnect();
  }, 30000);

  it("allows a replacement reviewer to complete a conflicted application and enables its decision", async () => {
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
    const [adminLogin, officerLogin, conflictedLogin, replacementLogin, secondLogin, thirdLogin, pendingLogin] = await Promise.all([
      call("/auth/login", "POST", { email: adminEmail, password }),
      call("/auth/login", "POST", { email: officerEmail, password }),
      call("/auth/login", "POST", { email: conflictedEmail, password }),
      call("/auth/login", "POST", { email: replacementEmail, password }),
      call("/auth/login", "POST", { email: secondReviewerEmail, password }),
      call("/auth/login", "POST", { email: thirdReviewerEmail, password }),
      call("/auth/login", "POST", { email: pendingReviewerEmail, password })
    ]);
    expect(adminLogin.status).toBe(200);
    expect(conflictedLogin.status).toBe(200);
    expect(replacementLogin.status).toBe(200);

    expect((await call(`/reviews/assignments/${initialAssignmentId}/draft`, "PUT", {
      scores: [{ criterionId: criterionIds.Impact, score: 5, comments: "Strong community impact." }]
    }, conflictedLogin.data.accessToken)).status).toBe(200);
    const declaredConflict = await call("/reviews/conflicts", "POST", {
      applicationId,
      reason: "I have a close family relationship with the applicant."
    }, conflictedLogin.data.accessToken);
    expect(declaredConflict.status).toBe(201);
    expect((await call("/reviews/assignments", "POST", {
      applicationId,
      reviewerId: userIds[2]
    }, adminLogin.data.accessToken)).status).toBe(409);
    expect((await call(`/reviews/conflicts/${declaredConflict.data.id}/resolve`, "PATCH", {
      resolutionNotes: "Attempted administrator override."
    }, adminLogin.data.accessToken)).status).toBe(403);
    const conflictMonitor = await call("/admin/conflicts?active=true", "GET", undefined, adminLogin.data.accessToken);
    expect(conflictMonitor.status).toBe(200);
    expect(conflictMonitor.data.items[0].assignedDespiteActiveConflict).toBe(false);
    expect(conflictMonitor.data.items[0].assignmentStatus).toBe("DECLINED");

    const assignment = await call("/reviews/assignments", "POST", { applicationId, reviewerId: userIds[3] }, adminLogin.data.accessToken);
    expect(assignment.status).toBe(201);
    expect(assignment.data.dueAt).toBeTruthy();
    const assignmentId = assignment.data.id as string;
    const additionalReviewers = [
      { id: userIds[3], token: replacementLogin.data.accessToken as string },
      { id: userIds[4], token: secondLogin.data.accessToken as string },
      { id: userIds[5], token: thirdLogin.data.accessToken as string }
    ];
    const { prisma } = await import("../config/db");
    for (const [index, reviewer] of additionalReviewers.entries()) {
      const currentAssignmentId = index === 0
        ? assignmentId
        : (await call("/reviews/assignments", "POST", { applicationId, reviewerId: reviewer.id }, adminLogin.data.accessToken)).data.id as string;
      expect((await call(`/reviews/assignments/${currentAssignmentId}/accept`, "POST", {}, reviewer.token)).status).toBe(400);
      expect((await call(`/reviews/assignments/${currentAssignmentId}/accept`, "POST", { noConflict: true }, reviewer.token)).status).toBe(200);
      const reviewBody = {
        scores: [
          { criterionId: criterionIds.Impact, score: 4, comments: "The proposal delivers meaningful community impact." },
          { criterionId: criterionIds.Feasibility, score: 5, comments: "The schedule and delivery approach are realistic." },
          { criterionId: criterionIds["Budget Justification"], score: 3, comments: "Several budget items need more detail." }
        ]
      };
      if (index === 0) {
        expect((await call(`/reviews/assignments/${currentAssignmentId}/submit`, "POST", {
          scores: [{ criterionId: criterionIds.Impact, score: 4 }]
        }, reviewer.token)).status).toBe(400);
        expect((await call(`/reviews/assignments/${currentAssignmentId}/draft`, "PUT", {
          scores: [{ criterionId: criterionIds.Feasibility, score: 6, comments: "Outside the allowed range." }]
        }, reviewer.token)).status).toBe(400);
      }
      const submitted = await call(`/reviews/assignments/${currentAssignmentId}/submit`, "POST", reviewBody, reviewer.token);
      expect(submitted.status).toBe(201);
      expect(submitted.data.score).toBe(80);
      expect((await call(`/reviews/assignments/${currentAssignmentId}/draft`, "PUT", reviewBody, reviewer.token)).status).toBe(409);
      const currentApplication = await prisma.application.findUnique({ where: { id: applicationId }, select: { status: true } });
      expect(currentApplication?.status).toBe("UNDER_REVIEW");
      if (index === 1) {
        expect((await call(`/reviews/applications/${applicationId}/decision`, "POST", {
          decision: "APPROVED",
          rationale: "Only two completed reviews should not authorize this decision."
        }, adminLogin.data.accessToken)).status).toBe(409);
      }
    }

    const pendingAssignment = await call("/reviews/assignments", "POST", {
      applicationId,
      reviewerId: userIds[6]
    }, adminLogin.data.accessToken);
    expect(pendingAssignment.status).toBe(201);
    const declined = await call(`/reviews/assignments/${pendingAssignment.data.id}/decline`, "POST", {
      reason: "I am unavailable during the review period."
    }, pendingLogin.data.accessToken);
    expect(declined.status).toBe(200);
    expect(declined.data.declineReason).toBe("I am unavailable during the review period.");
    const officerNotifications = await call("/notifications", "GET", undefined, officerLogin.data.accessToken);
    expect(officerNotifications.status).toBe(200);
    expect(officerNotifications.data.some((notification: { message: string }) => notification.message.includes("declined the assignment"))).toBe(true);
    const decision = await call(`/reviews/applications/${applicationId}/decision`, "POST", {
      decision: "APPROVED",
      rationale: "The completed independent review supports funding this application."
    }, adminLogin.data.accessToken);
    expect(decision.status).toBe(200);
    expect(decision.data.decision.decision).toBe("APPROVED");
    const decidedApplication = await prisma.application.findUnique({ where: { id: applicationId }, select: { status: true } });
    expect(decidedApplication?.status).toBe("DECIDED");

    const individualReport = await call(`/reports/individual/${applicationId}`, "GET", undefined, adminLogin.data.accessToken);
    expect(individualReport.status).toBe(200);
    expect(individualReport.data.reviewCount).toBe(3);
    expect(individualReport.data.averageScore).toBe(80);

    const csvResponse = await fetch(`${baseUrl}/reports/applications.csv`, {
      headers: { Authorization: `Bearer ${adminLogin.data.accessToken}` }
    });
    expect(csvResponse.status).toBe(200);
    const csvLines = (await csvResponse.text()).split(/\r?\n/);
    const applicationLines = csvLines.filter(line => line.includes("Replacement reviewer decision flow"));
    expect(applicationLines.length).toBeGreaterThan(0);
    expect(applicationLines.join("\n")).not.toContain("\"99\"");
  }, 30000);
});
