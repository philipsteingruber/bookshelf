import { IN_PROGRESS_SUFFIX } from "@/lib/year-in-review/in-progress-label";

import SlideFrame from "../slide-frame";

interface IntroSlideProps {
  year: number;
  isInProgress: boolean;
}

const IntroSlide = ({ year, isInProgress }: IntroSlideProps): React.ReactElement => {
  return (
    <SlideFrame eyebrow="Year in Review">
      <h2 className="text-6xl font-bold tracking-tight sm:text-8xl">{year}</h2>
      {isInProgress && (
        <span className="text-muted-foreground text-lg font-medium sm:text-xl">{IN_PROGRESS_SUFFIX}</span>
      )}
      <p className="text-muted-foreground max-w-sm text-sm sm:text-base">
        {isInProgress ? "Here's how your year of reading is shaping up." : "Here's your year of reading."}
      </p>
    </SlideFrame>
  );
};

export default IntroSlide;
