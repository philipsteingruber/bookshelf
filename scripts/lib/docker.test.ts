import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startContainer } from "./docker";

describe("startContainer", () => {
  let savedExitCode: typeof process.exitCode;

  beforeEach(() => {
    savedExitCode = process.exitCode;
    process.exitCode = undefined;
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    process.exitCode = savedExitCode;
    vi.restoreAllMocks();
  });

  it("sets a failing exit code when the container fails to start", async () => {
    const container = { start: vi.fn().mockRejectedValue(new Error("daemon unreachable")) };

    await startContainer(container);

    expect(process.exitCode).toBe(1);
  });

  it("leaves the exit code alone when the container was already running", async () => {
    const container = { start: vi.fn().mockRejectedValue({ statusCode: 304 }) };

    await startContainer(container);

    expect(process.exitCode).toBeUndefined();
  });

  it("leaves the exit code alone when the container starts", async () => {
    const container = { start: vi.fn().mockResolvedValue(undefined) };

    await startContainer(container);

    expect(process.exitCode).toBeUndefined();
  });
});
