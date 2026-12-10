import { cn } from "@/lib/utils";

type PageHeaderProps = {
  /** Rendered as the page's only `h1`. */
  title: React.ReactNode;
  description?: React.ReactNode;
  /** The page's primary actions, shown beside the title and wrapping below it on narrow screens. */
  actions?: React.ReactNode;
  className?: string;
};

const PageHeader = ({ title, description, actions, className }: PageHeaderProps): React.ReactElement => {
  return (
    <header
      className={cn(
        "flex w-full flex-col gap-3 px-4 pt-4 pb-2 sm:flex-row sm:items-start sm:justify-between md:px-8",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight break-words">{title}</h1>
        {description && <p className="text-muted-foreground text-sm">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
};

export default PageHeader;
