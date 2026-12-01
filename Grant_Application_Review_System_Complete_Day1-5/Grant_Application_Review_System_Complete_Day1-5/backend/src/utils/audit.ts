import { prisma } from "../config/db";
export async function recordAudit(actorId: string | undefined, action: string, entityType: string, entityId: string, metadata?: unknown, ipAddress?: string) {
  await prisma.auditLog.create({ data: { actorId, action, entityType, entityId, metadata: metadata as any, ipAddress } });
}
export async function timeline(applicationId: string, actorId: string | undefined, event: string, detail?: string) {
  await prisma.timelineEvent.create({ data: { applicationId, actorId, event, detail } });
}
