import { Progress } from "@/components/ui/progress";

interface BookProgressBarProps {
  progress: number;
  pageCount: number | null;
}

const LABEL_CLASS = "absolute inset-0 flex items-center justify-center text-sm font-medium";

const BookProgressBar = ({ progress, pageCount }: BookProgressBarProps): React.ReactElement => {
  const percentage = `${Math.round(progress)}%`;
  const label = pageCount
    ? `${percentage} / ${Math.round((progress / 100) * pageCount)}/${pageCount} pages`
    : percentage;

  return (
    <div className="relative w-full">
      <Progress value={progress} className="h-6 rounded-md" />
      <span className={`${LABEL_CLASS} text-foreground`}>{label}</span>
      {/* The same label in the fill's own text colour, clipped to the filled part, keeps it readable on both sides */}
      <span
        aria-hidden
        className={`${LABEL_CLASS} text-primary-foreground transition-all`}
        style={{ clipPath: `inset(0 ${100 - progress}% 0 0)` }}
      >
        {label}
      </span>
    </div>
  );
};

export default BookProgressBar;
