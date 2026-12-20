"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ClerkLoaded, ClerkLoading, SignedIn, SignedOut, SignInButton, UserButton } from "@clerk/nextjs";
import type { LucideIcon } from "lucide-react";
import {
  BookIcon,
  BookOpenIcon,
  BookSearchIcon,
  ChartColumnIcon,
  HistoryIcon,
  LibraryIcon,
  SparklesIcon,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useMounted } from "@/hooks/ui";

import AppearanceToggle from "../appearance-toggle";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";

type SidebarItem = {
  title: string;
  href: string;
  icon: LucideIcon;
};

const sidebarItems: SidebarItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: BookIcon },
  { title: "Library", href: "/books", icon: BookSearchIcon },
  { title: "Series", href: "/series", icon: LibraryIcon },
  { title: "History", href: "/history", icon: HistoryIcon },
  { title: "Stats", href: "/stats", icon: ChartColumnIcon },
  { title: "Recommendations", href: "/recommendations", icon: SparklesIcon },
];

export const AppSidebar = (): React.ReactElement => {
  const currentPathName = usePathname();
  const { setOpenMobile, isMobile, open, toggleSidebar } = useSidebar();
  const isMounted = useMounted();

  const handleNavClick = (): void => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    // On desktop the sidebar collapses to an icon rail, so the toggle at its top stays reachable.
    // On phones it is a drawer; the page headers keep a trigger there to open it.
    <Sidebar collapsible="icon" className="h-full">
      <SidebarHeader />
      <SidebarContent className="justify-between overflow-hidden">
        <SidebarGroup className="px-1 group-data-[collapsible=icon]:px-2">
          <SidebarGroupContent>
            <SidebarMenu className="gap-4">
              <SidebarMenuItem className="mb-4 flex h-10 items-center justify-center">
                <SidebarMenuButton
                  onClick={toggleSidebar}
                  aria-label={isMobile ? "Close sidebar" : open ? "Collapse sidebar" : "Expand sidebar"}
                  aria-expanded={isMobile ? undefined : open}
                  tooltip="Expand sidebar"
                  className="flex size-10 cursor-pointer items-center justify-center group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-1! [&>svg]:size-7!"
                >
                  <BookOpenIcon />
                </SidebarMenuButton>
              </SidebarMenuItem>
              {sidebarItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild tooltip={item.title} isActive={currentPathName === item.href}>
                    <Link
                      href={item.href}
                      className="text-lg font-semibold data-[active=true]:font-semibold"
                      onClick={handleNavClick}
                    >
                      <item.icon className="size-4" /> <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupContent className="flex items-center justify-center gap-x-8 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-y-4">
            <AppearanceToggle />
            {!isMounted ? (
              <Spinner />
            ) : (
              <>
                <ClerkLoading>
                  <Spinner />
                </ClerkLoading>
                <ClerkLoaded>
                  <SignedOut>
                    <SignInButton>
                      <Button>Sign in</Button>
                    </SignInButton>
                  </SignedOut>
                  <SignedIn>
                    <UserButton />
                  </SignedIn>
                </ClerkLoaded>
              </>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter />
    </Sidebar>
  );
};
