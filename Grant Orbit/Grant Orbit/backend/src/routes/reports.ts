import { ApplicationStatus, AssignmentStatus, ReviewStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { authenticate, allowRoles } from "../middleware/auth";
import { averageScore } from "../utils/scoring";
import { HttpError } from "../utils/http-error";
import { createOverdueReviewAlerts } from "../utils/deadline-reminders";

const router = Router();
router.use(authenticate);

router.get("/summary", async (req, res) => {
  if (req.user!.role === "REVIEWER") {
    const now = new Date();
    const [assignments, pendingReviews, submittedReviews, overdueReviews, approved] = await Promise.all([
      prisma.reviewAssignment.count({ where: { reviewerId: req.user!.id } }),
      prisma.reviewAssignment.count({ where: { reviewerId: req.user!.id, status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] } } }),
      prisma.review.count({ where: { assignment: { reviewerId: req.user!.id }, status: ReviewStatus.SUBMITTED } }),
      prisma.reviewAssignment.count({
        where: {
          reviewerId: req.user!.id,
          status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] },
          dueAt: { lt: now }
        }
      }),
      prisma.reviewAssignment.count({ where: { reviewerId: req.user!.id, application: { status: "APPROVED" } } })
    ]);
    return res.json({
      total: assignments,
      submitted: 0,
      underReview: pendingReviews,
      approved,
      rejected: 0,
      assignments,
      reviews: submittedReviews,
      pendingReviews,
      overdueReviews
    });
  }
  if (!["ADMIN", "PROGRAM_OFFICER"].includes(req.user!.role)) throw new HttpError(403, "Insufficient permissions");
  const [total, submitted, underReview, approved, rejected, assignments, reviews] = await Promise.all([
    prisma.application.count(),
    prisma.application.count({ where: { status: "SUBMITTED" } }),
    prisma.application.count({ where: { status: { in: ["UNDER_REVIEW", "DECISION_PENDING"] } } }),
    prisma.application.count({ where: { status: "APPROVED" } }),
    prisma.application.count({ where: { status: "REJECTED" } }),
    prisma.reviewAssignment.count(),
    prisma.review.count({ where: { status: ReviewStatus.SUBMITTED } })
  ]);
  res.json({ total, submitted, underReview, approved, rejected, assignments, reviews });
});

router.get("/officer-dashboard", allowRoles("PROGRAM_OFFICER"), async (req, res) => {
  const ownerId = req.user!.id;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const currentWeekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  currentWeekStart.setUTCDate(currentWeekStart.getUTCDate() - ((currentWeekStart.getUTCDay() + 6) % 7));
  const firstWeekStart = new Date(currentWeekStart);
  firstWeekStart.setUTCDate(firstWeekStart.getUTCDate() - 7 * 7);
  await createOverdueReviewAlerts();
  const settings = await prisma.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
  const openWhere = {
    applicantId: ownerId,
    status: { notIn: [ApplicationStatus.ARCHIVED, ApplicationStatus.DECIDED, ApplicationStatus.APPROVED, ApplicationStatus.REJECTED, ApplicationStatus.WITHDRAWN] }
  };
  const [openApplications, pendingReviews, overdueAlerts, readyCandidates, statuses, rounds, requestedByRound, statusByRound, requestedThisMonth, recentDecisions] = await Promise.all([
    prisma.application.count({ where: openWhere }),
    prisma.reviewAssignment.count({
      where: {
        application: { applicantId: ownerId },
        status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] }
      }
    }),
    prisma.notification.count({
      where: { userId: ownerId, readAt: null, dedupeKey: { startsWith: "overdue-review:" } }
    }),
    prisma.application.findMany({
      where: { applicantId: ownerId, status: ApplicationStatus.UNDER_REVIEW },
      select: {
        assignments: {
          select: { status: true, review: { select: { status: true } } }
        }
      }
    }),
    prisma.application.groupBy({
      by: ["status"],
      where: { applicantId: ownerId, status: { not: ApplicationStatus.ARCHIVED } },
      _count: { _all: true }
    }),
    prisma.fundingRound.findMany({
      orderBy: { opensAt: "desc" },
      select: { id: true, name: true, status: true, budget: true, opensAt: true, closesAt: true }
    }),
    prisma.application.groupBy({
      by: ["fundingRoundId"],
      where: { applicantId: ownerId, status: { not: ApplicationStatus.ARCHIVED } },
      _count: { _all: true },
      _sum: { requestedAmount: true }
    }),
    prisma.application.groupBy({
      by: ["fundingRoundId", "status"],
      where: { applicantId: ownerId, status: { not: ApplicationStatus.ARCHIVED } },
      _count: { _all: true }
    }),
    prisma.application.aggregate({
      where: { applicantId: ownerId, createdAt: { gte: monthStart } },
      _sum: { requestedAmount: true }
    }),
    prisma.applicationDecision.findMany({
      where: { decidedAt: { gte: firstWeekStart }, application: { applicantId: ownerId } },
      select: { decidedAt: true }
    })
  ]);
  const statusByRoundMap = new Map<string, Array<{ status: string; count: number }>>();
  for (const item of statusByRound) {
    const list = statusByRoundMap.get(item.fundingRoundId) ?? [];
    list.push({ status: item.status, count: item._count._all });
    statusByRoundMap.set(item.fundingRoundId, list);
  }
  const totalsByRound = new Map(requestedByRound.map(item => [
    item.fundingRoundId,
    { applications: item._count._all, requestedAmount: item._sum.requestedAmount?.toString() ?? "0" }
  ]));
  const decisionReadyApplications = readyCandidates.filter(application => {
    const completed = application.assignments.filter(assignment =>
      assignment.status === AssignmentStatus.COMPLETED && assignment.review?.status === ReviewStatus.SUBMITTED
    ).length;
    return completed >= settings.minimumSubmittedReviews;
  }).length;
  const decidedPerWeek = Array.from({ length: 8 }, (_, index) => {
    const weekStart = new Date(firstWeekStart);
    weekStart.setUTCDate(weekStart.getUTCDate() + index * 7);
    return { weekOf: weekStart.toISOString().slice(0, 10), count: 0 };
  });
  for (const decision of recentDecisions) {
    const weekIndex = Math.floor((decision.decidedAt.getTime() - firstWeekStart.getTime()) / (7 * 24 * 60 * 60 * 1000));
    if (weekIndex >= 0 && weekIndex < decidedPerWeek.length) decidedPerWeek[weekIndex].count += 1;
  }
  res.json({
    openApplications,
    pendingReviews,
    overdueAlerts,
    decisionReadyApplications,
    requestedThisMonth: requestedThisMonth._sum.requestedAmount?.toString() ?? "0",
    decidedPerWeek,
    applicationStatus: statuses.map(item => ({ status: item.status, count: item._count._all })),
    roundAnalytics: rounds.map(round => ({
      ...round,
      budget: round.budget.toString(),
      ...(totalsByRound.get(round.id) ?? { applications: 0, requestedAmount: "0" }),
      applicationStatus: statusByRoundMap.get(round.id) ?? []
    }))
  });
});

router.get("/program-officers", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (_req, res) => {
  const officers = await prisma.user.findMany({
    where: { role: "PROGRAM_OFFICER", active: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" }
  });
  res.json(officers);
});

router.get("/applications/status", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (_req, res) => {
  const grouped = await prisma.application.groupBy({ by: ["status"], _count: { _all: true } });
  res.json(grouped.map(item => ({ status: item.status, count: item._count._all })));
});

router.get("/reviewers/performance", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (_req, res) => {
  const reviewers = await prisma.user.findMany({
    where: { role: "REVIEWER", active: true },
    select: {
      id: true, name: true, email: true, reviewerProfile: true,
      assignments: { select: { status: true, dueAt: true, review: { select: { score: true, submittedAt: true } } } }
    },
    orderBy: { name: "asc" }
  });
  res.json(reviewers.map(reviewer => {
    const completed = reviewer.assignments.filter(assignment => assignment.status === AssignmentStatus.COMPLETED);
    const scores = completed.flatMap(assignment => assignment.review?.score == null ? [] : [assignment.review.score]);
    return {
      id: reviewer.id,
      name: reviewer.name,
      email: reviewer.email,
      available: reviewer.reviewerProfile?.available ?? true,
      totalAssignments: reviewer.assignments.length,
      pendingAssignments: reviewer.assignments.filter(assignment => assignment.status === AssignmentStatus.INVITED || assignment.status === AssignmentStatus.ACCEPTED).length,
      completedReviews: completed.length,
      overdueAssignments: reviewer.assignments.filter(assignment =>
        assignment.dueAt && assignment.dueAt < new Date() && assignment.status !== AssignmentStatus.COMPLETED && assignment.status !== AssignmentStatus.DECLINED
      ).length,
      averageScore: averageScore(scores)
    };
  }));
});

function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

router.get("/applications.csv", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (_req, res) => {
  const apps = await prisma.application.findMany({
    include: { assignments: { include: { reviewer: true, review: true } }, decision: true },
    orderBy: { createdAt: "desc" }
  });
  const rows = [["Reference", "Title", "Organization", "Requested Amount", "Status", "Reviewer", "Score", "Recommendation", "Decision"].join(",")];
  for (const app of apps) {
    if (!app.assignments.length) {
      rows.push([app.referenceCode, app.title, app.organization, app.requestedAmount, app.status, "", "", "", app.decision?.decision].map(csvCell).join(","));
    }
    for (const assignment of app.assignments) {
      const submittedReview = assignment.status === AssignmentStatus.COMPLETED && assignment.review?.status === ReviewStatus.SUBMITTED
        ? assignment.review
        : null;
      rows.push([
        app.referenceCode, app.title, app.organization, app.requestedAmount, app.status,
        assignment.reviewer.name, submittedReview?.score, submittedReview?.recommendation, app.decision?.decision
      ].map(csvCell).join(","));
    }
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=grant-application-report.csv");
  res.send(`\uFEFF${rows.join("\r\n")}`);
});

router.get("/individual/:id", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const app = await prisma.application.findUnique({
    where: { id: req.params.id },
    include: {
      assignments: {
        include: {
          reviewer: { select: { id: true, name: true, email: true } },
          review: { include: { scores: { include: { criterion: true } } } }
        }
      },
      decision: true,
      fundingRound: true,
      statusHistory: { include: { actor: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } }
    }
  });
  if (!app) throw new HttpError(404, "Application not found");
  const scores = app.assignments.flatMap(assignment =>
    assignment.status !== AssignmentStatus.COMPLETED || assignment.review?.status !== ReviewStatus.SUBMITTED || assignment.review.score == null
      ? []
      : [assignment.review.score]
  );
  res.json({
    application: app,
    reviewCount: scores.length,
    averageScore: averageScore(scores),
    scoreRange: scores.length ? { min: Math.min(...scores), max: Math.max(...scores) } : null
  });
});

router.get("/audit", allowRoles("ADMIN"), async (req, res) => {
  const query = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    entityType: z.string().max(100).optional(),
    entityId: z.string().max(100).optional()
  }).parse(req.query);
  const where = {
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.entityId ? { entityId: query.entityId } : {})
  };
  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where, include: { actor: { select: { id: true, name: true, email: true, role: true } } },
      orderBy: { createdAt: "desc" }, skip: (query.page - 1) * query.pageSize, take: query.pageSize
    })
  ]);
  res.json({ items, page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) });
});

export default router;
