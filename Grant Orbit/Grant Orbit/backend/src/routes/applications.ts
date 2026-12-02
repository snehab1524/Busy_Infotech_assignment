import { ApplicationStatus, Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { authenticate, allowRoles } from "../middleware/auth";
import { canTransitionApplication } from "../utils/application-workflow";
import { HttpError } from "../utils/http-error";

const router = Router();
router.use(authenticate);

const createSchema = z.object({
  referenceCode: z.string().trim().min(4).max(40),
  title: z.string().trim().min(3).max(200),
  organization: z.string().trim().min(2).max(200),
  summary: z.string().trim().min(10).max(10000),
  objectives: z.string().max(10000).optional(),
  proposedSolution: z.string().max(10000).optional(),
  expectedOutcomes: z.string().max(10000).optional(),
  location: z.string().max(200).optional(),
  projectDurationMonths: z.number().int().positive().max(120).optional(),
  applicantName: z.string().max(200).optional(),
  applicantEmail: z.string().email().max(320).optional(),
  requestedAmount: z.union([
    z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/, "Amount must be a positive decimal with up to two fractional digits"),
    z.number().finite().positive()
  ]).transform(String).refine(value => Number(value) > 0, "Amount must be greater than zero"),
  submissionDate: z.string().datetime().optional(),
  fundingRoundId: z.string().min(1),
  applicantId: z.string().optional()
});

const updateSchema = createSchema.omit({ referenceCode: true, applicantId: true }).partial().extend({
  applicantName: z.string().max(200).nullable().optional(),
  applicantEmail: z.string().email().max(320).nullable().optional()
});

router.get("/", async (req, res) => {
  const query = z.object({
    status: z.nativeEnum(ApplicationStatus).optional(),
    q: z.string().trim().max(200).optional(),
    fundingRoundId: z.string().min(1).optional(),
    ownerId: z.string().min(1).optional(),
    overdue: z.enum(["true", "false"]).transform(value => value === "true").optional(),
    includeArchived: z.enum(["true", "false"]).transform(value => value === "true").default(false),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    sortBy: z.enum(["submissionDate", "requestedAmount", "status"]).default("submissionDate"),
    order: z.enum(["asc", "desc"]).default("desc")
  }).parse(req.query);
  const overdueAssignment: Prisma.ReviewAssignmentWhereInput = {
    status: { in: ["INVITED", "ACCEPTED"] },
    dueAt: { lt: new Date() }
  };
  const filters: Prisma.ApplicationWhereInput[] = [];
  if (query.status) filters.push({ status: query.status });
  if (query.q) filters.push({ OR: [
    { organization: { contains: query.q, mode: "insensitive" } },
    { applicantEmail: { contains: query.q, mode: "insensitive" } }
  ] });
  if (query.fundingRoundId) filters.push({ fundingRoundId: query.fundingRoundId });
  if (query.ownerId) filters.push({ applicantId: query.ownerId });
  if (!query.includeArchived && query.status !== ApplicationStatus.ARCHIVED) filters.push({ NOT: { status: ApplicationStatus.ARCHIVED } });
  if (query.overdue === true) filters.push({ assignments: { some: overdueAssignment } });
  if (query.overdue === false) filters.push({ assignments: { none: overdueAssignment } });
  if (req.user!.role === "REVIEWER") filters.push({ assignments: { some: { reviewerId: req.user!.id } } });
  const where: Prisma.ApplicationWhereInput = { AND: filters };
  const [total, items] = await Promise.all([
    prisma.application.count({ where }),
    prisma.application.findMany({
      where,
      include: {
        fundingRound: true,
        applicant: { select: { id: true, name: true, email: true } },
        assignments: {
          ...(req.user!.role === "REVIEWER" ? {
            where: {
              OR: [
                { reviewerId: req.user!.id },
                { review: { is: { status: "SUBMITTED" } } }
              ]
            }
          } : {}),
          include: { reviewer: { select: { id: true, name: true, email: true } }, review: true }
        },
        decision: true
      },
      orderBy: { [query.sortBy]: query.order },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    })
  ]);
  res.json({ items, page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) });
});

router.post("/", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const data = createSchema.parse(req.body);
  const { applicantId, submissionDate, ...applicationData } = data;
  const result = await prisma.$transaction(async tx => {
    const round = await tx.fundingRound.findUnique({ where: { id: data.fundingRoundId }, select: { id: true } });
    if (!round) throw new HttpError(400, "Select an existing funding round");
    const ownerId = applicantId ?? req.user!.id;
    const owner = await tx.user.findUnique({ where: { id: ownerId }, select: { id: true, role: true } });
    if (!owner || owner.role !== "PROGRAM_OFFICER") throw new HttpError(400, "Application owner must be a Program Officer");
    if (req.user!.role === "PROGRAM_OFFICER" && owner.id !== req.user!.id) {
      throw new HttpError(403, "Program Officers may create applications only under their own ownership");
    }
    const app = await tx.application.create({
      data: {
        ...applicationData,
        applicantId: owner.id,
        submissionDate: submissionDate ? new Date(submissionDate) : new Date(),
        status: ApplicationStatus.SUBMITTED
      }
    });
    await tx.applicationStatusHistory.create({
      data: { applicationId: app.id, status: app.status, actorId: req.user!.id, reason: "Application submitted by a Program Officer" }
    });
    await tx.timelineEvent.create({
      data: { applicationId: app.id, actorId: req.user!.id, event: "APPLICATION_CREATED", detail: `Application submitted on ${app.submissionDate.toISOString()}` }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "CREATE", entityType: "Application", entityId: app.id, metadata: { referenceCode: app.referenceCode }, ipAddress: req.ip }
    });
    return app;
  });
  res.status(201).json(result);
});

router.get("/funding-rounds", async (req, res) => {
  const rounds = await prisma.fundingRound.findMany({
    where: req.user!.role === "REVIEWER"
      ? { applications: { some: { assignments: { some: { reviewerId: req.user!.id } } } } }
      : {},
    select: { id: true, name: true },
    orderBy: { opensAt: "desc" }
  });
  res.json(rounds);
});

router.get("/:id", async (req, res) => {
  const app = await prisma.application.findUnique({
    where: { id: req.params.id },
    include: {
      fundingRound: { include: { criteria: true } },
      applicant: { select: { id: true, name: true, email: true } },
      assignments: {
        ...(req.user!.role === "REVIEWER" ? { where: { reviewerId: req.user!.id } } : {}),
        include: { reviewer: { select: { id: true, name: true, email: true } }, review: { include: { scores: { include: { criterion: true } } } } }
      },
      decision: true,
      comments: {
        where: req.user!.role === "REVIEWER" ? { isInternal: false } : {},
        include: { author: { select: { name: true, role: true } } },
        orderBy: { createdAt: "asc" }
      },
      timeline: { orderBy: { createdAt: "desc" } },
      statusHistory: {
        include: { actor: { select: { id: true, name: true, role: true } } },
        orderBy: { createdAt: "desc" }
      },
      conflicts: {
        where: req.user!.role === "REVIEWER" ? { reviewerId: req.user!.id, active: true } : { active: true },
        include: { reviewer: { select: { name: true } } }
      },
      documents: { where: { removedAt: null }, orderBy: { createdAt: "desc" } }
    }
  });
  if (!app) throw new HttpError(404, "Application not found");
  if (req.user!.role === "REVIEWER" && !app.assignments.some(assignment => assignment.reviewerId === req.user!.id)) {
    throw new HttpError(403, "Not assigned to this application");
  }
  if (!["ADMIN", "PROGRAM_OFFICER", "REVIEWER"].includes(req.user!.role) && app.applicantId !== req.user!.id) {
    throw new HttpError(403, "Not authorized to view this application");
  }
  const actorIds = [...new Set(app.timeline.flatMap(event => event.actorId ? [event.actorId] : []))];
  const actors = actorIds.length
    ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, role: true } })
    : [];
  const actorsById = new Map(actors.map(actor => [actor.id, actor]));
  res.json({
    ...app,
    timeline: app.timeline.map(event => ({
      ...event,
      ...(req.user!.role === "REVIEWER" && event.event === "COMMENT_ADDED" ? { detail: "Comment added" } : {}),
      actor: event.actorId ? actorsById.get(event.actorId) ?? null : null
    }))
  });
});

router.patch("/:id", async (req, res) => {
  if (!["ADMIN", "PROGRAM_OFFICER"].includes(req.user!.role)) throw new HttpError(403, "Only grant staff may edit applications");
  const data = updateSchema.parse(req.body);
  if (!Object.keys(data).length) throw new HttpError(400, "Provide at least one field to update");
  const existing = await prisma.application.findUnique({ where: { id: req.params.id }, select: { id: true, applicantId: true, status: true } });
  if (!existing) throw new HttpError(404, "Application not found");
  if (existing.status === ApplicationStatus.ARCHIVED || existing.status === ApplicationStatus.DECIDED) {
    throw new HttpError(409, "Archived or decided applications cannot be edited");
  }
  const { submissionDate, ...applicationData } = data;
  const updated = await prisma.$transaction(async tx => {
    const result = await tx.application.update({
      where: { id: existing.id },
      data: { ...applicationData, ...(submissionDate ? { submissionDate: new Date(submissionDate) } : {}) }
    });
    const changedFields = Object.keys(data).join(", ");
    await tx.timelineEvent.create({
      data: { applicationId: result.id, actorId: req.user!.id, event: "APPLICATION_UPDATED", detail: `Updated: ${changedFields}` }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "UPDATE", entityType: "Application", entityId: result.id, metadata: data as Prisma.InputJsonObject, ipAddress: req.ip }
    });
    return result;
  });
  res.json(updated);
});

router.delete("/:id", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, _res) => {
  const application = await prisma.application.findUnique({ where: { id: req.params.id }, select: { id: true } });
  if (!application) throw new HttpError(404, "Application not found");
  throw new HttpError(409, "Applications are retained for audit history; archive the application instead");
});

router.patch("/:id/status", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const { status, reason } = z.object({
    status: z.nativeEnum(ApplicationStatus),
    reason: z.string().max(2000).optional()
  }).parse(req.body);
  const updated = await prisma.$transaction(async tx => {
    const app = await tx.application.findUnique({ where: { id: req.params.id } });
    if (!app) throw new HttpError(404, "Application not found");
    if (status === ApplicationStatus.DECIDED || status === ApplicationStatus.ARCHIVED || status === ApplicationStatus.ASSIGNED) {
      throw new HttpError(409, "Use the reviewer-assignment, funding-decision, archive, or restore action for this status");
    }
    if (!canTransitionApplication(app.status, status)) {
      throw new HttpError(409, `Cannot transition application from ${app.status} to ${status}`);
    }
    if (status === ApplicationStatus.UNDER_REVIEW) {
      const activeAssignments = await tx.reviewAssignment.count({
        where: { applicationId: app.id, status: { in: ["INVITED", "ACCEPTED", "COMPLETED"] } }
      });
      if (activeAssignments === 0) throw new HttpError(409, "Assign at least one reviewer before starting the review stage");
    }
    const changed = await tx.application.updateMany({
      where: { id: app.id, status: app.status },
      data: { status }
    });
    if (changed.count !== 1) throw new HttpError(409, "Application status changed; reload and try again");
    const result = await tx.application.findUniqueOrThrow({ where: { id: app.id } });
    await tx.applicationStatusHistory.create({
      data: { applicationId: app.id, previousStatus: app.status, status, actorId: req.user!.id, reason }
    });
    await tx.timelineEvent.create({
      data: { applicationId: app.id, actorId: req.user!.id, event: "STATUS_CHANGED", detail: reason || `Status changed to ${status}` }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "STATUS_CHANGE", entityType: "Application", entityId: app.id, metadata: { previousStatus: app.status, status }, ipAddress: req.ip }
    });
    return result;
  });
  res.json(updated);
});

router.patch("/:id/archive", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const updated = await prisma.$transaction(async tx => {
    const app = await tx.application.findUnique({ where: { id: req.params.id } });
    if (!app) throw new HttpError(404, "Application not found");
    if (app.status === ApplicationStatus.ARCHIVED) throw new HttpError(409, "Application is already archived");
    if (!canTransitionApplication(app.status, ApplicationStatus.ARCHIVED)) {
      throw new HttpError(409, `Cannot archive an application from ${app.status}`);
    }
    const result = await tx.application.update({ where: { id: app.id }, data: { status: ApplicationStatus.ARCHIVED } });
    await tx.applicationStatusHistory.create({
      data: { applicationId: app.id, previousStatus: app.status, status: ApplicationStatus.ARCHIVED, actorId: req.user!.id, reason: "Application archived" }
    });
    await tx.timelineEvent.create({ data: { applicationId: app.id, actorId: req.user!.id, event: "APPLICATION_ARCHIVED" } });
    await tx.auditLog.create({ data: { actorId: req.user!.id, action: "APPLICATION_ARCHIVED", entityType: "Application", entityId: app.id, ipAddress: req.ip } });
    return result;
  });
  res.json(updated);
});

router.patch("/:id/restore", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const updated = await prisma.$transaction(async tx => {
    const app = await tx.application.findUnique({ where: { id: req.params.id } });
    if (!app) throw new HttpError(404, "Application not found");
    if (app.status !== ApplicationStatus.ARCHIVED) throw new HttpError(409, "Only archived applications can be restored");
    const archiveEvent = await tx.applicationStatusHistory.findFirst({
      where: { applicationId: app.id, status: ApplicationStatus.ARCHIVED },
      orderBy: { createdAt: "desc" }
    });
    const restoredStatus = archiveEvent?.previousStatus;
    if (!restoredStatus || restoredStatus === ApplicationStatus.ARCHIVED) {
      throw new HttpError(409, "The prior application state cannot be restored safely");
    }
    const result = await tx.application.update({ where: { id: app.id }, data: { status: restoredStatus } });
    await tx.applicationStatusHistory.create({
      data: { applicationId: app.id, previousStatus: ApplicationStatus.ARCHIVED, status: restoredStatus, actorId: req.user!.id, reason: "Application restored" }
    });
    await tx.timelineEvent.create({ data: { applicationId: app.id, actorId: req.user!.id, event: "APPLICATION_RESTORED", detail: `Restored to ${restoredStatus}` } });
    await tx.auditLog.create({ data: { actorId: req.user!.id, action: "APPLICATION_RESTORED", entityType: "Application", entityId: app.id, metadata: { status: restoredStatus }, ipAddress: req.ip } });
    return result;
  });
  res.json(updated);
});

router.post("/:id/comments", async (req, res) => {
  const { body, isInternal } = z.object({
    body: z.string().trim().min(1).max(5000),
    isInternal: z.boolean().default(false)
  }).parse(req.body);
  if (isInternal && !["ADMIN", "PROGRAM_OFFICER"].includes(req.user!.role)) {
    throw new HttpError(403, "Only staff may add internal comments");
  }
  const app = await prisma.application.findUnique({ where: { id: req.params.id }, select: { id: true, applicantId: true } });
  if (!app) throw new HttpError(404, "Application not found");
  if (req.user!.role === "REVIEWER") {
    const assigned = await prisma.reviewAssignment.findUnique({
      where: { applicationId_reviewerId: { applicationId: app.id, reviewerId: req.user!.id } },
      select: { id: true }
    });
    if (!assigned) throw new HttpError(403, "Not assigned to this application");
  } else if (!["ADMIN", "PROGRAM_OFFICER"].includes(req.user!.role) && app.applicantId !== req.user!.id) {
    throw new HttpError(403, "Not authorized to comment on this application");
  }
  const comment = await prisma.$transaction(async tx => {
    const created = await tx.comment.create({
      data: { applicationId: app.id, authorId: req.user!.id, body, isInternal },
      include: { author: { select: { name: true, role: true } } }
    });
    await tx.timelineEvent.create({
      data: {
        applicationId: app.id,
        actorId: req.user!.id,
        event: "COMMENT_ADDED",
        detail: isInternal ? "Internal staff-only comment added" : body.slice(0, 160)
      }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "COMMENT", entityType: "Application", entityId: app.id, metadata: { isInternal }, ipAddress: req.ip }
    });
    return created;
  });
  res.status(201).json(comment);
});

export default router;
