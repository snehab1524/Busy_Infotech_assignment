import { AssignmentStatus, NotificationType } from "@prisma/client";
import { prisma } from "../config/db";

export async function createReviewDeadlineReminders(now = new Date()): Promise<number> {
  const settings = await prisma.systemSettings.findUniqueOrThrow({ where: { id: 1 } });
  if (!settings.remindersEnabled) return 0;
  const remindersBefore = new Date(now.getTime() + settings.reminderLeadHours * 60 * 60 * 1000);
  const assignments = await prisma.reviewAssignment.findMany({
    where: {
      status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] },
      dueAt: { gt: now, lte: remindersBefore },
      reviewer: { active: true }
    },
    select: {
      id: true,
      reviewerId: true,
      dueAt: true,
      application: { select: { referenceCode: true, title: true } }
    }
  });
  if (!assignments.length) return 0;

  const data = assignments.flatMap(assignment => {
    if (!assignment.dueAt) return [];
    const deadline = assignment.dueAt.toISOString();
    return [{
      userId: assignment.reviewerId,
      type: NotificationType.SYSTEM,
      message: `Review deadline for ${assignment.application.referenceCode} — ${assignment.application.title} is ${deadline}.`,
      dedupeKey: `review-deadline:${assignment.id}:${deadline}`
    }];
  });
  if (!data.length) return 0;

  const result = await prisma.notification.createMany({
    data,
    skipDuplicates: true
  });
  return result.count;
}

export async function createOverdueReviewAlerts(now = new Date()): Promise<number> {
  const assignments = await prisma.reviewAssignment.findMany({
    where: {
      status: { in: [AssignmentStatus.INVITED, AssignmentStatus.ACCEPTED] },
      dueAt: { lt: now },
      application: {
        applicant: { role: "PROGRAM_OFFICER", active: true }
      }
    },
    select: {
      id: true,
      dueAt: true,
      application: {
        select: {
          referenceCode: true,
          title: true,
          applicantId: true,
          applicant: { select: { active: true } }
        }
      },
      reviewer: { select: { name: true } }
    }
  });
  const data = assignments.flatMap(assignment => {
    if (!assignment.dueAt || !assignment.application.applicant.active) return [];
    const deadline = assignment.dueAt.toISOString();
    return [{
      userId: assignment.application.applicantId,
      type: NotificationType.SYSTEM,
      message: `Review overdue: ${assignment.application.referenceCode} — ${assignment.application.title} is awaiting ${assignment.reviewer.name}'s review (due ${deadline}).`,
      dedupeKey: `overdue-review:${assignment.id}:${deadline}`
    }];
  });
  if (!data.length) return 0;
  const result = await prisma.notification.createMany({ data, skipDuplicates: true });
  return result.count;
}
