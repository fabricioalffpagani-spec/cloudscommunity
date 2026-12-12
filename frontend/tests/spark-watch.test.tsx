import { expect, it } from "vitest";
import { watchedDelta } from "../app/sparks/use-spark-watch";

it("credita reprodução real e ignora pausa, saltos e a volta do loop", () => {
  const previous = { seconds: 10, at: 1000 };
  expect(watchedDelta(previous, { seconds: 11, at: 2000 }, 1)).toBe(1000);
  expect(watchedDelta(previous, { seconds: 12, at: 2000 }, 2)).toBe(2000);
  expect(watchedDelta(previous, { seconds: 10, at: 2000 }, 1)).toBe(0);
  expect(watchedDelta(previous, { seconds: 30, at: 2000 }, 1)).toBe(0);
  expect(watchedDelta(previous, { seconds: 0, at: 2000 }, 1)).toBe(0);
});
