import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { authenticate, allowRoles } from "../middleware/auth";
import { recordAudit, timeline } from "../utils/audit";
const router = Router();
router.use(authenticate);

const assignmentSchema = z.object({ applicationId: z.string(), reviewerId: z.string(), dueAt: z.string().datetime().optional() });
async function assign(applicationId: string, reviewerId: string, dueAt?: string, actorId?: string) {
  const conflict = await prisma.conflictOfInterest.findFirst({ where: { applicationId, reviewerId, active: true } });
  if (conflict) throw new Error(`Conflict of interest: ${reviewerId} cannot review ${applicationId}`);
  const reviewer = await prisma.user.findUnique({ where: { id: reviewerId } });
  if (!reviewer || reviewer.role !== "REVIEWER" || !reviewer.active) throw new Error("Selected user is not an active reviewer");
  const assignment = await prisma.reviewAssignment.create({ data: { applicationId, reviewerId, dueAt: dueAt ? new Date(dueAt) : null } });
  await prisma.notification.create({ data: { userId: reviewerId, type: "ASSIGNMENT", message: "You have been assigned a grant application for review." } });
  await timeline(applicationId, actorId, "REVIEWER_ASSIGNED", `Reviewer ${reviewer.name} assigned`);
  return assignment;
}
router.get("/reviewers", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (_req, res) => {
  res.json(await prisma.user.findMany({ where: { role: "REVIEWER", active: true }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }));
});
router.post("/assignments", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const data = assignmentSchema.parse(req.body);
  const result = await assign(data.applicationId, data.reviewerId, data.dueAt, req.user!.id);
  await recordAudit(req.user!.id, "ASSIGN_REVIEWER", "ReviewAssignment", result.id, data, req.ip);
  res.status(201).json(result);
});
router.post("/assignments/bulk", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const items = z.array(assignmentSchema).min(1).max(100).parse(req.body.assignments);
  const results: any[] = [];
  for (const item of items) {
    try { results.push({ ok: true, assignment: await assign(item.applicationId, item.reviewerId, item.dueAt, req.user!.id) }); }
    catch (e) { results.push({ ok: false, applicationId: item.applicationId, reviewerId: item.reviewerId, error: e instanceof Error ? e.message : "Assignment failed" }); }
  }
  await recordAudit(req.user!.id, "BULK_ASSIGN", "ReviewAssignment", "bulk", { requested: items.length, succeeded: results.filter(r => r.ok).length }, req.ip);
  res.json({ results, succeeded: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length });
});
router.post("/conflicts", async (req, res) => {
  const data = z.object({ applicationId: z.string(), reason: z.string().min(5) }).parse(req.body);
  const assignment = await prisma.reviewAssignment.findUnique({ where: { applicationId_reviewerId: { applicationId: data.applicationId, reviewerId: req.user!.id } } });
  if (req.user!.role !== "REVIEWER" && !assignment) return res.status(403).json({ error: "Only assigned reviewers may declare a conflict" });
  const conflict = await prisma.conflictOfInterest.upsert({
    where: { reviewerId_applicationId: { reviewerId: req.user!.id, applicationId: data.applicationId } },
    update: { reason: data.reason, active: true, reportedById: req.user!.id },
    create: { reviewerId: req.user!.id, applicationId: data.applicationId, reason: data.reason, reportedById: req.user!.id }
  });
  await timeline(data.applicationId, req.user!.id, "CONFLICT_DECLARED", "Reviewer declared a conflict of interest");
  return res.status(201).json(conflict);
});
router.post("/assignments/:id/accept", allowRoles("REVIEWER"), async (req, res) => {
  const a = await prisma.reviewAssignment.findFirst({ where: { id: req.params.id, reviewerId: req.user!.id } });
  if (!a) return res.status(404).json({ error: "Assignment not found" });
  const updated = await prisma.reviewAssignment.update({ where: { id: a.id }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
  await timeline(a.applicationId, req.user!.id, "ASSIGNMENT_ACCEPTED");
  res.json(updated);
});
router.post("/assignments/:id/submit", allowRoles("REVIEWER"), async (req, res) => {
  const data = z.object({ score: z.number().int().min(0).max(100), recommendation: z.enum(["STRONGLY_RECOMMEND","RECOMMEND","NEUTRAL","DO_NOT_RECOMMEND"]), strengths: z.string().min(5), concerns: z.string().min(5), comments: z.string().min(5) }).parse(req.body);
  const assignment = await prisma.reviewAssignment.findFirst({ where: { id: req.params.id, reviewerId: req.user!.id } });
  if (!assignment) return res.status(404).json({ error: "Assignment not found" });
  const conflict = await prisma.conflictOfInterest.findFirst({ where: { applicationId: assignment.applicationId, reviewerId: req.user!.id, active: true } });
  if (conflict) return res.status(409).json({ error: "Review blocked due to declared conflict of interest" });
  const review = await prisma.review.upsert({ where: { assignmentId: assignment.id }, update: data, create: { ...data, assignmentId: assignment.id } });
  await prisma.reviewAssignment.update({ where: { id: assignment.id }, data: { status: "COMPLETED" } });
  await timeline(assignment.applicationId, req.user!.id, "REVIEW_SUBMITTED", `Review submitted with score ${data.score}`);
  await recordAudit(req.user!.id, "SUBMIT_REVIEW", "Review", review.id, { score: data.score }, req.ip);
  res.status(201).json(review);
});
router.post("/applications/:id/decision", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const data = z.object({ decision: z.enum(["APPROVED","REJECTED","WAITLISTED","REVISION_REQUESTED"]), rationale: z.string().min(10) }).parse(req.body);
  const decision = await prisma.applicationDecision.upsert({ where: { applicationId: req.params.id }, update: { ...data, decidedById: req.user!.id }, create: { ...data, applicationId: req.params.id, decidedById: req.user!.id } });
  const status = data.decision === "APPROVED" ? "APPROVED" : data.decision === "REJECTED" ? "REJECTED" : data.decision === "REVISION_REQUESTED" ? "REVISION_REQUESTED" : "UNDER_REVIEW";
  await prisma.application.update({ where: { id: req.params.id }, data: { status } });
  await timeline(req.params.id, req.user!.id, "DECISION_RECORDED", data.decision);
  await recordAudit(req.user!.id, "DECISION", "Application", req.params.id, data, req.ip);
  res.json(decision);
});
export default router;
