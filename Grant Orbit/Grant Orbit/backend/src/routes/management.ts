import { AccessRequestStatus, AssignmentStatus, NotificationType, ProgramStatus, Role } from "@prisma/client";
import argon2 from "argon2";
import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { env, smtpConfigured } from "../config/env";
import { authenticate, allowRoles } from "../middleware/auth";
import { HttpError } from "../utils/http-error";
import { sendEmail } from "../utils/mailer";
import { ensureRequiredReviewCriteria } from "../utils/review-criteria";

const router = Router();
router.use(authenticate);
router.use(allowRoles("ADMIN", "PROGRAM_OFFICER"));
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

router.get("/overview", allowRoles("ADMIN"), async (_req, res) => {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [activeUsersByRole, pendingReviewerApprovals, inactiveAccounts, applicationCount, requestedAmount, requestedThisMonth, applicationStatus, rounds, requestedByRound, statusByRound, overdueReviews, activeConflicts] = await Promise.all([
    prisma.user.groupBy({ by: ["role"], where: { active: true }, _count: { _all: true } }),
    prisma.user.count({ where: { role: Role.REVIEWER, accessRequestStatus: AccessRequestStatus.PENDING } }),
    prisma.user.count({ where: { active: false, role: { not: Role.ADMIN } } }),
    prisma.application.count(),
    prisma.application.aggregate({ _sum: { requestedAmount: true } }),
    prisma.application.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { requestedAmount: true } }),
    prisma.application.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.fundingRound.findMany({
      select: { id: true, name: true, status: true, budget: true, opensAt: true, closesAt: true, reviewDeadline: true, _count: { select: { applications: true } } },
      orderBy: { opensAt: "desc" }
    }),
    prisma.application.groupBy({ by: ["fundingRoundId"], _count: { _all: true }, _sum: { requestedAmount: true } }),
    prisma.application.groupBy({ by: ["fundingRoundId", "status"], _count: { _all: true } }),
    prisma.reviewAssignment.count({
      where: {
        status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] },
        dueAt: { lt: now },
        reviewer: { active: true }
      }
    }),
    prisma.conflictOfInterest.count({ where: { active: true } })
  ]);
  const amountByRound = new Map(requestedByRound.map(item => [item.fundingRoundId, item._sum.requestedAmount?.toString() ?? "0"]));
  const statusesByRound = new Map<string, Array<{ status: string; count: number }>>();
  for (const item of statusByRound) {
    const statuses = statusesByRound.get(item.fundingRoundId) ?? [];
    statuses.push({ status: item.status, count: item._count._all });
    statusesByRound.set(item.fundingRoundId, statuses);
  }
  res.json({
    activeUsersByRole: activeUsersByRole.map(item => ({ role: item.role, count: item._count._all })),
    pendingReviewerApprovals,
    inactiveAccounts,
    applicationCount,
    requestedAmount: requestedAmount._sum.requestedAmount?.toString() ?? "0",
    requestedThisMonth: requestedThisMonth._sum.requestedAmount?.toString() ?? "0",
    applicationStatus: applicationStatus.map(item => ({ status: item.status, count: item._count._all })),
    rounds: rounds.map(round => ({
      ...round,
      budget: round.budget.toString(),
      requestedAmount: amountByRound.get(round.id) ?? "0",
      applicationStatus: statusesByRound.get(round.id) ?? []
    })),
    overdueReviews,
    activeConflicts
  });
});

router.get("/settings", allowRoles("ADMIN"), async (_req, res) => {
  res.json(await prisma.systemSettings.findUniqueOrThrow({ where: { id: 1 } }));
});

router.patch("/settings", allowRoles("ADMIN"), async (req, res) => {
  const data = z.object({
    defaultReviewDueDays: z.number().int().min(1).max(180).optional(),
    minimumSubmittedReviews: z.number().int().min(1).max(20).optional(),
    defaultReviewerWorkload: z.number().int().min(1).max(50).optional(),
    remindersEnabled: z.boolean().optional(),
    reminderLeadHours: z.number().int().min(1).max(168).optional()
  }).refine(value => Object.keys(value).length > 0, "Provide at least one setting").parse(req.body);
  const settings = await prisma.$transaction(async tx => {
    const updated = await tx.systemSettings.update({ where: { id: 1 }, data: { ...data, updatedById: req.user!.id } });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "SYSTEM_SETTINGS_UPDATED", entityType: "SystemSettings", entityId: "1", metadata: data, ipAddress: req.ip }
    });
    return updated;
  });
  res.json(settings);
});

router.get("/conflicts", allowRoles("ADMIN"), async (req, res) => {
  const query = z.object({
    active: z.enum(["true", "false"]).transform(value => value === "true").optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25)
  }).parse(req.query);
  const where = query.active === undefined ? {} : { active: query.active };
  const [total, conflicts] = await Promise.all([
    prisma.conflictOfInterest.count({ where }),
    prisma.conflictOfInterest.findMany({
      where,
      include: {
        reviewer: { select: { id: true, name: true, email: true, active: true } },
        reportedBy: { select: { id: true, name: true, role: true } },
        resolvedBy: { select: { id: true, name: true, role: true } },
        application: { select: { id: true, referenceCode: true, title: true, status: true } }
      },
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    })
  ]);
  const assignments = conflicts.length
    ? await prisma.reviewAssignment.findMany({
      where: {
        applicationId: { in: conflicts.map(conflict => conflict.applicationId) },
        reviewerId: { in: conflicts.map(conflict => conflict.reviewerId) }
      },
      select: { applicationId: true, reviewerId: true, status: true }
    })
    : [];
  const assignmentByPair = new Map(assignments.map(assignment => [`${assignment.applicationId}:${assignment.reviewerId}`, assignment.status]));
  res.json({
    items: conflicts.map(conflict => {
      const assignmentStatus = assignmentByPair.get(`${conflict.applicationId}:${conflict.reviewerId}`) ?? null;
      return {
        ...conflict,
        assignmentStatus,
        assignedDespiteActiveConflict: conflict.active && assignmentStatus !== null && assignmentStatus !== AssignmentStatus.DECLINED
      };
    }),
    page: query.page,
    pageSize: query.pageSize,
    total,
    pages: Math.ceil(total / query.pageSize)
  });
});

router.get("/invitations", async (req, res) => {
  const invitations = await prisma.accountInvitation.findMany({
    where: req.user!.role === Role.ADMIN
      ? {}
      : { invitedById: req.user!.id, role: Role.REVIEWER },
    select: {
      id: true, email: true, role: true, createdAt: true, expiresAt: true,
      acceptedAt: true, revokedAt: true, invitedBy: { select: { name: true } }
    },
    orderBy: { createdAt: "desc" },
    take: 100
  });
  res.json(invitations);
});

router.delete("/invitations/:id", async (req, res) => {
  const invitation = await prisma.accountInvitation.findUnique({ where: { id: req.params.id } });
  if (!invitation) throw new HttpError(404, "Invitation not found");
  if (req.user!.role !== Role.ADMIN && invitation.invitedById !== req.user!.id) {
    throw new HttpError(403, "You can revoke only invitations you created");
  }
  const now = new Date();
  await prisma.$transaction(async tx => {
    const changed = await tx.accountInvitation.updateMany({
      where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now }
    });
    if (!changed.count) throw new HttpError(409, "Invitation is already used, expired, or revoked");
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "INVITATION_REVOKED", entityType: "AccountInvitation", entityId: invitation.id, ipAddress: req.ip }
    });
  });
  res.status(204).send();
});

router.get("/users", async (req, res) => {
  const query = z.object({
    role: z.nativeEnum(Role).optional(),
    q: z.string().trim().max(200).optional()
  }).parse(req.query);
  const users = await prisma.user.findMany({
    where: {
      ...(req.user!.role === Role.ADMIN
        ? query.role ? { role: query.role } : {}
        : { role: Role.REVIEWER }),
      ...(query.q ? { OR: [
        { name: { contains: query.q, mode: "insensitive" } },
        { email: { contains: query.q, mode: "insensitive" } }
      ] } : {})
    },
    select: {
      id: true, name: true, email: true, role: true, active: true, accessRequestStatus: true, createdAt: true,
      reviewerProfile: true
    },
    orderBy: { name: "asc" }
  });
  res.json(users);
});

router.post("/users", async (req, res) => {
  const data = z.object({
    name: z.string().trim().min(2).max(200),
    email: z.string().email().max(320).transform(value => value.toLowerCase()),
    password: z.string().min(12).max(200),
    role: z.nativeEnum(Role),
    reviewerProfile: z.object({
      organization: z.string().trim().max(200).optional(),
      expertise: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
      experienceYears: z.number().int().min(0).max(80).optional(),
      maxWorkload: z.number().int().min(1).max(50).optional(),
      available: z.boolean().optional()
    }).optional()
  }).parse(req.body);
  if ((data.role === Role.ADMIN || data.role === Role.PROGRAM_OFFICER) && req.user!.role !== Role.ADMIN) {
    throw new HttpError(403, "Only administrators may create administrator or program officer accounts");
  }
  const passwordHash = await argon2.hash(data.password);
  const reviewerProfile = data.role === Role.REVIEWER
    ? {
      ...data.reviewerProfile,
      maxWorkload: data.reviewerProfile?.maxWorkload ??
        (await prisma.systemSettings.findUniqueOrThrow({ where: { id: 1 } })).defaultReviewerWorkload
    }
    : null;
  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash,
      role: data.role,
      ...(reviewerProfile ? { reviewerProfile: { create: reviewerProfile } } : {})
    },
    select: { id: true, name: true, email: true, role: true, active: true, reviewerProfile: true }
  });
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "USER_CREATED", entityType: "User", entityId: user.id, metadata: { role: user.role }, ipAddress: req.ip }
  });
  res.status(201).json(user);
});

router.patch("/users/:id/access-request", allowRoles("ADMIN"), async (req, res) => {
  const { action, reason } = z.object({
    action: z.enum(["APPROVE", "REJECT"]),
    reason: z.string().trim().min(5).max(1000).optional()
  }).parse(req.body);
  if (action === "REJECT" && !reason) throw new HttpError(400, "A reason is required when rejecting an access request");
  const existing = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: { id: true, name: true, email: true, role: true, accessRequestStatus: true }
  });
  if (!existing || existing.role !== Role.REVIEWER) throw new HttpError(404, "Pending reviewer request not found");
  if (existing.accessRequestStatus !== AccessRequestStatus.PENDING) throw new HttpError(409, "This reviewer request has already been processed");

  const approved = action === "APPROVE";
  const updated = await prisma.$transaction(async tx => {
    const changed = await tx.user.updateMany({
      where: { id: existing.id, accessRequestStatus: AccessRequestStatus.PENDING, role: Role.REVIEWER },
      data: {
        active: approved,
        accessRequestStatus: approved ? AccessRequestStatus.APPROVED : AccessRequestStatus.REJECTED,
        authVersion: { increment: 1 }
      }
    });
    if (!changed.count) throw new HttpError(409, "This reviewer request has already been processed");
    const user = await tx.user.findUniqueOrThrow({
      where: { id: existing.id },
      select: { id: true, name: true, email: true, role: true, active: true, accessRequestStatus: true }
    });
    await tx.auditLog.create({
      data: {
        actorId: req.user!.id,
        action: approved ? "ACCOUNT_APPROVED" : "ACCOUNT_ACCESS_REJECTED",
        entityType: "User",
        entityId: user.id,
        metadata: approved ? { accessRequestStatus: user.accessRequestStatus } : { reason },
        ipAddress: req.ip
      }
    });
    if (approved) {
      await tx.notification.create({
        data: { userId: user.id, type: NotificationType.SYSTEM, message: "Your reviewer account request was approved. You can now sign in." }
      });
    }
    return user;
  });
  res.json(updated);
});

router.patch("/users/:id", async (req, res) => {
  const data = z.object({
    name: z.string().trim().min(2).max(200).optional(),
    active: z.boolean().optional(),
    role: z.nativeEnum(Role).optional()
  }).refine(value => Object.keys(value).length > 0, "Provide at least one field").parse(req.body);
  if (req.user!.role !== Role.ADMIN && data.role) throw new HttpError(403, "Only administrators may change user roles");
  if (data.active === true && req.user!.role !== Role.ADMIN) throw new HttpError(403, "Only administrators may approve or reactivate accounts");
  if (req.params.id === req.user!.id && (data.active === false || data.role !== undefined && data.role !== Role.ADMIN)) {
    throw new HttpError(409, "You cannot deactivate or remove your own administrator access");
  }
  const existing = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: { id: true, role: true, active: true, accessRequestStatus: true }
  });
  if (!existing) throw new HttpError(404, "User not found");
  if (req.user!.role !== Role.ADMIN && existing.role !== Role.REVIEWER) {
    throw new HttpError(403, "Program Officers may only manage Reviewer accounts");
  }
  if (existing.role === Role.ADMIN && req.user!.role !== Role.ADMIN && data.active !== undefined) {
    throw new HttpError(403, "Only administrators may change administrator account status");
  }
  if (existing.accessRequestStatus === AccessRequestStatus.PENDING && (data.active === true || data.role !== undefined)) {
    throw new HttpError(409, "Use the explicit approve or reject action for pending reviewer registrations");
  }
  if (existing.accessRequestStatus === AccessRequestStatus.REJECTED && data.active === true) {
    throw new HttpError(409, "Rejected reviewer registrations cannot be reactivated");
  }

  const user = await prisma.$transaction(async tx => {
    const accessChanged =
      data.active !== undefined && data.active !== existing.active ||
      data.role !== undefined && data.role !== existing.role;
    if (existing.role === Role.ADMIN && existing.active && (data.active === false || data.role !== undefined && data.role !== Role.ADMIN)) {
      const activeAdmins = await tx.user.count({ where: { role: Role.ADMIN, active: true } });
      if (activeAdmins <= 1) throw new HttpError(409, "The last active administrator cannot be deactivated or demoted");
    }
    if (data.role === Role.REVIEWER && existing.role !== Role.REVIEWER) {
      const settings = await tx.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
      await tx.reviewerProfile.upsert({
        where: { userId: existing.id },
        create: { userId: existing.id, maxWorkload: settings.defaultReviewerWorkload },
        update: {}
      });
    }
    const updated = await tx.user.update({
      where: { id: existing.id },
      data: { ...data, ...(accessChanged ? { authVersion: { increment: 1 } } : {}) },
      select: { id: true, name: true, email: true, role: true, active: true, accessRequestStatus: true }
    });
    if (accessChanged) {
      await tx.refreshSession.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() }
      });
    }
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "USER_UPDATED", entityType: "User", entityId: updated.id, metadata: data, ipAddress: req.ip }
    });
    return updated;
  }, { isolationLevel: "Serializable" }).catch(error => {
    if ((error as { code?: string }).code === "P2034") throw new HttpError(409, "User access changed concurrently; reload and try again");
    throw error;
  });
  res.json(user);
});

router.post("/users/:id/revoke-sessions", allowRoles("ADMIN"), async (req, res) => {
  if (req.params.id === req.user!.id) throw new HttpError(409, "Use sign out or change your password to end your own sessions");
  const target = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, email: true } });
  if (!target) throw new HttpError(404, "User not found");
  const revokedAt = new Date();
  const revokedCount = await prisma.$transaction(async tx => {
    const revoked = await tx.refreshSession.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt }
    });
    await tx.user.update({ where: { id: target.id }, data: { authVersion: { increment: 1 } } });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "USER_SESSIONS_REVOKED", entityType: "User", entityId: target.id, metadata: { revokedCount: revoked.count }, ipAddress: req.ip }
    });
    return revoked.count;
  });
  res.json({ userId: target.id, revokedCount });
});

router.post("/users/:id/reset-password", allowRoles("ADMIN"), async (req, res) => {
  if (req.params.id === req.user!.id) throw new HttpError(409, "Use self-service password change for your own account");
  const target = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: { id: true, email: true, active: true }
  });
  if (!target) throw new HttpError(404, "User not found");
  if (!target.active) throw new HttpError(409, "Activate the account before issuing a password reset");

  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await prisma.$transaction(async tx => {
    const now = new Date();
    await tx.passwordResetToken.updateMany({
      where: { userId: target.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now }
    });
    await tx.passwordResetToken.create({ data: { userId: target.id, tokenHash, expiresAt } });
    await tx.user.update({ where: { id: target.id }, data: { authVersion: { increment: 1 } } });
    await tx.refreshSession.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: now } });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "ADMIN_PASSWORD_RESET_ISSUED", entityType: "User", entityId: target.id, metadata: { expiresAt }, ipAddress: req.ip }
    });
  });
  const resetUrl = new URL("/reset-password", env.PUBLIC_APP_URL);
  resetUrl.searchParams.set("token", token);
  if (smtpConfigured) {
    try {
      await sendEmail({
        to: target.email,
        subject: "Reset your Grant Review password",
        text: `An administrator requested a password reset for your account. This link expires in one hour:\n\n${resetUrl.toString()}\n\nIf you did not expect this, contact your administrator.`
      });
    } catch (error) {
      await prisma.passwordResetToken.updateMany({ where: { tokenHash, usedAt: null }, data: { usedAt: new Date() } });
      throw error;
    }
  }
  res.status(201).json({
    expiresAt,
    emailSent: smtpConfigured,
    ...(smtpConfigured ? {} : { resetUrl: resetUrl.toString() })
  });
});

router.get("/programs", async (_req, res) => {
  res.json(await prisma.fundingRound.findMany({
    include: { criteria: true, _count: { select: { applications: true } } },
    orderBy: { opensAt: "desc" }
  }));
});

router.post("/programs", async (req, res) => {
  const data = z.object({
    name: z.string().trim().min(3).max(200),
    description: z.string().max(10000).optional(),
    eligibilityCriteria: z.string().max(10000).optional(),
    opensAt: z.string().datetime(),
    closesAt: z.string().datetime(),
    reviewDeadline: z.string().datetime().optional(),
    budget: z.number().positive(),
    minAward: z.number().positive().optional(),
    maxAward: z.number().positive().optional(),
    status: z.nativeEnum(ProgramStatus).default(ProgramStatus.DRAFT)
  }).refine(value => new Date(value.opensAt) < new Date(value.closesAt), {
    message: "Program closing date must be after its opening date",
    path: ["closesAt"]
  }).refine(value => value.minAward === undefined || value.maxAward === undefined || value.minAward <= value.maxAward, {
    message: "Minimum award cannot exceed maximum award",
    path: ["minAward"]
  }).parse(req.body);
  const { opensAt, closesAt, reviewDeadline, ...fields } = data;
  const program = await prisma.$transaction(async tx => {
    const round = await tx.fundingRound.create({
      data: {
        ...fields, opensAt: new Date(opensAt), closesAt: new Date(closesAt),
        ...(reviewDeadline ? { reviewDeadline: new Date(reviewDeadline) } : {})
      }
    });
    await ensureRequiredReviewCriteria(tx, round.id);
    return round;
  });
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "PROGRAM_CREATED", entityType: "FundingRound", entityId: program.id, ipAddress: req.ip }
  });
  res.status(201).json(program);
});

router.patch("/programs/:id", async (req, res) => {
  const data = z.object({
    name: z.string().trim().min(3).max(200).optional(),
    description: z.string().max(10000).nullable().optional(),
    eligibilityCriteria: z.string().max(10000).nullable().optional(),
    opensAt: z.string().datetime().optional(),
    closesAt: z.string().datetime().optional(),
    reviewDeadline: z.string().datetime().nullable().optional(),
    budget: z.number().positive().optional(),
    minAward: z.number().positive().nullable().optional(),
    maxAward: z.number().positive().nullable().optional()
  }).refine(value => Object.keys(value).length > 0, "Provide at least one funding round field").parse(req.body);
  const existing = await prisma.fundingRound.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, "Funding round not found");
  const opensAt = data.opensAt ? new Date(data.opensAt) : existing.opensAt;
  const closesAt = data.closesAt ? new Date(data.closesAt) : existing.closesAt;
  const minAward = data.minAward === undefined ? existing.minAward : data.minAward;
  const maxAward = data.maxAward === undefined ? existing.maxAward : data.maxAward;
  if (opensAt >= closesAt) throw new HttpError(400, "Funding round closing date must be after its opening date");
  if (minAward !== null && maxAward !== null && Number(minAward) > Number(maxAward)) {
    throw new HttpError(400, "Minimum award cannot exceed maximum award");
  }
  const { opensAt: nextOpensAt, closesAt: nextClosesAt, reviewDeadline, ...fields } = data;
  const updated = await prisma.$transaction(async tx => {
    const round = await tx.fundingRound.update({
      where: { id: existing.id },
      data: {
        ...fields,
        ...(nextOpensAt ? { opensAt: new Date(nextOpensAt) } : {}),
        ...(nextClosesAt ? { closesAt: new Date(nextClosesAt) } : {}),
        ...(reviewDeadline !== undefined ? { reviewDeadline: reviewDeadline ? new Date(reviewDeadline) : null } : {})
      }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "PROGRAM_UPDATED", entityType: "FundingRound", entityId: round.id, metadata: data, ipAddress: req.ip }
    });
    return round;
  });
  res.json(updated);
});

router.patch("/programs/:id/status", async (req, res) => {
  const { status } = z.object({ status: z.nativeEnum(ProgramStatus) }).parse(req.body);
  const existing = await prisma.fundingRound.findUnique({ where: { id: req.params.id }, select: { id: true, status: true } });
  if (!existing) throw new HttpError(404, "Program not found");
  const program = await prisma.fundingRound.update({ where: { id: existing.id }, data: { status, active: status === ProgramStatus.ACTIVE } });
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "PROGRAM_STATUS", entityType: "FundingRound", entityId: program.id, metadata: { previousStatus: existing.status, status }, ipAddress: req.ip }
  });
  res.json(program);
});

router.post("/programs/:id/criteria", async (_req, _res) => {
  throw new HttpError(409, "Evaluation criteria are fixed: Impact, Feasibility, and Budget Justification, each scored from 1 to 5");
});

export default router;
