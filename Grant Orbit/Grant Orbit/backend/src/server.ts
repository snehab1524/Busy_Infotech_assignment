import app from "./app";
import { env } from "./config/env";
import { prisma } from "./config/db";
import { createOverdueReviewAlerts, createReviewDeadlineReminders } from "./utils/deadline-reminders";

let server: ReturnType<typeof app.listen> | undefined;
let reminderInterval: ReturnType<typeof setInterval> | undefined;
let shuttingDown = false;

async function runDeadlineReminders() {
  try {
    const created = await createReviewDeadlineReminders();
    if (created > 0) console.log(`Created ${created} review deadline reminder(s)`);
    const overdue = await createOverdueReviewAlerts();
    if (overdue > 0) console.log(`Created ${overdue} overdue review alert(s)`);
  } catch (error) {
    console.error("Unable to create review deadline reminders", error);
  }
}

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (reminderInterval) clearInterval(reminderInterval);
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  await prisma.$disconnect();
}

void prisma.$connect().then(() => {
  server = app.listen(env.PORT, () => console.log(`Grant Review API listening on :${env.PORT}`));
  void runDeadlineReminders();
  reminderInterval = setInterval(() => void runDeadlineReminders(), 15 * 60 * 1000);
}).catch(error => {
  console.error("Unable to connect to PostgreSQL", error);
  process.exitCode = 1;
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void shutdown().catch(error => {
      console.error("Unable to shut down cleanly", error);
      process.exitCode = 1;
    });
  });
}
