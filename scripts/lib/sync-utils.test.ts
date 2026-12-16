import { describe, expect, it } from "vitest";

import {
  deriveAbsStatus,
  deriveStatus,
  normalizeProgressPercent,
  shouldLogProgress,
  shouldUpdateStatus,
  statusPriority,
} from "./sync-utils";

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
  const NO_TIMESTAMPS: [Date | null, Date | null, Date | null] = [null, null, null];
  const DNF_AT = new Date("2026-06-01");
  const BEFORE_DNF = new Date("2026-05-01");
  const AFTER_DNF = new Date("2026-07-01");
  const RESET_AT = new Date("2026-06-01");
  const BEFORE_RESET = new Date("2026-05-01");
  const AFTER_RESET = new Date("2026-07-01");

  it("updates TO_READ to READING", () => {
    expect(shouldUpdateStatus("TO_READ", "READING", ...NO_TIMESTAMPS)).toBe(true);
  });

  it("updates TO_READ to READ", () => {
    expect(shouldUpdateStatus("TO_READ", "READ", ...NO_TIMESTAMPS)).toBe(true);
  });

  it("updates READING to READ", () => {
    expect(shouldUpdateStatus("READING", "READ", ...NO_TIMESTAMPS)).toBe(true);
  });

  it("updates READ_NEXT to READING", () => {
    expect(shouldUpdateStatus("READ_NEXT", "READING", ...NO_TIMESTAMPS)).toBe(true);
  });

  it("does not downgrade READ to READING", () => {
    expect(shouldUpdateStatus("READ", "READING", ...NO_TIMESTAMPS)).toBe(false);
  });

  it("does not change READ to DNF (equal priority)", () => {
    expect(shouldUpdateStatus("READ", "DNF", ...NO_TIMESTAMPS)).toBe(false);
  });

  it("clears DNF to READING when the source reports more progress after the DNF decision", () => {
    expect(shouldUpdateStatus("DNF", "READING", DNF_AT, null, AFTER_DNF, 65, 62)).toBe(true);
  });

  it("clears DNF to READ when the source reports more progress after the DNF decision", () => {
    expect(shouldUpdateStatus("DNF", "READ", DNF_AT, null, AFTER_DNF, 100, 62)).toBe(true);
  });

  it("does not clear DNF when a newer source timestamp carries the same progress", () => {
    expect(shouldUpdateStatus("DNF", "READING", DNF_AT, null, AFTER_DNF, 62, 62)).toBe(false);
  });

  it("clears DNF on a newer timestamp alone when the source reports no percentage", () => {
    expect(shouldUpdateStatus("DNF", "READ", DNF_AT, null, AFTER_DNF, null, 62)).toBe(true);
  });

  it("does not clear DNF when the source's progress signal predates the DNF decision", () => {
    expect(shouldUpdateStatus("DNF", "READ", DNF_AT, null, BEFORE_DNF)).toBe(false);
  });

  it("does not clear DNF when the book has no Abandonment entry", () => {
    expect(shouldUpdateStatus("DNF", "READ", null, null, AFTER_DNF)).toBe(false);
  });

  it("does not clear DNF when the source has no progress timestamp", () => {
    expect(shouldUpdateStatus("DNF", "READ", DNF_AT, null, null)).toBe(false);
  });

  it("promotes a reset TO_READ book to READING when the source's progress signal is newer than the reset", () => {
    expect(shouldUpdateStatus("TO_READ", "READING", null, RESET_AT, AFTER_RESET)).toBe(true);
  });

  it("promotes a reset TO_READ book to READ when the source's progress signal is newer than the reset", () => {
    expect(shouldUpdateStatus("TO_READ", "READ", null, RESET_AT, AFTER_RESET)).toBe(true);
  });

  it("does not promote a reset TO_READ book when the source's progress signal predates the reset", () => {
    expect(shouldUpdateStatus("TO_READ", "READING", null, RESET_AT, BEFORE_RESET)).toBe(false);
  });

  it("does not promote a reset TO_READ book when the source has no progress timestamp", () => {
    expect(shouldUpdateStatus("TO_READ", "READING", null, RESET_AT, null)).toBe(false);
  });

  it("promotes an unreset TO_READ book to READING regardless of source timestamp", () => {
    expect(shouldUpdateStatus("TO_READ", "READING", null, null, BEFORE_RESET)).toBe(true);
  });

  describe("after a Restart", () => {
    const RESTART_AT = new Date("2026-08-01");
    const BEFORE_RESTART = new Date("2026-07-15");
    const AFTER_RESTART = new Date("2026-08-15");

    it("does not finish a restarted book from a source signal predating the Restart", () => {
      expect(shouldUpdateStatus("READING", "READ", null, null, BEFORE_RESTART, 100, 0, RESTART_AT)).toBe(false);
    });

    it("does not abandon a restarted book again from a source signal predating the Restart", () => {
      expect(shouldUpdateStatus("READING", "DNF", null, null, BEFORE_RESTART, 60, 0, RESTART_AT)).toBe(false);
    });

    it("finishes a restarted book from a source signal newer than the Restart", () => {
      expect(shouldUpdateStatus("READING", "READ", null, null, AFTER_RESTART, 100, 0, RESTART_AT)).toBe(true);
    });

    it("does not update a restarted book when the source has no progress timestamp", () => {
      expect(shouldUpdateStatus("READING", "READ", null, null, null, null, 0, RESTART_AT)).toBe(false);
    });

    it("does not clear a DNF newer than the Restart from a source signal between the two", () => {
      const dnfAt = new Date("2026-09-01");
      expect(shouldUpdateStatus("DNF", "READING", dnfAt, null, AFTER_RESTART, 20, 10, RESTART_AT)).toBe(false);
    });
  });

  it("does not change READ_NEXT to TO_READ", () => {
    expect(shouldUpdateStatus("READ_NEXT", "TO_READ", ...NO_TIMESTAMPS)).toBe(false);
  });

  it("does not update when status is unchanged", () => {
    expect(shouldUpdateStatus("READING", "READING", ...NO_TIMESTAMPS)).toBe(false);
    expect(shouldUpdateStatus("TO_READ", "TO_READ", ...NO_TIMESTAMPS)).toBe(false);
  });
});

describe("shouldLogProgress", () => {
  it("returns true when calibre progress is higher than bookshelf", () => {
    expect(shouldLogProgress(60, 50)).toBe(true);
  });

  it("returns true when bookshelf is at 0 and calibre has progress", () => {
    expect(shouldLogProgress(10, 0)).toBe(true);
  });

  it("returns false when progress is equal", () => {
    expect(shouldLogProgress(50, 50)).toBe(false);
  });

  it("returns false when calibre progress is lower", () => {
    expect(shouldLogProgress(40, 50)).toBe(false);
  });

  it("returns false when koboreadpct is null", () => {
    expect(shouldLogProgress(null, 0)).toBe(false);
  });

  it("returns false when koboreadpct is 0", () => {
    expect(shouldLogProgress(0, 0)).toBe(false);
  });

  it("is unaffected by the override markers when all of them are null", () => {
    expect(shouldLogProgress(60, 50, null, null, null)).toBe(true);
    expect(shouldLogProgress(60, 50)).toBe(true); // existing 2-arg call sites keep working
  });

  it("does not reinflate wiped progress from a source signal predating the reset", () => {
    const resetAt = new Date("2026-08-30");
    const staleSignal = new Date("2026-08-22"); // CWA untouched since before the reset
    expect(shouldLogProgress(1.02, 0, null, resetAt, staleSignal)).toBe(false);
  });

  it("logs progress from a source signal newer than the reset", () => {
    const resetAt = new Date("2026-08-30");
    const freshSignal = new Date("2026-09-02"); // book genuinely picked back up
    expect(shouldLogProgress(4, 0, null, resetAt, freshSignal)).toBe(true);
  });

  it("does not log when resetAt is set but the source timestamp is unknown", () => {
    expect(shouldLogProgress(1.02, 0, null, new Date("2026-08-30"), null)).toBe(false);
  });

  it("does not replay a source signal predating the latest abandonment onto wiped progress", () => {
    const abandonedAt = new Date("2026-08-30");
    const staleSignal = new Date("2026-08-22");
    expect(shouldLogProgress(40, 0, abandonedAt, null, staleSignal)).toBe(false);
  });

  it("gates against the newest marker when several are set", () => {
    const abandonedAt = new Date("2026-08-01");
    const resetAt = new Date("2026-08-30"); // newest — this is the one that must apply
    const between = new Date("2026-08-15"); // newer than the abandonment, older than the reset
    expect(shouldLogProgress(20, 0, abandonedAt, resetAt, between)).toBe(false);
  });

  it("does not replay a source signal predating a Restart onto the restarted progress", () => {
    const restartedAt = new Date("2026-08-30");
    const staleSignal = new Date("2026-08-22"); // the device still holds the pre-Restart position
    expect(shouldLogProgress(60, 0, null, null, staleSignal, restartedAt)).toBe(false);
  });

  it("logs progress from a source signal newer than the Restart", () => {
    const restartedAt = new Date("2026-08-30");
    const freshSignal = new Date("2026-09-02");
    expect(shouldLogProgress(4, 0, null, null, freshSignal, restartedAt)).toBe(true);
  });

  it("does not log when a Restart is set but the source timestamp is unknown", () => {
    expect(shouldLogProgress(4, 0, null, null, null, new Date("2026-08-30"))).toBe(false);
  });

  it("gates against the Restart when it is the newest of the DNF, reset and Restart markers", () => {
    const dnfAt = new Date("2026-08-01");
    const resetAt = new Date("2026-08-10");
    const restartedAt = new Date("2026-08-30");
    const between = new Date("2026-08-15"); // newer than the DNF and the reset, older than the Restart
    expect(shouldLogProgress(20, 0, dnfAt, resetAt, between, restartedAt)).toBe(false);
  });

  it("gates against the DNF when it is newer than the Restart", () => {
    const restartedAt = new Date("2026-08-01");
    const dnfAt = new Date("2026-08-30");
    const between = new Date("2026-08-15");
    expect(shouldLogProgress(20, 0, dnfAt, null, between, restartedAt)).toBe(false);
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

  it("produces a value that no longer reads as progress against its own stored copy", () => {
    expect(shouldLogProgress(normalizeProgressPercent(0.116 * 100), 11.6)).toBe(false);
  });
});
