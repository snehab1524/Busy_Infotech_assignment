import dotenv from "dotenv";
import { PrismaClient, Role } from "@prisma/client";
import argon2 from "argon2";
dotenv.config({ path: "../.env" });
const prisma = new PrismaClient();

async function main() {
  const seedPassword = process.env.SEED_USER_PASSWORD;
  if (!seedPassword || seedPassword.length < 12 || seedPassword === "replace-with-a-unique-strong-password") {
    throw new Error("Set SEED_USER_PASSWORD to a unique password of at least 12 characters before seeding.");
  }
  const passwordHash = await argon2.hash(seedPassword);
  const users = await Promise.all([
    prisma.user.upsert({ where: { email: "admin@grantreview.local" }, update: {}, create: { name: "System Admin", email: "admin@grantreview.local", passwordHash, role: Role.ADMIN } }),
    prisma.user.upsert({ where: { email: "officer@grantreview.local" }, update: {}, create: { name: "Program Officer", email: "officer@grantreview.local", passwordHash, role: Role.PROGRAM_OFFICER } }),
    prisma.user.upsert({ where: { email: "reviewer@grantreview.local" }, update: {}, create: { name: "Demo Reviewer", email: "reviewer@grantreview.local", passwordHash, role: Role.REVIEWER } })
  ]);
  await prisma.fundingRound.upsert({
    where: { id: "demo-round-2026" }, update: {},
    create: {
      id: "demo-round-2026", name: "Community Impact Grants 2026",
      description: "Seed funding round for community-led initiatives.",
      opensAt: new Date("2026-01-01"), closesAt: new Date("2027-01-01"),
      reviewDeadline: new Date("2027-01-15"), budget: 250000, status: "ACTIVE"
    }
  });
  for (const criterion of [
    { name: "Community impact", description: "Expected benefit to the target community.", weight: 3, maxScore: 5 },
    { name: "Feasibility", description: "Realism of the proposed activities and timeline.", weight: 2, maxScore: 5 },
    { name: "Budget and sustainability", description: "Value for money and long-term sustainability.", weight: 2, maxScore: 5 }
  ]) {
    await prisma.reviewCriterion.upsert({
      where: { fundingRoundId_name: { fundingRoundId: "demo-round-2026", name: criterion.name } },
      update: criterion,
      create: { ...criterion, fundingRoundId: "demo-round-2026" }
    });
  }
  const existing = await prisma.application.findFirst({ where: { referenceCode: "GR-2026-0001" } });
  const application = existing ?? await prisma.application.create({
    data: {
      referenceCode: "GR-2026-0001", title: "Community Digital Learning Hub",
      organization: "Bright Futures Foundation",
      summary: "A community learning hub providing digital skills and mentoring for underserved learners.",
      objectives: "Provide accessible digital skills training and mentorship.",
      requestedAmount: 25000, status: "SUBMITTED", applicantId: users[1].id,
      fundingRoundId: "demo-round-2026"
    }
  });
  await prisma.reviewAssignment.upsert({
    where: { applicationId_reviewerId: { applicationId: application.id, reviewerId: users[2].id } },
    update: {},
    create: {
      applicationId: application.id, reviewerId: users[2].id,
      dueAt: new Date("2027-01-15")
    }
  });
  if (application.status === "SUBMITTED") {
    await prisma.application.update({ where: { id: application.id }, data: { status: "UNDER_REVIEW" } });
  }
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
