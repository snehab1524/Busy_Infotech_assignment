import app from "./app";
import { env } from "./config/env";
import { prisma } from "./config/db";

let server: ReturnType<typeof app.listen> | undefined;
let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  await prisma.$disconnect();
}

void prisma.$connect().then(() => {
  server = app.listen(env.PORT, () => console.log(`Grant Review API listening on :${env.PORT}`));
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
