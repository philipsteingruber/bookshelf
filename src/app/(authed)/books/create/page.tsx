import { RedirectToSignIn } from "@clerk/nextjs";
import { currentUser } from "@clerk/nextjs/server";

import CreateBookForm from "@/components/books/create-form";
import PageHeader from "@/components/layout/page-header";

const Page = async (): Promise<React.ReactElement> => {
  const user = await currentUser();

  if (!user) {
    return <RedirectToSignIn />;
  }

  return (
    <>
      <PageHeader
        title="Add a book"
        description="Fill in the form below, and click the Upload button to upload a cover image."
      />
      <div className="flex h-full w-full flex-col items-center justify-center">
        <CreateBookForm />
      </div>
    </>
  );
};

export default Page;
