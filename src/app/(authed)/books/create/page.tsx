import { RedirectToSignIn } from "@clerk/nextjs";
import { currentUser } from "@clerk/nextjs/server";

import CreateBookForm from "@/components/book-form/create-book-form";
import PageHeader from "@/components/layout/page-header";

const CreateBookPage = async (): Promise<React.ReactElement> => {
  const user = await currentUser();

  if (!user) {
    return <RedirectToSignIn />;
  }

  return (
    <>
      <PageHeader
        title="Add a book"
        description="Fill in the form below. For a cover image, drop in a file or enter an image URL."
      />
      <div className="flex h-full w-full flex-col items-center justify-center">
        <CreateBookForm />
      </div>
    </>
  );
};

export default CreateBookPage;
