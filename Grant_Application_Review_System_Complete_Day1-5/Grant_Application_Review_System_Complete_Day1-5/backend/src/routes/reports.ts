import { Router } from "express";
import { prisma } from "../config/db";
import { authenticate, allowRoles } from "../middleware/auth";
const router = Router();
router.use(authenticate, allowRoles("ADMIN", "PROGRAM_OFFICER"));
router.get("/summary", async (_req, res) => {
  const [total, submitted, underReview, approved, rejected, assignments, reviews] = await Promise.all([
    prisma.application.count(), prisma.application.count({ where: { status: "SUBMITTED" } }),
    prisma.application.count({ where: { status: "UNDER_REVIEW" } }), prisma.application.count({ where: { status: "APPROVED" } }),
    prisma.application.count({ where: { status: "REJECTED" } }), prisma.reviewAssignment.count(),
    prisma.review.count()
  ]);
  res.json({ total, submitted, underReview, approved, rejected, assignments, reviews });
});
router.get("/applications.csv", async (_req, res) => {
  const apps = await prisma.application.findMany({ include: { assignments: { include: { reviewer: true, review: true } }, decision: true }, orderBy: { createdAt: "desc" } });
  const quote = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["Reference","Title","Organization","Requested Amount","Status","Reviewer","Score","Recommendation","Decision"].join(",")];
  for (const a of apps) {
    if (!a.assignments.length) rows.push([a.referenceCode,a.title,a.organization,a.requestedAmount,a.status,"","","",a.decision?.decision].map(quote).join(","));
    for (const asn of a.assignments) rows.push([a.referenceCode,a.title,a.organization,a.requestedAmount,a.status,asn.reviewer.name,asn.review?.score,asn.review?.recommendation,a.decision?.decision].map(quote).join(","));
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=grant-application-report.csv");
  res.send(rows.join("\n"));
});
router.get("/individual/:id", async (req, res) => {
  const app = await prisma.application.findUnique({ where: { id: req.params.id }, include: { assignments: { include: { reviewer: { select: { id: true, name: true, email: true } }, review: true } }, decision: true, fundingRound: true } });
  if (!app) return res.status(404).json({ error: "Application not found" });
  const scores = app.assignments.flatMap(a => a.review ? [a.review.score] : []);
  res.json({ application: app, reviewCount: scores.length, averageScore: scores.length ? scores.reduce((x,y)=>x+y,0)/scores.length : null, scoreRange: scores.length ? { min: Math.min(...scores), max: Math.max(...scores) } : null });
});
export default router;
