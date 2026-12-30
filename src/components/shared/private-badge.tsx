import { LockIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Marks a Private Book (GLOSSARY). Render it only for books whose effective privacy is private. */
const PrivateBadge = ({ className }: { className?: string }): React.ReactElement => (
  <Badge variant="secondary" className={cn("gap-1", className)}>
    <LockIcon aria-hidden />
    Private
  </Badge>
);

export default PrivateBadge;
