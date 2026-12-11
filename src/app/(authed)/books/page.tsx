import { Suspense } from "react";

import LibraryPage from "@/components/books/library-page";
import PageHeader from "@/components/layout/page-header";
import LoadingState from "@/components/loading-state";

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
