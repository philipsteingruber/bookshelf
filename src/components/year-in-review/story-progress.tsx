import { PauseIcon, PlayIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

interface StoryProgressProps {
  /** Fill of each slide's bar, from 0 to 1, in slide order. */
  progress: number[];
  isPlaying: boolean;
  canPlay: boolean;
  onTogglePause: () => void;
}

/** Segmented progress bars across the top of the Story, one per slide, plus a play/pause button. */
const StoryProgress = ({ progress, isPlaying, canPlay, onTogglePause }: StoryProgressProps): React.ReactElement => {
  return (
    <div className="mb-3 flex items-center gap-2">
      {/* The slides already announce "Slide n of m", so the bars are visual only. */}
      <div className="flex flex-1 gap-1" aria-hidden>
        {progress.map((fill, index) => (
          <Progress key={index} value={fill * 100} className="h-1" />
        ))}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        onClick={onTogglePause}
        disabled={!canPlay}
        aria-label={isPlaying ? "Pause Story" : "Play Story"}
      >
        {isPlaying ? <PauseIcon /> : <PlayIcon />}
      </Button>
    </div>
  );
};

export default StoryProgress;
