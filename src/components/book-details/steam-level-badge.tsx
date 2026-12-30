import { Badge } from "@/components/ui/badge";
import { formatSteamLevel, toSteamLevel } from "@/lib/book/steam-level";

/** A book's Steam Level as a read-only chip. It comes from the Calibre sync and isn't edited here. */
const SteamLevelBadge = ({
  level,
  className,
}: {
  level: number | null;
  className?: string;
}): React.ReactElement | null => {
  const steamLevel = toSteamLevel(level);
  if (steamLevel === null) return null;

  return (
    <Badge variant="outline" className={className}>
      {`Steam ${formatSteamLevel(steamLevel)}`}
    </Badge>
  );
};

export default SteamLevelBadge;
