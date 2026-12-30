import { Suspense } from "react";

import PageHeader from "@/components/layout/page-header";
import LibraryPage from "@/components/library/library-page";
import LoadingState from "@/components/shared/loading-state";

const Page = (): React.ReactElement => {
  return (
    <>
      <PageHeader title="Library" />
      <Suspense fallback={<LoadingState />}>
        <LibraryPage />
      </Suspense>
    </>
  );
};

export default Page;
