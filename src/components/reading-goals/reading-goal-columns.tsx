"use client";

import type { ColumnDef } from "@tanstack/react-table";

import type { EnrichedGoalHistoryEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

export const columns: ColumnDef<EnrichedGoalHistoryEntry>[] = [
  { accessorKey: "year", header: "Year" },
  {
    accessorKey: "goal",
    header: "Goal",
    cell: ({ row }) => {
      const goal = row.getValue("goal");
      return goal === 0 ? "—" : goal;
    },
  },
  {
    accessorKey: "expectedAtThisPoint",
    header: "Expected",
    cell: ({ row }) => {
      const expected = row.getValue("expectedAtThisPoint") as number | null;

      if (expected === null) {
        return <span className="text-muted-foreground">—</span>;
      }

      return expected;
    },
  },
  { accessorKey: "actual", header: "Actual" },
  {
    accessorKey: "pages",
    header: "Pages Read",
    cell: ({ row }) => {
      const pages = row.getValue("pages") as number;
      return pages === 0 ? <span className="text-muted-foreground">—</span> : pages.toLocaleString();
    },
  },
  {
    accessorKey: "progressPercentage",
    header: "Progress",
    cell: ({ row }) => {
      const progress = row.getValue("progressPercentage") as number | null;

      if (progress === null) {
        return <span className="text-muted-foreground">—</span>;
      }

      return (
        <span
          className={cn(
            progress >= 100 && "text-success",
            progress >= 50 && progress < 100 && "text-warning",
            progress < 50 && "text-destructive",
          )}
        >
          {progress}%
        </span>
      );
    },
  },
  {
    accessorKey: "difference",
    header: "vs Goal",
    cell: ({ row }) => {
      const difference = row.getValue("difference") as number;
      const goal = row.original.goal;

      if (goal === 0) {
        return <span className="text-muted-foreground">—</span>;
      }

      const isPositive = difference > 0;
      const isNegative = difference < 0;

      return (
        <span className={cn(isPositive && "text-success", isNegative && "text-destructive")}>
          {isPositive && "+"}
          {difference}
        </span>
      );
    },
  },
  {
    accessorKey: "differenceFromPrevious",
    header: "vs Prev Year",
    cell: ({ row }) => {
      const diff = row.getValue("differenceFromPrevious") as number | null;

      if (diff === null) {
        return <span className="text-muted-foreground">—</span>;
      }

      const isPositive = diff > 0;
      const isNegative = diff < 0;

      return (
        <span className={cn(isPositive && "text-success", isNegative && "text-destructive")}>
          {isPositive && "+"}
          {diff}
        </span>
      );
    },
  },
];
