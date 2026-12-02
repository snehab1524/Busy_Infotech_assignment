import { Router } from "express";
import { Role } from "@prisma/client";
import { prisma } from "../config/db";
import { authenticate } from "../middleware/auth";
import { createOverdueReviewAlerts } from "../utils/deadline-reminders";
const router = Router();
router.use(authenticate);
router.get("/", async (req, res) => {
  if (req.user!.role === Role.PROGRAM_OFFICER) await createOverdueReviewAlerts();
  res.json(await prisma.notification.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: "desc" }, take: 50 }));
});
router.get("/overdue", async (req, res) => {
  if (req.user!.role !== Role.PROGRAM_OFFICER) return res.json([]);
  await createOverdueReviewAlerts();
  res.json(await prisma.notification.findMany({
    where: { userId: req.user!.id, readAt: null, dedupeKey: { startsWith: "overdue-review:" } },
    orderBy: { createdAt: "desc" },
    take: 100
  }));
});
router.patch("/:id/read", async (req, res) => {
  const result = await prisma.notification.updateMany({ where: { id: req.params.id, userId: req.user!.id }, data: { readAt: new Date() } });
  res.json({ updated: result.count });
});
router.patch("/read-all", async (req, res) => {
  const result = await prisma.notification.updateMany({ where: { userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ updated: result.count });
});
export default router;
