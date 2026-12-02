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
  applicantEmail: z.string().email().optional(),
  requestedAmount: z.number().positive(),
  fundingRoundId: z.string().min(1),
  applicantId: z.string().optional()
});

const updateSchema = createSchema.omit({ referenceCode: true, fundingRoundId: true, applicantId: true }).partial();

router.get("/", async (req, res) => {
  const query = z.object({
    status: z.nativeEnum(ApplicationStatus).optional(),
    q: z.string().trim().max(200).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    sortBy: z.enum(["updatedAt", "createdAt", "title", "requestedAmount"]).default("updatedAt"),
    order: z.enum(["asc", "desc"]).default("desc")
  }).parse(req.query);
  const where: Prisma.ApplicationWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.q ? { OR: [
      { title: { contains: query.q, mode: "insensitive" } },
      { organization: { contains: query.q, mode: "insensitive" } },
      { referenceCode: { contains: query.q, mode: "insensitive" } }
    ] } : {}),
    ...(req.user!.role === "REVIEWER" ? { assignments: { some: { reviewerId: req.user!.id } } } : {})
  };
  const [total, items] = await Promise.all([
    prisma.application.count({ where }),
    prisma.application.findMany({
      where,
      include: {
        fundingRound: true,
        assignments: {
          ...(req.user!.role === "REVIEWER" ? { where: { reviewerId: req.user!.id } } : {}),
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
  const { applicantId, ...applicationData } = data;
  const result = await prisma.$transaction(async tx => {
    const app = await tx.application.create({
      data: { ...applicationData, applicantId: applicantId || req.user!.id }
    });
    await tx.applicationStatusHistory.create({
      data: { applicationId: app.id, status: app.status, actorId: req.user!.id, reason: "Application created" }
    });
    await tx.timelineEvent.create({
      data: { applicationId: app.id, actorId: req.user!.id, event: "APPLICATION_CREATED", detail: "Application record created" }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "CREATE", entityType: "Application", entityId: app.id, metadata: { referenceCode: app.referenceCode }, ipAddress: req.ip }
    });
    return app;
  });
  res.status(201).json(result);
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
      conflicts: {
        where: req.user!.role === "REVIEWER" ? { reviewerId: req.user!.id, active: true } : { active: true },
        include: { reviewer: { select: { name: true } } }
      },
      documents: { where: { removedAt: null }, orderBy: { createdAt: "desc" } }
    }
  });
  if (!app) throw new HttpError(404, "Application not found");
  if (req.user!.role === "REVIEWER" && !app.assignments.length) throw new HttpError(403, "Not assigned to this application");
  if (!["ADMIN", "PROGRAM_OFFICER", "REVIEWER"].includes(req.user!.role) && app.applicantId !== req.user!.id) {
    throw new HttpError(403, "Not authorized to view this application");
  }
  res.json(app);
});

router.patch("/:id", async (req, res) => {
  const data = updateSchema.parse(req.body);
  if (!Object.keys(data).length) throw new HttpError(400, "Provide at least one field to update");
  const existing = await prisma.application.findUnique({ where: { id: req.params.id }, select: { id: true, applicantId: true } });
  if (!existing) throw new HttpError(404, "Application not found");
  if (!["ADMIN", "PROGRAM_OFFICER"].includes(req.user!.role) && existing.applicantId !== req.user!.id) {
    throw new HttpError(403, "Not authorized to update this application");
  }
  const updated = await prisma.application.update({ where: { id: existing.id }, data });
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "UPDATE", entityType: "Application", entityId: updated.id, metadata: data as Prisma.InputJsonObject, ipAddress: req.ip }
  });
  res.json(updated);
});

router.delete("/:id", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  await prisma.$transaction(async tx => {
    const app = await tx.application.findUnique({ where: { id: req.params.id }, include: { _count: { select: { assignments: true } } } });
    if (!app) throw new HttpError(404, "Application not found");
    if (app.status !== "DRAFT" || app._count.assignments > 0) {
      throw new HttpError(409, "Only draft applications without reviewer assignments can be deleted");
    }
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "DELETE", entityType: "Application", entityId: app.id, metadata: { referenceCode: app.referenceCode }, ipAddress: req.ip }
    });
    await tx.application.delete({ where: { id: app.id } });
  });
  res.status(204).send();
});

router.patch("/:id/status", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const { status, reason } = z.object({
    status: z.nativeEnum(ApplicationStatus),
    reason: z.string().max(2000).optional()
  }).parse(req.body);
  const updated = await prisma.$transaction(async tx => {
    const app = await tx.application.findUnique({ where: { id: req.params.id } });
    if (!app) throw new HttpError(404, "Application not found");
    if (!canTransitionApplication(app.status, status)) {
      throw new HttpError(409, `Cannot transition application from ${app.status} to ${status}`);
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
      data: { applicationId: app.id, actorId: req.user!.id, event: "COMMENT_ADDED", detail: body.slice(0, 160) }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "COMMENT", entityType: "Application", entityId: app.id, metadata: { isInternal }, ipAddress: req.ip }
    });
    return created;
  });
  res.status(201).json(comment);
});

export default router;
