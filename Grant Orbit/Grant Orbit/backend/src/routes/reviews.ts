import { AssignmentStatus, ConflictStatus, Decision, Prisma, ReviewStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { authenticate, allowRoles } from "../middleware/auth";
import { HttpError } from "../utils/http-error";
import { weightedScore } from "../utils/application-workflow";
import { REQUIRED_REVIEW_CRITERIA } from "../utils/review-criteria";

const router = Router();
router.use(authenticate);

const assignmentSchema = z.object({
  applicationId: z.string().min(1),
  reviewerId: z.string().min(1),
  dueAt: z.string().datetime().optional()
});

async function notifyProgramOfficers(tx: Prisma.TransactionClient, message: string) {
  const officers = await tx.user.findMany({
    where: { role: "PROGRAM_OFFICER", active: true },
    select: { id: true }
  });
  if (officers.length) {
    await tx.notification.createMany({
      data: officers.map(officer => ({ userId: officer.id, type: "SYSTEM" as const, message }))
    });
  }
}

async function createAssignment(
  tx: Prisma.TransactionClient,
  applicationId: string,
  reviewerId: string,
  dueAt: string | undefined,
  actorId: string,
  ipAddress: string | undefined
) {
  const settings = await tx.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
  const [application, reviewer, conflict, workload, priorAssignment] = await Promise.all([
    tx.application.findUnique({ where: { id: applicationId }, select: { id: true, status: true, decision: { select: { id: true } }, fundingRound: { select: { reviewDeadline: true } } } }),
    tx.user.findUnique({ where: { id: reviewerId }, include: { reviewerProfile: true } }),
    tx.conflictOfInterest.findUnique({ where: { reviewerId_applicationId: { reviewerId, applicationId } } }),
    tx.reviewAssignment.count({
      where: { reviewerId, status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] } }
    }),
    tx.reviewAssignment.findUnique({
      where: { applicationId_reviewerId: { applicationId, reviewerId } },
      include: { review: true }
    })
  ]);
  if (!application) throw new HttpError(404, "Application not found");
  if (!reviewer || reviewer.role !== "REVIEWER" || !reviewer.active) throw new HttpError(400, "Selected user is not an active reviewer");
  if (reviewer.reviewerProfile?.available === false) throw new HttpError(409, "Reviewer is unavailable");
  if (conflict) throw new HttpError(409, "Reviewer has declared a conflict of interest for this application");
  if (workload >= Math.min(5, reviewer.reviewerProfile?.maxWorkload ?? settings.defaultReviewerWorkload)) {
    throw new HttpError(409, "Reviewer workload limit reached (maximum five active assignments)");
  }
  if (!["SUBMITTED", "ASSIGNED", "UNDER_REVIEW", "SCREENING", "DECISION_PENDING"].includes(application.status)) {
    throw new HttpError(409, "Applications must be submitted and not yet decided before reviewer assignment");
  }
  if (application.decision) throw new HttpError(409, "Reviewer assignments cannot be added after a funding decision");
  const assignmentDueAt = dueAt
    ? new Date(dueAt)
    : application.fundingRound.reviewDeadline ?? new Date(Date.now() + settings.defaultReviewDueDays * 86400000);
  let assignment;
  if (priorAssignment) {
    throw new HttpError(409, "Reviewer already has an assignment for this application");
  } else {
    assignment = await tx.reviewAssignment.create({
      data: { applicationId, reviewerId, dueAt: assignmentDueAt }
    });
  }
  await tx.notification.create({
    data: { userId: reviewerId, type: "ASSIGNMENT", message: "You have been assigned a grant application for review." }
  });
  await tx.timelineEvent.create({
    data: { applicationId, actorId, event: "REVIEWER_ASSIGNED", detail: `Reviewer ${reviewer.name} assigned` }
  });
  await tx.auditLog.create({
    data: { actorId, action: "ASSIGN_REVIEWER", entityType: "ReviewAssignment", entityId: assignment.id, metadata: { applicationId, reviewerId, dueAt }, ipAddress }
  });
  if (application.status === "SUBMITTED") {
    await tx.application.update({ where: { id: applicationId }, data: { status: "ASSIGNED" } });
    await tx.applicationStatusHistory.create({
      data: { applicationId, previousStatus: application.status, status: "ASSIGNED", actorId, reason: "Reviewer assigned" }
    });
    await tx.timelineEvent.create({ data: { applicationId, actorId, event: "STATUS_CHANGED", detail: "Application moved to ASSIGNED after reviewer assignment" } });
  }
  return assignment;
}

router.get("/reviewers", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (_req, res) => {
  const reviewers = await prisma.user.findMany({
    where: { role: "REVIEWER", active: true },
    select: {
      id: true, name: true, email: true,
      reviewerProfile: { select: { organization: true, expertise: true, experienceYears: true, maxWorkload: true, available: true } },
      assignments: { where: { status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] } }, select: { id: true } }
    },
    orderBy: { name: "asc" }
  });
  res.json(reviewers.map(({ assignments, ...reviewer }) => ({
    ...reviewer,
    maxWorkload: Math.min(5, reviewer.reviewerProfile?.maxWorkload ?? 5),
    currentWorkload: assignments.length
  })));
});

router.patch("/reviewers/:id/profile", allowRoles("ADMIN", "PROGRAM_OFFICER", "REVIEWER"), async (req, res) => {
  if (req.user!.role === "REVIEWER" && req.user!.id !== req.params.id) throw new HttpError(403, "Reviewers may only update their own profile");
  const data = z.object({
    organization: z.string().trim().max(200).nullable().optional(),
    expertise: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
    experienceYears: z.number().int().min(0).max(80).nullable().optional(),
    maxWorkload: z.number().int().min(1).max(50).optional(),
    available: z.boolean().optional()
  }).refine(value => Object.keys(value).length > 0, "Provide at least one profile field").parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, role: true } });
  if (!user || user.role !== "REVIEWER") throw new HttpError(404, "Reviewer not found");
  const settings = await prisma.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
  const profile = await prisma.reviewerProfile.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...data, maxWorkload: data.maxWorkload ?? settings.defaultReviewerWorkload },
    update: data
  });
  res.json(profile);
});

router.get("/workload", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (_req, res) => {
  const reviewers = await prisma.user.findMany({
    where: { role: "REVIEWER", active: true },
    select: {
      id: true, name: true, email: true, reviewerProfile: true,
      assignments: { select: { id: true, status: true, dueAt: true } }
    },
    orderBy: { name: "asc" }
  });
  res.json(reviewers.map(reviewer => ({
    id: reviewer.id,
    name: reviewer.name,
    email: reviewer.email,
    available: reviewer.reviewerProfile?.available ?? true,
    activeAssignments: reviewer.assignments.filter(item => item.status === "INVITED" || item.status === "ACCEPTED").length,
    completedAssignments: reviewer.assignments.filter(item => item.status === "COMPLETED").length,
    overdueAssignments: reviewer.assignments.filter(item => item.dueAt && item.dueAt < new Date() && item.status !== "COMPLETED" && item.status !== "DECLINED").length,
    maxWorkload: Math.min(5, reviewer.reviewerProfile?.maxWorkload ?? 5)
  })));
});

router.post("/assignments", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const data = assignmentSchema.parse(req.body);
  const assignment = await prisma.$transaction(tx =>
    createAssignment(tx, data.applicationId, data.reviewerId, data.dueAt, req.user!.id, req.ip),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
  res.status(201).json(assignment);
});

router.post("/assignments/bulk", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const items = z.array(assignmentSchema).min(1).max(100).parse(req.body.assignments);
  const results: Array<{ ok: boolean; applicationId: string; reviewerId: string; assignment?: unknown; error?: string }> = [];
  for (const item of items) {
    try {
      const assignment = await prisma.$transaction(tx =>
        createAssignment(tx, item.applicationId, item.reviewerId, item.dueAt, req.user!.id, req.ip),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
      results.push({ ok: true, applicationId: item.applicationId, reviewerId: item.reviewerId, assignment });
    } catch (error) {
      if (error instanceof HttpError) {
        results.push({ ok: false, applicationId: item.applicationId, reviewerId: item.reviewerId, error: error.message });
      } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        results.push({ ok: false, applicationId: item.applicationId, reviewerId: item.reviewerId, error: "Reviewer is already assigned to this application" });
      } else {
        throw error;
      }
    }
  }
  const succeeded = results.filter(result => result.ok).length;
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "BULK_ASSIGN", entityType: "ReviewAssignment", entityId: "bulk", metadata: { requested: items.length, succeeded }, ipAddress: req.ip }
  });
  res.json({ results, succeeded, failed: results.length - succeeded });
});

router.post("/assignments/bulk-round", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const input = z.object({
    fundingRoundId: z.string().min(1),
    reviewerIds: z.array(z.string().min(1)).min(1).max(100)
      .refine(ids => new Set(ids).size === ids.length, "Reviewer IDs must be unique"),
    dueAt: z.string().datetime().optional()
  }).parse(req.body);
  const round = await prisma.fundingRound.findUnique({ where: { id: input.fundingRoundId }, select: { id: true } });
  if (!round) throw new HttpError(404, "Funding round not found");
  const applications = await prisma.application.findMany({
    where: {
      fundingRoundId: round.id,
      status: { in: ["SUBMITTED", "ASSIGNED", "UNDER_REVIEW"] },
      decision: null
    },
    select: { id: true, referenceCode: true, title: true },
    orderBy: { submissionDate: "asc" }
  });
  const results: Array<{
    ok: boolean;
    applicationId: string;
    applicationReference: string;
    reviewerId: string;
    assignment?: unknown;
    error?: string;
  }> = [];
  for (const application of applications) {
    for (const reviewerId of input.reviewerIds) {
      try {
        const assignment = await prisma.$transaction(tx =>
          createAssignment(tx, application.id, reviewerId, input.dueAt, req.user!.id, req.ip),
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
        );
        results.push({
          ok: true,
          applicationId: application.id,
          applicationReference: application.referenceCode,
          reviewerId,
          assignment
        });
      } catch (error) {
        if (error instanceof HttpError) {
          results.push({ ok: false, applicationId: application.id, applicationReference: application.referenceCode, reviewerId, error: error.message });
        } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          results.push({ ok: false, applicationId: application.id, applicationReference: application.referenceCode, reviewerId, error: "Reviewer is already assigned to this application" });
        } else {
          throw error;
        }
      }
    }
  }
  const succeeded = results.filter(result => result.ok).length;
  await prisma.auditLog.create({
    data: {
      actorId: req.user!.id,
      action: "BULK_ASSIGN",
      entityType: "ReviewAssignment",
      entityId: "bulk-round",
      metadata: { fundingRoundId: round.id, applications: applications.length, reviewers: input.reviewerIds.length, succeeded, failed: results.length - succeeded },
      ipAddress: req.ip
    }
  });
  res.json({ results, succeeded, failed: results.length - succeeded, applications: applications.length });
});

router.get("/assignments", async (req, res) => {
  const query = z.object({
    status: z.nativeEnum(AssignmentStatus).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25)
  }).parse(req.query);
  const where: Prisma.ReviewAssignmentWhereInput = {
    ...(req.user!.role === "REVIEWER" ? { reviewerId: req.user!.id } : {}),
    ...(query.status ? { status: query.status } : {})
  };
  const [total, items] = await Promise.all([
    prisma.reviewAssignment.count({ where }),
    prisma.reviewAssignment.findMany({
      where, include: {
        application: { select: { id: true, referenceCode: true, title: true, organization: true, status: true } },
        reviewer: { select: { id: true, name: true, email: true } },
        review: { include: { scores: { include: { criterion: true } } } }
      },
      orderBy: [{ dueAt: "asc" }, { assignedAt: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    })
  ]);
  res.json({ items, page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) });
});

router.patch("/assignments/:id/deadline", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const { dueAt } = z.object({ dueAt: z.string().datetime() }).parse(req.body);
  const assignment = await prisma.reviewAssignment.findUnique({
    where: { id: req.params.id },
    include: { application: { select: { id: true } }, reviewer: { select: { name: true } }, review: true }
  });
  if (!assignment) throw new HttpError(404, "Review assignment not found");
  if (assignment.status === AssignmentStatus.COMPLETED || assignment.review?.status === ReviewStatus.SUBMITTED) {
    throw new HttpError(409, "A completed review's deadline cannot be changed");
  }
  if (assignment.status === AssignmentStatus.DECLINED) throw new HttpError(409, "A declined assignment's deadline cannot be changed");
  const updated = await prisma.$transaction(async tx => {
    const result = await tx.reviewAssignment.update({ where: { id: assignment.id }, data: { dueAt: new Date(dueAt) } });
    await tx.timelineEvent.create({
      data: { applicationId: assignment.application.id, actorId: req.user!.id, event: "REVIEW_DEADLINE_CHANGED", detail: `${assignment.reviewer.name}'s review due date changed to ${new Date(dueAt).toISOString()}` }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "REVIEW_DEADLINE_CHANGED", entityType: "ReviewAssignment", entityId: assignment.id, metadata: { previousDueAt: assignment.dueAt, dueAt }, ipAddress: req.ip }
    });
    return result;
  });
  res.json(updated);
});

router.delete("/assignments/:id", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const assignment = await prisma.reviewAssignment.findUnique({
    where: { id: req.params.id },
    include: { application: { select: { id: true } }, reviewer: { select: { name: true } }, review: true }
  });
  if (!assignment) throw new HttpError(404, "Review assignment not found");
  if (assignment.status === AssignmentStatus.COMPLETED || assignment.review?.status === ReviewStatus.SUBMITTED) {
    throw new HttpError(409, "Completed reviewer assignments cannot be removed");
  }
  if (assignment.status === AssignmentStatus.DECLINED) throw new HttpError(409, "This assignment is already inactive");
  await prisma.$transaction(async tx => {
    await tx.reviewAssignment.update({ where: { id: assignment.id }, data: { status: AssignmentStatus.DECLINED } });
    await tx.timelineEvent.create({
      data: { applicationId: assignment.application.id, actorId: req.user!.id, event: "REVIEWER_ASSIGNMENT_REMOVED", detail: `Assignment removed for ${assignment.reviewer.name}` }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "REMOVE_REVIEWER_ASSIGNMENT", entityType: "ReviewAssignment", entityId: assignment.id, metadata: { applicationId: assignment.application.id, reviewerId: assignment.reviewerId }, ipAddress: req.ip }
    });
  });
  res.status(204).send();
});

router.get("/assignments/:id", async (req, res) => {
  const assignment = await prisma.reviewAssignment.findUnique({
    where: { id: req.params.id },
    include: { application: true, review: { include: { scores: { include: { criterion: true } } } }, reviewer: { select: { id: true, name: true, email: true } } }
  });
  if (!assignment) throw new HttpError(404, "Assignment not found");
  if (req.user!.role === "REVIEWER" && assignment.reviewerId !== req.user!.id) throw new HttpError(403, "Not authorized to view this assignment");
  res.json(assignment);
});

router.post("/conflicts", allowRoles("REVIEWER"), async (req, res) => {
  const data = z.object({ applicationId: z.string().min(1), reason: z.string().trim().min(5).max(5000) }).parse(req.body);
  const conflict = await prisma.$transaction(async tx => {
    const assignment = await tx.reviewAssignment.findUnique({
      where: { applicationId_reviewerId: { applicationId: data.applicationId, reviewerId: req.user!.id } },
      include: { review: true, application: { select: { referenceCode: true } } }
    });
    if (!assignment) throw new HttpError(403, "Only assigned reviewers may declare a conflict");
    if (assignment.review?.status === ReviewStatus.SUBMITTED) throw new HttpError(409, "A conflict cannot be declared after submitting a review");
    const result = await tx.conflictOfInterest.upsert({
      where: { reviewerId_applicationId: { reviewerId: req.user!.id, applicationId: data.applicationId } },
      update: { reason: data.reason, active: true, status: ConflictStatus.CONFIRMED, reportedById: req.user!.id, resolvedById: null, resolvedAt: null, resolutionNotes: null },
      create: { reviewerId: req.user!.id, applicationId: data.applicationId, reason: data.reason, reportedById: req.user!.id }
    });
    await tx.reviewAssignment.update({
      where: { id: assignment.id },
      data: { status: AssignmentStatus.DECLINED, declineReason: "Conflict of interest declared" }
    });
    await tx.timelineEvent.create({ data: { applicationId: data.applicationId, actorId: req.user!.id, event: "CONFLICT_DECLARED", detail: "Reviewer declared a conflict of interest" } });
    await tx.auditLog.create({ data: { actorId: req.user!.id, action: "CONFLICT_DECLARED", entityType: "Application", entityId: data.applicationId, ipAddress: req.ip } });
    await notifyProgramOfficers(tx, `A reviewer declared a conflict of interest for application ${assignment.application.referenceCode}: ${data.reason}`);
    return result;
  });
  res.status(201).json(conflict);
});

router.patch("/conflicts/:id/resolve", allowRoles("PROGRAM_OFFICER"), async (req, res) => {
  const { resolutionNotes } = z.object({ resolutionNotes: z.string().trim().min(5).max(5000) }).parse(req.body);
  const conflict = await prisma.$transaction(async tx => {
    const existing = await tx.conflictOfInterest.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new HttpError(404, "Conflict declaration not found");
    if (!existing.active) throw new HttpError(409, "Conflict declaration is already resolved");
    const resolved = await tx.conflictOfInterest.update({
      where: { id: existing.id },
      data: { active: false, status: ConflictStatus.RESOLVED, resolvedById: req.user!.id, resolvedAt: new Date(), resolutionNotes }
    });
    await tx.timelineEvent.create({ data: { applicationId: existing.applicationId, actorId: req.user!.id, event: "CONFLICT_RESOLVED", detail: "Conflict declaration resolved" } });
    await tx.auditLog.create({ data: { actorId: req.user!.id, action: "CONFLICT_RESOLVED", entityType: "Application", entityId: existing.applicationId, ipAddress: req.ip } });
    return resolved;
  });
  res.json(conflict);
});

router.post("/assignments/:id/accept", allowRoles("REVIEWER"), async (req, res) => {
  z.object({ noConflict: z.literal(true) }).parse(req.body);
  const updated = await prisma.$transaction(async tx => {
    const assignment = await tx.reviewAssignment.findFirst({ where: { id: req.params.id, reviewerId: req.user!.id } });
    if (!assignment) throw new HttpError(404, "Assignment not found");
    const conflict = await tx.conflictOfInterest.findUnique({
      where: { reviewerId_applicationId: { reviewerId: req.user!.id, applicationId: assignment.applicationId } }
    });
    if (conflict?.active) throw new HttpError(409, "Assignment cannot be accepted while a conflict is active");
    const result = await tx.reviewAssignment.updateMany({
      where: { id: assignment.id, status: AssignmentStatus.INVITED },
      data: { status: AssignmentStatus.ACCEPTED, acceptedAt: new Date() }
    });
    if (!result.count) throw new HttpError(409, "Assignment is no longer awaiting acceptance");
    await tx.timelineEvent.create({
      data: {
        applicationId: assignment.applicationId,
        actorId: req.user!.id,
        event: "ASSIGNMENT_ACCEPTED",
        detail: "Reviewer confirmed no conflict of interest and accepted the assignment"
      }
    });
    return tx.reviewAssignment.findUniqueOrThrow({ where: { id: assignment.id } });
  });
  res.json(updated);
});

router.post("/assignments/:id/decline", allowRoles("REVIEWER"), async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(5).max(5000) }).parse(req.body);
  const updated = await prisma.$transaction(async tx => {
    const assignment = await tx.reviewAssignment.findFirst({
      where: { id: req.params.id, reviewerId: req.user!.id },
      include: { application: { select: { referenceCode: true } }, review: true }
    });
    if (!assignment) throw new HttpError(404, "Assignment not found");
    if (assignment.status !== AssignmentStatus.INVITED && assignment.status !== AssignmentStatus.ACCEPTED) {
      throw new HttpError(409, "Only an active assignment may be declined");
    }
    if (assignment.review?.status === ReviewStatus.SUBMITTED) {
      throw new HttpError(409, "A submitted review cannot be declined");
    }
    const result = await tx.reviewAssignment.updateMany({
      where: { id: assignment.id, status: assignment.status },
      data: { status: AssignmentStatus.DECLINED, declineReason: reason }
    });
    if (!result.count) throw new HttpError(409, "Assignment status changed; reload and try again");
    await tx.timelineEvent.create({
      data: { applicationId: assignment.applicationId, actorId: req.user!.id, event: "ASSIGNMENT_DECLINED", detail: reason }
    });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "DECLINE_ASSIGNMENT", entityType: "ReviewAssignment", entityId: assignment.id, metadata: { reason }, ipAddress: req.ip }
    });
    await notifyProgramOfficers(tx, `A reviewer declined the assignment for application ${assignment.application.referenceCode}: ${reason}`);
    return tx.reviewAssignment.findUniqueOrThrow({ where: { id: assignment.id } });
  });
  res.json(updated);
});

const reviewFields = z.object({
  recommendation: z.enum(["STRONGLY_RECOMMEND", "RECOMMEND", "NEUTRAL", "DO_NOT_RECOMMEND"]).optional(),
  strengths: z.string().trim().min(5).max(10000).optional(),
  concerns: z.string().trim().min(5).max(10000).optional(),
  comments: z.string().trim().min(5).max(10000).optional(),
  scores: z.array(z.object({
    criterionId: z.string().min(1),
    score: z.number().int().min(1).max(5).optional(),
    comments: z.string().trim().min(1).max(5000).optional()
  }).refine(value => value.score !== undefined || value.comments !== undefined, "Enter a score or comment for each criterion")).max(3).optional()
});

async function saveReview(
  assignmentId: string,
  reviewerId: string,
  input: z.infer<typeof reviewFields>,
  submit: boolean,
  ipAddress: string | undefined
) {
  return prisma.$transaction(async tx => {
    const assignment = await tx.reviewAssignment.findFirst({
      where: { id: assignmentId, reviewerId },
      select: {
        id: true, applicationId: true, reviewerId: true, status: true, dueAt: true,
        application: { select: { id: true, fundingRoundId: true } },
        review: true
      }
    });
    if (!assignment) throw new HttpError(404, "Assignment not found");
    if (assignment.status !== AssignmentStatus.ACCEPTED) {
      throw new HttpError(409, "This assignment is no longer available for review");
    }
    const conflict = await tx.conflictOfInterest.findUnique({
      where: { reviewerId_applicationId: { reviewerId, applicationId: assignment.applicationId } }
    });
    if (conflict?.active) throw new HttpError(409, "Review blocked due to declared conflict of interest");
    if (assignment.review?.status === ReviewStatus.SUBMITTED) throw new HttpError(409, "Submitted reviews cannot be changed");
    if (submit && assignment.dueAt && assignment.dueAt < new Date()) throw new HttpError(409, "The review deadline has passed");

    const criteria = await tx.reviewCriterion.findMany({
      where: {
        fundingRoundId: assignment.application.fundingRoundId,
        name: { in: REQUIRED_REVIEW_CRITERIA.map(criterion => criterion.name) }
      }
    });
    if (criteria.length !== REQUIRED_REVIEW_CRITERIA.length) {
      throw new HttpError(409, "This funding round is missing one or more required review criteria");
    }
    const criteriaById = new Map(criteria.map(criterion => [criterion.id, criterion]));
    let calculatedScore: number | undefined;
    if (input.scores) {
      if (new Set(input.scores.map(score => score.criterionId)).size !== input.scores.length) {
        throw new HttpError(400, "Each evaluation criterion may be scored only once");
      }
      if (input.scores.some(score => !criteriaById.has(score.criterionId))) {
        throw new HttpError(400, "Only Impact, Feasibility, and Budget Justification may be scored");
      }
    }
    if (submit) {
      const scoreById = new Map((input.scores ?? []).map(score => [score.criterionId, score]));
      if (criteria.some(criterion => {
        const score = scoreById.get(criterion.id);
        return score?.score === undefined || !score.comments?.trim();
      }) || scoreById.size !== criteria.length) {
        throw new HttpError(400, "Submit a score from 1 to 5 and a comment for Impact, Feasibility, and Budget Justification");
      }
      calculatedScore = weightedScore(criteria.map(criterion => ({
        score: scoreById.get(criterion.id)!.score!,
        maxScore: 5,
        weight: 1
      }))) ?? undefined;
    }

    const reviewData = {
      score: calculatedScore,
      recommendation: input.recommendation,
      strengths: input.strengths,
      concerns: input.concerns,
      comments: input.comments,
      status: submit ? ReviewStatus.SUBMITTED : ReviewStatus.DRAFT,
      submittedAt: submit ? new Date() : null
    };
    const review = assignment.review
      ? await tx.review.update({ where: { id: assignment.review.id }, data: reviewData })
      : await tx.review.create({ data: { ...reviewData, assignmentId } });

    if (input.scores) {
      await tx.reviewScore.deleteMany({ where: { reviewId: review.id } });
      await tx.reviewScore.createMany({
        data: input.scores.map(score => ({
          reviewId: review.id,
          criterionId: score.criterionId,
          score: score.score ?? null,
          comments: score.comments
        }))
      });
    }
    if (submit) {
      await tx.reviewAssignment.update({ where: { id: assignmentId }, data: { status: AssignmentStatus.COMPLETED } });
      await tx.timelineEvent.create({ data: { applicationId: assignment.applicationId, actorId: reviewerId, event: "REVIEW_SUBMITTED", detail: `Review submitted with score ${calculatedScore}` } });
      await tx.auditLog.create({ data: { actorId: reviewerId, action: "SUBMIT_REVIEW", entityType: "Review", entityId: review.id, metadata: { score: calculatedScore }, ipAddress } });
      const settings = await tx.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
      const outstandingAssignments = await tx.reviewAssignment.count({
        where: { applicationId: assignment.applicationId, status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] } }
      });
      const completedReviews = await tx.review.count({
        where: { assignment: { applicationId: assignment.applicationId, status: AssignmentStatus.COMPLETED }, status: ReviewStatus.SUBMITTED }
      });
      if (!outstandingAssignments && completedReviews >= settings.minimumSubmittedReviews) {
        const application = await tx.application.findUnique({
          where: { id: assignment.applicationId },
          select: { status: true }
        });
        if (application?.status === "UNDER_REVIEW") {
          await tx.timelineEvent.create({
            data: { applicationId: assignment.applicationId, actorId: reviewerId, event: "DECISION_READY", detail: `${completedReviews} completed reviews are available for the funding decision` }
          });
        }
      }
      const staff = await tx.user.findMany({ where: { role: { in: ["ADMIN", "PROGRAM_OFFICER"] }, active: true }, select: { id: true } });
      if (staff.length) {
        await tx.notification.createMany({
          data: staff.map(user => ({ userId: user.id, type: "SYSTEM" as const, message: "A reviewer submitted an application review." }))
        });
      }
    } else {
      await tx.timelineEvent.create({ data: { applicationId: assignment.applicationId, actorId: reviewerId, event: "REVIEW_DRAFT_SAVED" } });
    }
    return tx.review.findUniqueOrThrow({
      where: { id: review.id },
      include: { scores: { include: { criterion: true } } }
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

router.put("/assignments/:id/draft", allowRoles("REVIEWER"), async (req, res) => {
  const input = reviewFields.partial().parse(req.body);
  const review = await saveReview(req.params.id, req.user!.id, input, false, req.ip);
  res.json(review);
});

router.post("/assignments/:id/submit", allowRoles("REVIEWER"), async (req, res) => {
  const input = reviewFields.parse(req.body);
  const review = await saveReview(req.params.id, req.user!.id, input, true, req.ip);
  res.status(201).json(review);
});

router.get("/applications/:id/decision-history", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const application = await prisma.application.findUnique({ where: { id: req.params.id }, select: { id: true } });
  if (!application) throw new HttpError(404, "Application not found");
  res.json(await prisma.applicationDecisionHistory.findMany({
    where: { applicationId: application.id },
    include: { decidedBy: { select: { id: true, name: true, role: true } } },
    orderBy: { decidedAt: "desc" }
  }));
});

router.post("/applications/:id/decision", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const data = z.object({
    decision: z.nativeEnum(Decision),
    rationale: z.string().trim().min(10).max(10000)
  }).parse(req.body);
  const result = await prisma.$transaction(async tx => {
    const settings = await tx.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
    const app = await tx.application.findUnique({
      where: { id: req.params.id },
      include: { assignments: { include: { review: true } }, decision: true }
    });
    if (!app) throw new HttpError(404, "Application not found");
    if (app.decision) {
      throw new HttpError(409, "A final funding decision is already recorded");
    }
    if (app.status !== "UNDER_REVIEW" && app.status !== "DECISION_PENDING") {
      throw new HttpError(409, "Application must be under review before recording a funding decision");
    }
    const completedReviewCount = app.assignments.filter(assignment =>
      assignment.status === AssignmentStatus.COMPLETED && assignment.review?.status === ReviewStatus.SUBMITTED
    ).length;
    if (completedReviewCount < settings.minimumSubmittedReviews) {
      throw new HttpError(409, `At least ${settings.minimumSubmittedReviews} completed reviews are required before a decision`);
    }
    const status = "DECIDED";
    const decision = await tx.applicationDecision.create({
      data: { ...data, applicationId: app.id, decidedById: req.user!.id }
    });
    await tx.applicationDecisionHistory.create({
      data: { applicationId: app.id, decisionId: decision.id, ...data, decidedById: req.user!.id }
    });
    await tx.application.update({ where: { id: app.id }, data: { status } });
    await tx.applicationStatusHistory.create({
      data: { applicationId: app.id, previousStatus: app.status, status, actorId: req.user!.id, reason: data.rationale }
    });
    await tx.timelineEvent.create({ data: { applicationId: app.id, actorId: req.user!.id, event: "DECISION_RECORDED", detail: data.decision } });
    await tx.auditLog.create({
      data: { actorId: req.user!.id, action: "DECISION", entityType: "Application", entityId: app.id, metadata: data, ipAddress: req.ip }
    });
    const recipients = new Set([app.applicantId, ...app.assignments.map(assignment => assignment.reviewerId)]);
    await tx.notification.createMany({
      data: [...recipients].map(userId => ({ userId, type: "DECISION" as const, message: `A funding decision was recorded: ${data.decision}.` }))
    });
    return { decision, status };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  res.json(result);
});

export default router;
