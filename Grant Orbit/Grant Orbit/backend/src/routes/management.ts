import { ProgramStatus, Role } from "@prisma/client";
import argon2 from "argon2";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { authenticate, allowRoles } from "../middleware/auth";
import { HttpError } from "../utils/http-error";

const router = Router();
router.use(authenticate);
router.use(allowRoles("ADMIN", "PROGRAM_OFFICER"));

router.get("/users", async (req, res) => {
  const query = z.object({
    role: z.nativeEnum(Role).optional(),
    q: z.string().trim().max(200).optional()
  }).parse(req.query);
  const users = await prisma.user.findMany({
    where: {
      ...(query.role ? { role: query.role } : {}),
      ...(query.q ? { OR: [
        { name: { contains: query.q, mode: "insensitive" } },
        { email: { contains: query.q, mode: "insensitive" } }
      ] } : {})
    },
    select: {
      id: true, name: true, email: true, role: true, active: true, createdAt: true,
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
  if (data.role === Role.ADMIN && req.user!.role !== Role.ADMIN) throw new HttpError(403, "Only administrators may create administrator accounts");
  const passwordHash = await argon2.hash(data.password);
  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash,
      role: data.role,
      ...(data.role === Role.REVIEWER ? {
        reviewerProfile: { create: data.reviewerProfile ?? {} }
      } : {})
    },
    select: { id: true, name: true, email: true, role: true, active: true, reviewerProfile: true }
  });
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "USER_CREATED", entityType: "User", entityId: user.id, metadata: { role: user.role }, ipAddress: req.ip }
  });
  res.status(201).json(user);
});

router.patch("/users/:id", async (req, res) => {
  const data = z.object({
    name: z.string().trim().min(2).max(200).optional(),
    active: z.boolean().optional(),
    role: z.nativeEnum(Role).optional()
  }).refine(value => Object.keys(value).length > 0, "Provide at least one field").parse(req.body);
  if (req.user!.role !== Role.ADMIN && data.role) throw new HttpError(403, "Only administrators may change user roles");
  if (req.params.id === req.user!.id && (data.active === false || data.role !== undefined && data.role !== Role.ADMIN)) {
    throw new HttpError(409, "You cannot deactivate or remove your own administrator access");
  }
  const existing = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, role: true } });
  if (!existing) throw new HttpError(404, "User not found");
  const user = await prisma.user.update({
    where: { id: existing.id }, data,
    select: { id: true, name: true, email: true, role: true, active: true }
  });
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "USER_UPDATED", entityType: "User", entityId: user.id, metadata: data, ipAddress: req.ip }
  });
  res.json(user);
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
  const program = await prisma.fundingRound.create({
    data: {
      ...fields, opensAt: new Date(opensAt), closesAt: new Date(closesAt),
      ...(reviewDeadline ? { reviewDeadline: new Date(reviewDeadline) } : {})
    }
  });
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "PROGRAM_CREATED", entityType: "FundingRound", entityId: program.id, ipAddress: req.ip }
  });
  res.status(201).json(program);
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

router.post("/programs/:id/criteria", async (req, res) => {
  const data = z.object({
    name: z.string().trim().min(2).max(200),
    description: z.string().max(5000).optional(),
    weight: z.number().int().min(1).max(100),
    maxScore: z.number().int().min(1).max(100)
  }).parse(req.body);
  const program = await prisma.fundingRound.findUnique({ where: { id: req.params.id }, select: { id: true } });
  if (!program) throw new HttpError(404, "Program not found");
  const criterion = await prisma.reviewCriterion.create({ data: { ...data, fundingRoundId: program.id } });
  await prisma.auditLog.create({
    data: { actorId: req.user!.id, action: "CRITERION_CREATED", entityType: "ReviewCriterion", entityId: criterion.id, ipAddress: req.ip }
  });
  res.status(201).json(criterion);
});

export default router;
