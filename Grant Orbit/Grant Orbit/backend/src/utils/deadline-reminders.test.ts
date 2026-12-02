import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../config/db", () => ({
  prisma: {
    systemSettings: { findUniqueOrThrow: vi.fn() },
    reviewAssignment: { findMany: vi.fn() },
    notification: { createMany: vi.fn() }
  }
}));

import { prisma } from "../config/db";
import { createReviewDeadlineReminders } from "./deadline-reminders";

describe("review deadline reminders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.systemSettings.findUniqueOrThrow).mockResolvedValue({
      remindersEnabled: true,
      reminderLeadHours: 24
    } as never);
  });

  it("creates one idempotent reminder for each open assignment due within 24 hours", async () => {
    const now = new Date("2026-12-02T00:00:00.000Z");
    const dueAt = new Date("2026-12-02T18:00:00.000Z");
    vi.mocked(prisma.reviewAssignment.findMany).mockResolvedValue([{
      id: "assignment-1",
      reviewerId: "reviewer-1",
      dueAt,
      application: { referenceCode: "GR-101", title: "Community Garden" }
    }] as never);
    vi.mocked(prisma.notification.createMany).mockResolvedValue({ count: 1 } as never);

    await expect(createReviewDeadlineReminders(now)).resolves.toBe(1);
    expect(prisma.reviewAssignment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ dueAt: { gt: now, lte: new Date("2026-12-03T00:00:00.000Z") } })
    }));
    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: [{
        userId: "reviewer-1",
        type: "SYSTEM",
        message: "Review deadline for GR-101 — Community Garden is 2026-12-02T18:00:00.000Z.",
        dedupeKey: "review-deadline:assignment-1:2026-12-02T18:00:00.000Z"
      }],
      skipDuplicates: true
    });
  });

  it("does not write notifications when no assignments are approaching their deadline", async () => {
    vi.mocked(prisma.reviewAssignment.findMany).mockResolvedValue([] as never);

    await expect(createReviewDeadlineReminders(new Date())).resolves.toBe(0);
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });

  it("does not query assignments when deadline notifications are disabled", async () => {
    vi.mocked(prisma.systemSettings.findUniqueOrThrow).mockResolvedValue({
      remindersEnabled: false,
      reminderLeadHours: 24
    } as never);

    await expect(createReviewDeadlineReminders(new Date())).resolves.toBe(0);
    expect(prisma.reviewAssignment.findMany).not.toHaveBeenCalled();
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });
});
