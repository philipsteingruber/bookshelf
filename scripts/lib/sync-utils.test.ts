import { describe, expect, it } from "vitest";

import type { ReadStatus } from "@/generated/prisma/enums";

import {
  deriveAbsStatus,
  deriveStatus,
  normalizeProgressPercent,
  shouldLogProgress,
  shouldUpdateStatus,
  type SourceSignal,
  statusPriority,
  type SyncOverrides,
} from "./sync-utils";

/** A source signal: its progress percentage (unknown unless given) and when it last changed. */
const signal = (updatedAt: Date | null, progress: number | null = null): SourceSignal => ({ progress, updatedAt });

/**
 * A Bookshelf book as the status gate sees it: its status, its progress (unknown unless given) and the reader's
 * overrides (none unless given).
 */
const book = (
  status: ReadStatus,
  progress: number | null = null,
  overrides: Partial<SyncOverrides> = {},
): { status: ReadStatus; progress: number | null } & SyncOverrides => ({
  status,
  progress,
  abandonedAt: null,
  resetAt: null,
  restartedAt: null,
  ...overrides,
});

/** A Bookshelf book as the progress gate sees it: its progress and the reader's overrides (none unless given). */
const progressed = (
  progress: number,
  overrides: Partial<SyncOverrides> = {},
): { progress: number } & SyncOverrides => ({
  progress,
  abandonedAt: null,
  resetAt: null,
  restartedAt: null,
  ...overrides,
});

describe("statusPriority", () => {
  it("DNF and READ have equal priority", () => {
    expect(statusPriority("DNF")).toBe(statusPriority("READ"));
  });

  it("READ > READING > READ_NEXT > TO_READ", () => {
    expect(statusPriority("READ")).toBeGreaterThan(statusPriority("READING"));
    expect(statusPriority("READING")).toBeGreaterThan(statusPriority("READ_NEXT"));
    expect(statusPriority("READ_NEXT")).toBeGreaterThan(statusPriority("TO_READ"));
  });
});

describe("deriveStatus", () => {
  it("returns DNF when dnf=true regardless of other signals", () => {
    expect(deriveStatus(1, 100, true)).toBe("DNF");
    expect(deriveStatus(2, 50, true)).toBe("DNF");
  });

  it("returns READ when CWA marks the book read", () => {
    expect(deriveStatus(1, null, false)).toBe("READ");
  });

  it("returns READ when koboreadpct is 100%", () => {
    expect(deriveStatus(0, 100, false)).toBe("READ");
  });

  it("returns READING when CWA marks the book as reading", () => {
    expect(deriveStatus(2, null, false)).toBe("READING");
  });

  it("returns READING when koboreadpct is partial", () => {
    expect(deriveStatus(0, 50, false)).toBe("READING");
    expect(deriveStatus(0, 1, false)).toBe("READING");
    expect(deriveStatus(0, 99, false)).toBe("READING");
  });

  it("returns TO_READ when all signals indicate unread", () => {
    expect(deriveStatus(0, null, false)).toBe("TO_READ");
    expect(deriveStatus(null, null, false)).toBe("TO_READ");
  });

  it("returns TO_READ when koboreadpct=0", () => {
    expect(deriveStatus(0, 0, false)).toBe("TO_READ");
  });
});

describe("shouldUpdateStatus", () => {
  const NO_SIGNAL = signal(null);
  const DNF_AT = new Date("2026-06-01");
  const BEFORE_DNF = new Date("2026-05-01");
  const AFTER_DNF = new Date("2026-07-01");
  const RESET_AT = new Date("2026-06-01");
  const BEFORE_RESET = new Date("2026-05-01");
  const AFTER_RESET = new Date("2026-07-01");

  it("updates TO_READ to READING", () => {
    expect(shouldUpdateStatus(book("TO_READ"), "READING", NO_SIGNAL)).toBe(true);
  });

  it("updates TO_READ to READ", () => {
    expect(shouldUpdateStatus(book("TO_READ"), "READ", NO_SIGNAL)).toBe(true);
  });

  it("updates READING to READ", () => {
    expect(shouldUpdateStatus(book("READING"), "READ", NO_SIGNAL)).toBe(true);
  });

  it("updates READ_NEXT to READING", () => {
    expect(shouldUpdateStatus(book("READ_NEXT"), "READING", NO_SIGNAL)).toBe(true);
  });

  it("does not downgrade READ to READING", () => {
    expect(shouldUpdateStatus(book("READ"), "READING", NO_SIGNAL)).toBe(false);
  });

  it("does not change READ to DNF (equal priority)", () => {
    expect(shouldUpdateStatus(book("READ"), "DNF", NO_SIGNAL)).toBe(false);
  });

  it("clears DNF to READING when the source reports more progress after the DNF decision", () => {
    expect(shouldUpdateStatus(book("DNF", 62, { abandonedAt: DNF_AT }), "READING", signal(AFTER_DNF, 65))).toBe(true);
  });

  it("clears DNF to READ when the source reports more progress after the DNF decision", () => {
    expect(shouldUpdateStatus(book("DNF", 62, { abandonedAt: DNF_AT }), "READ", signal(AFTER_DNF, 100))).toBe(true);
  });

  it("does not clear DNF when a newer source timestamp carries the same progress", () => {
    expect(shouldUpdateStatus(book("DNF", 62, { abandonedAt: DNF_AT }), "READING", signal(AFTER_DNF, 62))).toBe(false);
  });

  it("clears DNF on a newer timestamp alone when the source reports no percentage", () => {
    expect(shouldUpdateStatus(book("DNF", 62, { abandonedAt: DNF_AT }), "READ", signal(AFTER_DNF))).toBe(true);
  });

  it("does not clear DNF when the source's progress signal predates the DNF decision", () => {
    expect(shouldUpdateStatus(book("DNF", null, { abandonedAt: DNF_AT }), "READ", signal(BEFORE_DNF))).toBe(false);
  });

  it("does not clear DNF when the book has no Abandonment entry", () => {
    expect(shouldUpdateStatus(book("DNF"), "READ", signal(AFTER_DNF))).toBe(false);
  });

  it("does not clear DNF when the source has no progress timestamp", () => {
    expect(shouldUpdateStatus(book("DNF", null, { abandonedAt: DNF_AT }), "READ", NO_SIGNAL)).toBe(false);
  });

  it("promotes a reset TO_READ book to READING when the source's progress signal is newer than the reset", () => {
    expect(shouldUpdateStatus(book("TO_READ", null, { resetAt: RESET_AT }), "READING", signal(AFTER_RESET))).toBe(true);
  });

  it("promotes a reset TO_READ book to READ when the source's progress signal is newer than the reset", () => {
    expect(shouldUpdateStatus(book("TO_READ", null, { resetAt: RESET_AT }), "READ", signal(AFTER_RESET))).toBe(true);
  });

  it("does not promote a reset TO_READ book when the source's progress signal predates the reset", () => {
    expect(shouldUpdateStatus(book("TO_READ", null, { resetAt: RESET_AT }), "READING", signal(BEFORE_RESET))).toBe(
      false,
    );
  });

  it("does not promote a reset TO_READ book when the source has no progress timestamp", () => {
    expect(shouldUpdateStatus(book("TO_READ", null, { resetAt: RESET_AT }), "READING", NO_SIGNAL)).toBe(false);
  });

  it("does not promote a reset READ_NEXT book when the source's progress signal predates the reset", () => {
    expect(shouldUpdateStatus(book("READ_NEXT", null, { resetAt: RESET_AT }), "READING", signal(BEFORE_RESET))).toBe(
      false,
    );
  });

  it("promotes a reset READ_NEXT book to READING when the source's progress signal is newer than the reset", () => {
    expect(shouldUpdateStatus(book("READ_NEXT", null, { resetAt: RESET_AT }), "READING", signal(AFTER_RESET))).toBe(
      true,
    );
  });

  it("promotes an unreset TO_READ book to READING regardless of source timestamp", () => {
    expect(shouldUpdateStatus(book("TO_READ"), "READING", signal(BEFORE_RESET))).toBe(true);
  });

  describe("after a Restart", () => {
    const RESTART_AT = new Date("2026-08-01");
    const BEFORE_RESTART = new Date("2026-07-15");
    const AFTER_RESTART = new Date("2026-08-15");
    const restarted = book("READING", 0, { restartedAt: RESTART_AT });

    it("does not finish a restarted book from a source signal predating the Restart", () => {
      expect(shouldUpdateStatus(restarted, "READ", signal(BEFORE_RESTART, 100))).toBe(false);
    });

    it("does not abandon a restarted book again from a source signal predating the Restart", () => {
      expect(shouldUpdateStatus(restarted, "DNF", signal(BEFORE_RESTART, 60))).toBe(false);
    });

    it("finishes a restarted book from a source signal newer than the Restart", () => {
      expect(shouldUpdateStatus(restarted, "READ", signal(AFTER_RESTART, 100))).toBe(true);
    });

    it("does not update a restarted book when the source has no progress timestamp", () => {
      expect(shouldUpdateStatus(restarted, "READ", NO_SIGNAL)).toBe(false);
    });

    it("does not clear a DNF newer than the Restart from a source signal between the two", () => {
      const dnfAt = new Date("2026-09-01");
      expect(
        shouldUpdateStatus(
          book("DNF", 10, { abandonedAt: dnfAt, restartedAt: RESTART_AT }),
          "READING",
          signal(AFTER_RESTART, 20),
        ),
      ).toBe(false);
    });

    it("ignores a source signal newer than the Restart when a later DNF was resumed by hand", () => {
      const resumed = book("READING", 10, { abandonedAt: new Date("2026-09-01"), restartedAt: RESTART_AT });
      expect(shouldUpdateStatus(resumed, "READ", signal(AFTER_RESTART))).toBe(false);
    });

    it("finishes a restarted, abandoned and resumed book from a source signal newer than the DNF", () => {
      const resumed = book("READING", 10, { abandonedAt: new Date("2026-09-01"), restartedAt: RESTART_AT });
      expect(shouldUpdateStatus(resumed, "READ", signal(new Date("2026-09-15")))).toBe(true);
    });
  });

  it("does not change READ_NEXT to TO_READ", () => {
    expect(shouldUpdateStatus(book("READ_NEXT"), "TO_READ", NO_SIGNAL)).toBe(false);
  });

  it("does not update when status is unchanged", () => {
    expect(shouldUpdateStatus(book("READING"), "READING", NO_SIGNAL)).toBe(false);
    expect(shouldUpdateStatus(book("TO_READ"), "TO_READ", NO_SIGNAL)).toBe(false);
  });
});

describe("shouldLogProgress", () => {
  /** A source reporting `progress` with no known timestamp. */
  const reporting = (progress: number | null): SourceSignal => signal(null, progress);

  it("returns true when calibre progress is higher than bookshelf", () => {
    expect(shouldLogProgress(reporting(60), progressed(50))).toBe(true);
  });

  it("returns true when bookshelf is at 0 and calibre has progress", () => {
    expect(shouldLogProgress(reporting(10), progressed(0))).toBe(true);
  });

  it("returns false when progress is equal", () => {
    expect(shouldLogProgress(reporting(50), progressed(50))).toBe(false);
  });

  it("returns false when calibre progress is lower", () => {
    expect(shouldLogProgress(reporting(40), progressed(50))).toBe(false);
  });

  it("returns false when koboreadpct is null", () => {
    expect(shouldLogProgress(reporting(null), progressed(0))).toBe(false);
  });

  it("returns false when koboreadpct is 0", () => {
    expect(shouldLogProgress(reporting(0), progressed(0))).toBe(false);
  });

  it("does not reinflate wiped progress from a source signal predating the reset", () => {
    const resetAt = new Date("2026-08-30");
    const staleSignal = new Date("2026-08-22"); // CWA untouched since before the reset
    expect(shouldLogProgress(signal(staleSignal, 1.02), progressed(0, { resetAt }))).toBe(false);
  });

  it("logs progress from a source signal newer than the reset", () => {
    const resetAt = new Date("2026-08-30");
    const freshSignal = new Date("2026-09-02"); // book genuinely picked back up
    expect(shouldLogProgress(signal(freshSignal, 4), progressed(0, { resetAt }))).toBe(true);
  });

  it("does not log when resetAt is set but the source timestamp is unknown", () => {
    expect(shouldLogProgress(reporting(1.02), progressed(0, { resetAt: new Date("2026-08-30") }))).toBe(false);
  });

  it("does not replay a source signal predating the latest abandonment onto wiped progress", () => {
    const abandonedAt = new Date("2026-08-30");
    const staleSignal = new Date("2026-08-22");
    expect(shouldLogProgress(signal(staleSignal, 40), progressed(0, { abandonedAt }))).toBe(false);
  });

  it("gates against the newest marker when several are set", () => {
    const abandonedAt = new Date("2026-08-01");
    const resetAt = new Date("2026-08-30"); // newest — this is the one that must apply
    const between = new Date("2026-08-15"); // newer than the abandonment, older than the reset
    expect(shouldLogProgress(signal(between, 20), progressed(0, { abandonedAt, resetAt }))).toBe(false);
  });

  it("does not replay a source signal predating a Restart onto the restarted progress", () => {
    const restartedAt = new Date("2026-08-30");
    const staleSignal = new Date("2026-08-22"); // the device still holds the pre-Restart position
    expect(shouldLogProgress(signal(staleSignal, 60), progressed(0, { restartedAt }))).toBe(false);
  });

  it("logs progress from a source signal newer than the Restart", () => {
    const restartedAt = new Date("2026-08-30");
    const freshSignal = new Date("2026-09-02");
    expect(shouldLogProgress(signal(freshSignal, 4), progressed(0, { restartedAt }))).toBe(true);
  });

  it("does not log when a Restart is set but the source timestamp is unknown", () => {
    expect(shouldLogProgress(reporting(4), progressed(0, { restartedAt: new Date("2026-08-30") }))).toBe(false);
  });

  it("gates against the Restart when it is the newest of the DNF, reset and Restart markers", () => {
    const abandonedAt = new Date("2026-08-01");
    const resetAt = new Date("2026-08-10");
    const restartedAt = new Date("2026-08-30");
    const between = new Date("2026-08-15"); // newer than the DNF and the reset, older than the Restart
    expect(shouldLogProgress(signal(between, 20), progressed(0, { abandonedAt, resetAt, restartedAt }))).toBe(false);
  });

  it("gates against the DNF when it is newer than the Restart", () => {
    const restartedAt = new Date("2026-08-01");
    const abandonedAt = new Date("2026-08-30");
    const between = new Date("2026-08-15");
    expect(shouldLogProgress(signal(between, 20), progressed(0, { abandonedAt, restartedAt }))).toBe(false);
  });
});

describe("deriveAbsStatus", () => {
  it("returns READ when isFinished is true regardless of progress", () => {
    expect(deriveAbsStatus(40, true)).toBe("READ");
  });

  it("returns READ when progress is 100% even if isFinished is false", () => {
    expect(deriveAbsStatus(100, false)).toBe("READ");
  });

  it("returns READING when progress is partial and not finished", () => {
    expect(deriveAbsStatus(1, false)).toBe("READING");
    expect(deriveAbsStatus(99, false)).toBe("READING");
  });

  it("returns TO_READ when progress is 0 and not finished", () => {
    expect(deriveAbsStatus(0, false)).toBe("TO_READ");
  });
});

describe("normalizeProgressPercent", () => {
  it("strips float noise left by converting a fraction to a percentage", () => {
    expect(normalizeProgressPercent(0.116 * 100)).toBe(11.6);
  });

  it("keeps the four decimal places CWA reports", () => {
    expect(normalizeProgressPercent(23.9617)).toBe(23.9617);
  });

  it("leaves whole percentages unchanged", () => {
    expect(normalizeProgressPercent(100)).toBe(100);
  });
});
