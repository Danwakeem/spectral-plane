import { useState } from "react";
import { MenuIcon, MonitorIcon, MoonIcon, PaletteIcon, SunIcon, UserIcon, LogOutIcon, FileTextIcon, KeyRoundIcon, LayoutTemplateIcon, MessageSquareIcon } from "lucide-react";
import { Link, useMatch } from "react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { SessionData } from "@/lib/api";
import { setMode, setTheme, useMode, useTheme, type Mode, type Theme } from "@/lib/appearance";
import { cn } from "@/lib/utils";
import { Planet } from "./planet";

export function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <Planet className="h-6 w-auto" />
      <span className="w-[7.8rem] shrink-0 whitespace-nowrap font-pixel text-lg leading-none font-semibold tracking-tight">Spectral Plane</span>
    </span>
  );
}

/** The brand in the bar goes to the top level of Pages (T-0145); same size and place as the plain brand. */
function HomeBrand() {
  return (
    <Link to="/pages" aria-label="Spectral Plane, home" className="block cursor-pointer rounded-md no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
      <Brand />
    </Link>
  );
}

const initial = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? "?";

function Person({ session, size }: { session: SessionData; size?: "sm" }) {
  return (
    <Avatar className={size === "sm" ? "size-6" : undefined}>
      {session.picture !== null && <AvatarImage src={session.picture} alt="" />}
      <AvatarFallback>{initial(session.name)}</AvatarFallback>
    </Avatar>
  );
}

/** Sign out stays a plain form post with the form token, as on the server-rendered pages: it works with or without script. */
export function SignOut({ session, children, className }: { session: SessionData; children: React.ReactNode; className?: string }) {
  return (
    <form method="post" action="/auth/sign-out" className={className}>
      <input type="hidden" name="csrf" value={session.csrf} />
      {children}
    </form>
  );
}

function Appearance() {
  const mode = useMode();
  const theme = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-10 md:size-9" aria-label="Appearance">
          <PaletteIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Mode</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={mode} onValueChange={(value) => setMode(value as Mode)}>
            <DropdownMenuRadioItem value="system"><MonitorIcon />System</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="light"><SunIcon />Light</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark"><MoonIcon />Dark</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
            <DropdownMenuRadioItem value="normal">Normal</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="arcade">Arcade</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TopBar({ session }: { session: SessionData }) {
  const [open, setOpen] = useState(false);
  const onPages = useMatch("/pages") !== null;
  const onBrowse = useMatch("/browse") !== null;
  const onAccess = useMatch("/access") !== null;
  const onAccount = useMatch("/account") !== null;
  const onAssistant = useMatch("/assistant/*") !== null;
  return (
    <header className="sticky top-0 z-30 bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
        {/* A phone: a hamburger on the left opens a sheet with every place and Sign out. */}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="-ml-2 size-10 md:hidden" aria-label="Open menu">
              <MenuIcon />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 gap-0 p-0">
            <SheetHeader className="border-b px-5 py-4">
              <SheetTitle><Brand /></SheetTitle>
              <SheetDescription className="sr-only">Where to go, and Sign out</SheetDescription>
            </SheetHeader>
            <nav className="flex flex-col gap-1 p-3" aria-label="Main">
              <Button asChild variant={onPages ? "secondary" : "ghost"} className="h-10 justify-start gap-3 px-3 text-base">
                <Link to="/pages" aria-current={onPages ? "page" : undefined} onClick={() => setOpen(false)}><FileTextIcon />Pages</Link>
              </Button>
              <Button asChild variant={onBrowse ? "secondary" : "ghost"} className="h-10 justify-start gap-3 px-3 text-base">
                <Link to="/browse" aria-current={onBrowse ? "page" : undefined} onClick={() => setOpen(false)}><LayoutTemplateIcon />Browse</Link>
              </Button>
              {session.assistant && (
                <Button asChild variant={onAssistant ? "secondary" : "ghost"} className="h-10 justify-start gap-3 px-3 text-base">
                  <Link to="/assistant" aria-current={onAssistant ? "page" : undefined} onClick={() => setOpen(false)}><MessageSquareIcon />Assistant</Link>
                </Button>
              )}
              <Button asChild variant={onAccess ? "secondary" : "ghost"} className="h-10 justify-start gap-3 px-3 text-base">
                <Link to="/access" aria-current={onAccess ? "page" : undefined} onClick={() => setOpen(false)}><KeyRoundIcon />Access</Link>
              </Button>
              <Button asChild variant={onAccount ? "secondary" : "ghost"} className="h-10 justify-start gap-3 px-3 text-base">
                <Link to="/account" aria-current={onAccount ? "page" : undefined} onClick={() => setOpen(false)}><UserIcon />Account</Link>
              </Button>
            </nav>
            <div className="mt-auto border-t p-3">
              <div className="flex items-center gap-3 px-3 pt-1 pb-3">
                <Person session={session} />
                <span className="min-w-0 truncate text-sm font-medium">{session.name}</span>
              </div>
              <SignOut session={session}>
                <Button type="submit" variant="ghost" className="h-10 w-full justify-start gap-3 px-3 text-base"><LogOutIcon />Sign out</Button>
              </SignOut>
            </div>
          </SheetContent>
        </Sheet>

        <div className="mx-auto md:mx-0 md:mr-4"><HomeBrand /></div>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          <Button asChild variant="ghost" size="sm" className="h-8 px-3 text-sm">
            <Link to="/pages" aria-current={onPages ? "page" : undefined} className={cn(onPages ? "bg-muted text-foreground" : "text-muted-foreground")}>Pages</Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="h-8 px-3 text-sm">
            <Link to="/browse" aria-current={onBrowse ? "page" : undefined} className={cn(onBrowse ? "bg-muted text-foreground" : "text-muted-foreground")}>Browse</Link>
          </Button>
          {session.assistant && (
            <Button asChild variant="ghost" size="sm" className="h-8 px-3 text-sm">
              <Link to="/assistant" aria-current={onAssistant ? "page" : undefined} className={cn(onAssistant ? "bg-muted text-foreground" : "text-muted-foreground")}>Assistant</Link>
            </Button>
          )}
          <Button asChild variant="ghost" size="sm" className="h-8 px-3 text-sm">
            <Link to="/access" aria-current={onAccess ? "page" : undefined} className={cn(onAccess ? "bg-muted text-foreground" : "text-muted-foreground")}>Access</Link>
          </Button>
        </nav>

        <div className="ml-auto flex items-center gap-1 max-md:absolute max-md:right-3">
          <Appearance />
          <div className="hidden md:block">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu">
                  <Person session={session} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
                  <Person session={session} size="sm" />
                  <span className="min-w-0 truncate text-sm font-medium text-foreground">{session.name}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/account" aria-current={onAccount ? "page" : undefined}><UserIcon />Account</Link>
                </DropdownMenuItem>
                <SignOut session={session}>
                  {/* Kept open on select: closing the menu would unmount the form before the browser submits it. */}
                  <DropdownMenuItem asChild onSelect={(event) => event.preventDefault()}>
                    <button type="submit" className="w-full"><LogOutIcon />Sign out</button>
                  </DropdownMenuItem>
                </SignOut>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </header>
  );
}
