import { Suspense } from "react";

import PageHeader from "@/components/layout/page-header";
import LoadingState from "@/components/shared/loading-state";
import StatsPage from "@/components/stats/stats-page";

const Page = (): React.ReactElement => {
  return (
    <>
      <PageHeader title="Stats" description="Your reading over any period, optionally for chosen Genres." />
      <Suspense fallback={<LoadingState />}>
        <StatsPage />
      </Suspense>
    </>
  );
};

export default Page;
