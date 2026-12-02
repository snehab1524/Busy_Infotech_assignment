import { describe, expect, it } from "vitest";
import { canTransitionApplication, weightedScore } from "./application-workflow";

describe("application workflow", () => {
  it("allows valid transitions but rejects skipped or terminal transitions", () => {
    expect(canTransitionApplication("SUBMITTED", "ASSIGNED")).toBe(true);
    expect(canTransitionApplication("ASSIGNED", "UNDER_REVIEW")).toBe(true);
    expect(canTransitionApplication("UNDER_REVIEW", "DECIDED")).toBe(true);
    expect(canTransitionApplication("SUBMITTED", "UNDER_REVIEW")).toBe(false);
    expect(canTransitionApplication("DRAFT", "APPROVED")).toBe(false);
    expect(canTransitionApplication("ARCHIVED", "SUBMITTED")).toBe(false);
  });

  it("calculates a normalized weighted score", () => {
    expect(weightedScore([{ score: 4, maxScore: 5, weight: 2 }, { score: 2, maxScore: 5, weight: 1 }])).toBe(67);
    expect(weightedScore([])).toBeNull();
  });

  it("rejects criterion sets without positive total weight", () => {
    expect(() => weightedScore([{ score: 1, maxScore: 5, weight: 0 }])).toThrow(RangeError);
  });
});
