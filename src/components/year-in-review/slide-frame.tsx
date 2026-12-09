import { cn } from "@/lib/utils";

interface SlideFrameProps {
  eyebrow?: string;
  children: React.ReactNode;
  className?: string;
}

/** Shared full-height layout for a Story slide: one centred stat at a time. */
const SlideFrame = ({ eyebrow, children, className }: SlideFrameProps): React.ReactElement => {
  return (
    <div
      className={cn(
        "bg-card text-card-foreground flex min-h-[60vh] w-full flex-col items-center justify-center gap-4 rounded-xl border p-6 text-center sm:min-h-[28rem] sm:p-10",
        className,
      )}
    >
      {eyebrow && (
        <span className="text-muted-foreground text-xs font-semibold tracking-widest uppercase">{eyebrow}</span>
      )}
      {children}
    </div>
  );
};

export default SlideFrame;
