import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { authenticate, allowRoles } from "../middleware/auth";
import { recordAudit, timeline } from "../utils/audit";
const router = Router();
router.use(authenticate);

const createSchema = z.object({
  referenceCode: z.string().min(4), title: z.string().min(3), organization: z.string().min(2),
  summary: z.string().min(10), requestedAmount: z.number().positive(), fundingRoundId: z.string().min(1),
  applicantId: z.string().optional()
});
router.get("/", async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const q = typeof req.query.q === "string" ? req.query.q : undefined;
  const where: any = { ...(status ? { status } : {}), ...(q ? { OR: [{ title: { contains: q } }, { organization: { contains: q } }, { referenceCode: { contains: q } }] } : {}) };
  if (req.user!.role === "REVIEWER") where.assignments = { some: { reviewerId: req.user!.id } };
  const rows = await prisma.application.findMany({ where, include: { fundingRound: true, assignments: { include: { reviewer: { select: { id: true, name: true, email: true } }, review: true } }, decision: true }, orderBy: { updatedAt: "desc" } });
  res.json(rows);
});
router.post("/", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const data = createSchema.parse(req.body);
  const app = await prisma.application.create({ data: { ...data, applicantId: data.applicantId || req.user!.id } });
  await timeline(app.id, req.user!.id, "APPLICATION_CREATED", "Application record created");
  await recordAudit(req.user!.id, "CREATE", "Application", app.id, { referenceCode: app.referenceCode }, req.ip);
  res.status(201).json(app);
});
router.get("/:id", async (req, res) => {
  const app = await prisma.application.findUnique({ where: { id: req.params.id }, include: {
    fundingRound: true, applicant: { select: { id: true, name: true, email: true } },
    assignments: { include: { reviewer: { select: { id: true, name: true, email: true } }, review: true } },
    decision: true, comments: { include: { author: { select: { name: true, role: true } } }, orderBy: { createdAt: "asc" } },
    timeline: { orderBy: { createdAt: "desc" } }, conflicts: { where: { active: true }, include: { reviewer: { select: { name: true } } } }
  } });
  if (!app) return res.status(404).json({ error: "Application not found" });
  if (req.user!.role === "REVIEWER" && !app.assignments.some(a => a.reviewerId === req.user!.id)) return res.status(403).json({ error: "Not assigned to this application" });
  res.json(app);
});
router.patch("/:id/status", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const status = z.enum(["DRAFT","SUBMITTED","UNDER_REVIEW","REVISION_REQUESTED","APPROVED","REJECTED","WITHDRAWN"]).parse(req.body.status);
  const app = await prisma.application.update({ where: { id: req.params.id }, data: { status } });
  await timeline(app.id, req.user!.id, "STATUS_CHANGED", `Status changed to ${status}`);
  await recordAudit(req.user!.id, "STATUS_CHANGE", "Application", app.id, { status }, req.ip);
  res.json(app);
});
router.post("/:id/comments", async (req, res) => {
  const body = z.string().min(1).max(5000).parse(req.body.body);
  const comment = await prisma.comment.create({ data: { applicationId: req.params.id, authorId: req.user!.id, body }, include: { author: { select: { name: true, role: true } } } });
  await timeline(req.params.id, req.user!.id, "COMMENT_ADDED", body.slice(0, 160));
  await recordAudit(req.user!.id, "COMMENT", "Application", req.params.id, undefined, req.ip);
  res.status(201).json(comment);
});
export default router;
