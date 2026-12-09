"use client";

import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import type { YearInReview } from "@/lib/year-in-review/year-in-review";

import { storySlides } from "./slides";

interface StoryProps {
  review: YearInReview;
}

/** The click-through Story: swipe on mobile, arrows and keyboard on desktop, no auto-advance. */
const Story = ({ review }: StoryProps): React.ReactElement => {
  const slides = storySlides
    .map(({ key, render }) => ({ key, content: render(review) }))
    .filter((slide) => slide.content != null);

  return (
    <Carousel
      opts={{ loop: false }}
      className="w-full focus-visible:outline-none"
      aria-label={`Year in Review ${review.year}`}
      tabIndex={0}
    >
      <CarouselContent>
        {slides.map((slide, index) => (
          <CarouselItem key={slide.key} aria-label={`Slide ${index + 1} of ${slides.length}`}>
            {slide.content}
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious className="hidden sm:inline-flex" />
      <CarouselNext className="hidden sm:inline-flex" />
    </Carousel>
  );
};

export default Story;
