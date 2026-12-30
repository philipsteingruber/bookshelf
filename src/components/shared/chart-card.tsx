"use client";

import type { ChartConfig } from "@/components/ui/chart";
import { ChartContainer } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

/** The axis look the dashboard charts share. */
export const CHART_AXIS_PROPS = { tickLine: false, axisLine: false, tickMargin: 8 } as const;

export interface ChartTableRow {
  key: string;
  cells: (string | number)[];
}

/**
 * The card around a dashboard chart: its title, a skeleton while loading, an optional empty message in place of
 * the chart, and the chart's data as a table for screen readers. The chart itself is the child.
 */
const ChartCard = ({
  title,
  config,
  isPending,
  emptyMessage,
  tableCaption,
  tableHeaders,
  tableRows,
  children,
}: {
  title: string;
  config: ChartConfig;
  isPending: boolean;
  /** Shown instead of the chart when set. */
  emptyMessage?: string;
  tableCaption: string;
  tableHeaders: string[];
  tableRows: ChartTableRow[];
  children: React.ReactElement;
}): React.ReactElement => (
  <Card>
    <CardHeader>
      <CardTitle className="text-sm font-semibold">{title}</CardTitle>
    </CardHeader>
    <CardContent>
      {isPending ? (
        <Skeleton className="h-60 w-full" />
      ) : emptyMessage ? (
        <p className="text-muted-foreground flex h-60 items-center justify-center text-center text-sm">
          {emptyMessage}
        </p>
      ) : (
        <>
          <ChartContainer config={config} className="aspect-auto h-60 w-full">
            {children}
          </ChartContainer>
          <Table className="sr-only">
            <TableCaption>{tableCaption}</TableCaption>
            <TableHeader>
              <TableRow>
                {tableHeaders.map((header) => (
                  <TableHead key={header}>{header}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {tableRows.map(({ key, cells }) => (
                <TableRow key={key}>
                  {cells.map((cell, index) => (
                    <TableCell key={index}>{cell}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </CardContent>
  </Card>
);

export default ChartCard;
