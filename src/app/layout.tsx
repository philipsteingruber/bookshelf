import "@/app/globals.css";

import { ClerkProvider } from "@clerk/nextjs";
import { fontVariables } from "@/app/fonts";
import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { Toaster } from "sonner";

import DevThemeTools from "@/components/theme/dev-theme-tools";
import ThemeAttributeSync from "@/components/theme/theme-attribute-sync";
import { SidebarProvider } from "@/components/ui/sidebar";
import { THEME_PRE_PAINT_SCRIPT } from "@/lib/theme/themes";
import { TRPCProvider } from "@/trpc/client";

export const metadata: Metadata = {
  title: "Bookshelf",
  description: "NextJS based reading tracker",
};

const Layout = ({ children }: { children: React.ReactNode }): React.ReactElement => {
  return (
    <ClerkProvider>
      <TRPCProvider>
        <html lang="en" className={fontVariables} suppressHydrationWarning style={{ scrollbarGutter: "stable" }}>
          <head>
            {/* Applies this device's Theme before the first paint; see THEME_PRE_PAINT_SCRIPT. */}
            <script dangerouslySetInnerHTML={{ __html: THEME_PRE_PAINT_SCRIPT }} />
          </head>
          <body className={`flex h-full w-full flex-col overflow-y-scroll antialiased`} suppressHydrationWarning>
            <ThemeAttributeSync />
            {/* next-themes owns Appearance (the light/dark class); the Theme is a separate data-theme attribute. */}
            <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
              <SidebarProvider className="h-full w-full" style={{ "--sidebar-width": "13rem" } as React.CSSProperties}>
                <NuqsAdapter>{children}</NuqsAdapter>
              </SidebarProvider>
            </ThemeProvider>
            <Toaster />
            {/* Theme comparison panel and shortcut; renders nothing outside development. Remove with #83. */}
            <DevThemeTools />
          </body>
        </html>
      </TRPCProvider>
    </ClerkProvider>
  );
};

export default Layout;
