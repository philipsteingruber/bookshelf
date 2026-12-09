"use client";

import { useRouter } from "next/navigation";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IN_PROGRESS_SUFFIX } from "@/lib/year-in-review/in-progress-label";

interface YearPickerProps {
  year: number;
  years: number[];
  currentYear: number;
}

const formatReviewYear = (year: number, currentYear: number): string =>
  year === currentYear ? `${year} (${IN_PROGRESS_SUFFIX})` : String(year);

const YearPicker = ({ year, years, currentYear }: YearPickerProps): React.ReactElement => {
  const router = useRouter();

  return (
    <Select value={String(year)} onValueChange={(value) => router.push(`/year-in-review/${value}`)}>
      <SelectTrigger className="w-40" aria-label="Choose a year">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {years.map((eligibleYear) => (
          <SelectItem key={eligibleYear} value={String(eligibleYear)}>
            {formatReviewYear(eligibleYear, currentYear)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export default YearPicker;
