import { AssignmentStatus, ReviewStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { authenticate, allowRoles } from "../middleware/auth";
import { averageScore } from "../utils/scoring";
import { HttpError } from "../utils/http-error";

const router = Router();
router.use(authenticate);

router.get("/summary", async (req, res) => {
  if (req.user!.role === "REVIEWER") {
    const [assignments, submittedReviews, approved] = await Promise.all([
      prisma.reviewAssignment.count({ where: { reviewerId: req.user!.id, status: { not: AssignmentStatus.DECLINED } } }),
      prisma.review.count({ where: { assignment: { reviewerId: req.user!.id }, status: ReviewStatus.SUBMITTED } }),
      prisma.reviewAssignment.count({ where: { reviewerId: req.user!.id, application: { status: "APPROVED" } } })
    ]);
    return res.json({
      total: assignments,
      submitted: 0,
      underReview: Math.max(assignments - submittedReviews, 0),
      approved,
      rejected: 0,
      assignments,
      reviews: submittedReviews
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
      rows.push([
        app.referenceCode, app.title, app.organization, app.requestedAmount, app.status,
        assignment.reviewer.name, assignment.review?.score, assignment.review?.recommendation, app.decision?.decision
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
  const scores = app.assignments.flatMap(assignment => assignment.review?.score == null ? [] : [assignment.review.score]);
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
