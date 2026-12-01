import dotenv from "dotenv";
import { PrismaClient, Role } from "@prisma/client";
import argon2 from "argon2";
dotenv.config({ path: "../.env" });
const prisma = new PrismaClient();

async function main() {
  const passwordHash = await argon2.hash("ChangeMe123!");
  const users = await Promise.all([
    prisma.user.upsert({ where: { email: "admin@grantreview.local" }, update: {}, create: { name: "System Admin", email: "admin@grantreview.local", passwordHash, role: Role.ADMIN } }),
    prisma.user.upsert({ where: { email: "officer@grantreview.local" }, update: {}, create: { name: "Program Officer", email: "officer@grantreview.local", passwordHash, role: Role.PROGRAM_OFFICER } }),
    prisma.user.upsert({ where: { email: "reviewer@grantreview.local" }, update: {}, create: { name: "Demo Reviewer", email: "reviewer@grantreview.local", passwordHash, role: Role.REVIEWER } })
  ]);
  await prisma.fundingRound.upsert({
    where: { id: "demo-round-2026" }, update: {},
    create: { id: "demo-round-2026", name: "Community Impact Grants 2026", description: "Seed funding round for community-led initiatives.", opensAt: new Date("2026-01-01"), closesAt: new Date("2027-01-01"), budget: 250000 }
  });
  const existing = await prisma.application.findFirst({ where: { referenceCode: "GR-2026-0001" } });
  if (!existing) await prisma.application.create({
    data: { referenceCode: "GR-2026-0001", title: "Community Digital Learning Hub", organization: "Bright Futures Foundation", summary: "A community learning hub providing digital skills and mentoring for underserved learners.", requestedAmount: 25000, status: "SUBMITTED", applicantId: users[1].id, fundingRoundId: "demo-round-2026" }
  });
}
main().finally(() => prisma.$disconnect());
