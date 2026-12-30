import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { calculatePagesFromProgress } from "@/lib/book";
import { estimateCompletion, formatEstimatedDate } from "@/lib/reading";

interface ReadingProgressEstimateCardProps {
  currentProgress: number;
  pageCount: number | null;
  averagePace: number;
}

export const ReadingProgressEstimateCard = ({
  currentProgress,
  pageCount,
  averagePace,
}: ReadingProgressEstimateCardProps): React.ReactElement => {
  const isFinished = currentProgress >= 100;
  const estimate = estimateCompletion(currentProgress, averagePace);

  return (
    <Card className="h-full w-full">
      <CardHeader>
        <CardTitle className="text-lg">Reading pace</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Daily pace */}
        <div>
          <p className="text-muted-foreground text-sm">Average pace</p>
          <p className="text-lg font-semibold">
            {averagePace > 0
              ? `${averagePace.toFixed(1)}%${pageCount ? ` (${calculatePagesFromProgress(averagePace, pageCount)} pages)` : ""} per day`
              : "Not enough data"}
          </p>
        </div>

        {/* Estimated completion */}
        {estimate && (
          <div className="border-border border-t pt-2">
            <p className="text-muted-foreground text-sm">Estimated finish</p>
            <p className="text-foreground text-lg font-semibold">{formatEstimatedDate(estimate.estimatedDate)}</p>
            <p className="text-muted-foreground text-sm">
              ({estimate.daysRemaining} {estimate.daysRemaining === 1 ? "day" : "days"} remaining)
            </p>
          </div>
        )}

        {/* Finished state */}
        {isFinished && (
          <div className="border-border border-t pt-2">
            <p className="text-foreground text-lg font-semibold">Book completed!</p>
          </div>
        )}

        {/* No progress state */}
        {!estimate && !isFinished && (
          <p className="text-muted-foreground pt-2 text-sm italic">Keep reading to see your estimated finish date</p>
        )}
      </CardContent>
    </Card>
  );
};
