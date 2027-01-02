import { afterEach, expect, it, vi } from "vitest";
import { recordDay } from "./record";
import { startRecorder } from "./schedule";

vi.mock("./record", () => ({ recordDay: vi.fn(), daySummary: vi.fn(), utcDay: vi.fn() }));
afterEach(() => vi.useRealTimers());

it("waits for 19:00 UTC, then runs hourly, even after a failure", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.useFakeTimers({ now: new Date("2027-01-01T16:30:00Z") });
  vi.mocked(recordDay).mockRejectedValueOnce(new Error("Steam is down"));
  startRecorder();
  await vi.advanceTimersByTimeAsync(2 * 3_600_000);
  expect(recordDay).toHaveBeenCalledTimes(0);
  await vi.advanceTimersByTimeAsync(2 * 3_600_000);
  expect(recordDay).toHaveBeenCalledTimes(2);
});
