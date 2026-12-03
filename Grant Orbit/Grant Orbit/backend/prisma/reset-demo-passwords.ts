import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

dotenv.config({ path: "../.env" });
dotenv.config();

const demoEmails = [
  "admin@grantreview.local",
  "officer@grantreview.local",
  "reviewer@grantreview.local"
];

async function main() {
  const databaseUrl = process.env.RENDER_DATABASE_URL || process.env.DATABASE_URL;
  if (!databaseUrl || !new URL(databaseUrl).hostname.endsWith(".render.com")) {
    throw new Error("Set RENDER_DATABASE_URL or DATABASE_URL to the Render external PostgreSQL URL.");
  }
  if (process.env.CONFIRM_DEMO_PASSWORD_RESET !== "yes") {
    throw new Error("Set CONFIRM_DEMO_PASSWORD_RESET=yes to confirm this one-time reset.");
  }

  const password = process.env.SEED_USER_PASSWORD;
  if (!password || password.length < 12 || password === "replace-with-a-unique-strong-password") {
    throw new Error("Set SEED_USER_PASSWORD to a unique password of at least 12 characters.");
  }

  process.env.DATABASE_URL = databaseUrl;
  const prisma = new PrismaClient();
  try {
    const users = await prisma.user.findMany({
      where: { email: { in: demoEmails } },
      select: { id: true }
    });
    if (users.length !== demoEmails.length) {
      throw new Error(`Expected ${demoEmails.length} seeded demo accounts; found ${users.length}.`);
    }

    const passwordHash = await argon2.hash(password);
    const userIds = users.map(user => user.id);
    const revokedAt = new Date();
    await prisma.$transaction([
      prisma.user.updateMany({
        where: { id: { in: userIds } },
        data: { passwordHash, authVersion: { increment: 1 } }
      }),
      prisma.refreshSession.updateMany({
        where: { userId: { in: userIds }, revokedAt: null },
        data: { revokedAt }
      })
    ]);

    console.log(`Reset credentials for ${users.length} seeded demo accounts.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error("Unable to reset seeded demo account credentials", error);
  process.exitCode = 1;
});
