import { describe, it, expect } from "vitest";
import { averageScore } from "./scoring";
describe("averageScore", () => {
  it("returns null for no reviews", () => expect(averageScore([])).toBeNull());
  it("averages reviewer scores", () => expect(averageScore([70, 80, 90])).toBe(80));
  it("supports one review", () => expect(averageScore([75])).toBe(75));
  it("does not round fractional averages", () => expect(averageScore([70, 81])).toBe(75.5));
  it("handles zero scores", () => expect(averageScore([0, 100])).toBe(50));
});
