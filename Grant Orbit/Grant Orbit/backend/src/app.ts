import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env";
import authRoutes from "./routes/auth";
import applicationRoutes from "./routes/applications";
import reviewRoutes from "./routes/reviews";
import reportRoutes from "./routes/reports";
import notificationRoutes from "./routes/notifications";
import managementRoutes from "./routes/management";
import documentRoutes from "./routes/documents";
import { errorHandler, notFound } from "./middleware/errors";
import { prisma } from "./config/db";
import { isAllowedCorsOrigin } from "./utils/cors-origin";
const app = express();
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedCorsOrigin(origin, env.CLIENT_ORIGIN, env.NODE_ENV)),
  credentials: true
}));
app.use(express.json({ limit: "1mb" }));
app.get("/api/v1/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: "ok", service: "grant-review-api", database: "connected" });
});
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/applications", applicationRoutes);
app.use("/api/v1/reviews", reviewRoutes);
app.use("/api/v1/reports", reportRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/admin", managementRoutes);
app.use("/api/v1/documents", documentRoutes);
app.use(notFound);
app.use(errorHandler);
export default app;
