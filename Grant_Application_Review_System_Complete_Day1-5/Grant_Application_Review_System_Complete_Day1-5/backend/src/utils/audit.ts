import { Prisma } from "@prisma/client";
import { prisma } from "../config/db";

export async function recordAudit(actorId: string | undefined, action: string, entityType: string, entityId: string, metadata?: Prisma.InputJsonValue, ipAddress?: string) {
  await prisma.auditLog.create({ data: { actorId, action, entityType, entityId, metadata, ipAddress } });
}

export async function timeline(applicationId: string, actorId: string | undefined, event: string, detail?: string) {
  await prisma.timelineEvent.create({ data: { applicationId, actorId, event, detail } });
}
