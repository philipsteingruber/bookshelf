"use client";

// global-error replaces the root layout, so it brings its own document and global styles. The app's providers
// (Clerk, tRPC, next-themes, sidebar, Toaster) are not mounted here, so this screen sticks to ShadCN components
// that need none of them and always renders in light Appearance.
import "@/app/globals.css";

import { AlertCircle, RefreshCwIcon } from "lucide-react";
import React from "react";

import { fontVariables } from "@/app/fonts";
import { Button } from "@/components/ui/button";
import { Card, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

const GlobalError = ({ reset }: { error: Error & { digest?: string }; reset: () => void }): React.ReactElement => {
  return (
    <html lang="en" className={fontVariables}>
      <body className="antialiased">
        <main className="flex min-h-screen items-center justify-center p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <div className="flex items-center gap-x-2">
                <AlertCircle className="text-destructive size-5" />
                <CardTitle>Something went wrong</CardTitle>
              </div>
            </CardHeader>
            <CardFooter>
              <Button onClick={reset} variant="outline">
                <RefreshCwIcon className="size-4" />
                Try again
              </Button>
            </CardFooter>
          </Card>
        </main>
      </body>
    </html>
  );
};

export default GlobalError;
