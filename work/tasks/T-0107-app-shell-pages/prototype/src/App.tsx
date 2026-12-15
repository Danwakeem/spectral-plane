import { useState, useSyncExternalStore } from "react"
import {
  ArchiveIcon, ArchiveRestoreIcon, BotIcon, CheckIcon, CopyIcon, ExternalLinkIcon, FileTextIcon, ImageOffIcon,
  KeyRoundIcon, LogOutIcon, MenuIcon, MessageSquareIcon, MoonIcon, MonitorIcon, PaletteIcon, MoreHorizontalIcon, PlusIcon, SunIcon,
  UnlinkIcon, UserIcon, ImageIcon, Trash2Icon,
} from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetClose } from "@/components/ui/sheet"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { AGENTS, KEYS, PAGES, type Key, type Page } from "./data"
import { PICTURE } from "./avatar"
import { Planet, Star, setVariant, useVariant, type Variant } from "./pixel"
import { GithubMark, GoogleMark } from "./marks"

type Route = "pages" | "keys" | "account"
const NAV: { id: Route; label: string; icon: typeof FileTextIcon }[] = [
  { id: "pages", label: "Pages", icon: FileTextIcon },
  { id: "keys", label: "Access", icon: KeyRoundIcon },
  { id: "account", label: "Account", icon: UserIcon },
]

// mode: "system" follows the device; "light" / "dark" are the person's own choice, kept in localStorage
type Mode = "system" | "light" | "dark"
const media = matchMedia("(prefers-color-scheme: dark)")
const modeListeners = new Set<() => void>()
let mode: Mode = "system"
try { const m = localStorage.getItem("mode"); if (m === "light" || m === "dark") mode = m } catch { /* no storage in an embedded preview */ }
const applyMode = () => {
  document.documentElement.classList.toggle("dark", mode === "dark" || (mode === "system" && media.matches))
  modeListeners.forEach((l) => l())
}
media.addEventListener("change", applyMode)
applyMode()
function setMode(v: Mode) {
  mode = v
  try { if (v === "system") localStorage.removeItem("mode"); else localStorage.setItem("mode", v) } catch { /* no storage in an embedded preview */ }
  applyMode()
}
const subscribeMode = (l: () => void) => { modeListeners.add(l); return () => modeListeners.delete(l) }
const useMode = () => useSyncExternalStore(subscribeMode, () => mode)

function ThemeToggle() {
  const mode = useMode()
  const variant = useVariant()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Appearance" />}>
        <PaletteIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Mode</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={mode} onValueChange={(v) => setMode(v as Mode)}>
            <DropdownMenuRadioItem value="system"><MonitorIcon />System</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="light"><SunIcon />Light</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark"><MoonIcon />Dark</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={variant} onValueChange={(v) => setVariant(v as Variant)}>
            <DropdownMenuRadioItem value="soft">Normal</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="arcade">Arcade</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <Planet className="h-6 w-auto" />
      <span className="font-pixel text-lg font-semibold leading-none tracking-tight">Spectral Plane</span>
    </div>
  )
}

function TopBar({ route, go }: { route: Route; go: (r: Route) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-30 bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
        {/* phone: hamburger + sheet */}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden -ml-2" aria-label="Open menu" />}>
            <MenuIcon />
          </SheetTrigger>
          <SheetContent side="left" showCloseButton={false} className="w-72 p-0">
            <SheetHeader className="border-b px-5 py-4"><SheetTitle><Brand /></SheetTitle></SheetHeader>
            <nav className="flex flex-col gap-1 p-3">
              {NAV.map((n) => (
                <Button key={n.id} variant={route === n.id ? "secondary" : "ghost"} size="lg" aria-current={route === n.id ? "page" : undefined} className="h-10 justify-start gap-3 px-3 text-base"
                  onClick={() => { go(n.id); setOpen(false) }}>
                  <n.icon /> {n.label}
                </Button>
              ))}
            </nav>
            <div className="mt-auto border-t p-3">
              <div className="flex items-center gap-3 px-3 pb-3 pt-1">
                <Avatar><AvatarImage src={PICTURE} alt="" /><AvatarFallback>D</AvatarFallback></Avatar>
                <div className="text-sm font-medium">Dan</div>
              </div>
              <SheetClose render={<Button variant="ghost" size="lg" className="h-10 w-full justify-start gap-3 px-3 text-base" />}>
                <LogOutIcon /> Sign out
              </SheetClose>
            </div>
          </SheetContent>
        </Sheet>

        <div className="mx-auto md:mx-0 md:mr-4"><Brand /></div>

        <nav className="hidden items-center gap-1 md:flex">
          {NAV.filter((n) => n.id !== "account").map((n) => (
            <Button key={n.id} variant="ghost" size="sm" aria-current={route === n.id ? "page" : undefined} onClick={() => go(n.id)}
              className={cn("h-8 px-3 text-sm", route === n.id ? "bg-muted text-foreground" : "text-muted-foreground")}>
              {n.label}
            </Button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1 max-md:absolute max-md:right-3">
          <ThemeToggle />
          <div className="hidden md:block">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu" />}>
                <Avatar><AvatarImage src={PICTURE} alt="Dan" /><AvatarFallback>D</AvatarFallback></Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
                  <Avatar size="sm"><AvatarImage src={PICTURE} alt="" /><AvatarFallback>D</AvatarFallback></Avatar>
                  <span className="text-sm font-medium text-foreground">Dan</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => go("account")}><UserIcon /> Account</DropdownMenuItem>
                <DropdownMenuItem><LogOutIcon /> Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </header>
  )
}

function Placeholder() {
  const arcade = useVariant() === "arcade"
  return (
    <div className="relative flex size-full flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_30%_20%,var(--muted),transparent_70%)] text-muted-foreground">
      {arcade ? (
        <>
          <Star className="absolute left-[18%] top-[22%] size-3 text-primary" fill="var(--pixel-star)" />
          <Star className="absolute right-[20%] top-[30%] size-2" fill="var(--pixel-star)" />
          <Star className="absolute bottom-[24%] left-[30%] size-2" fill="var(--pixel-star)" />
          <Planet className="h-10 w-auto opacity-90" />
        </>
      ) : <ImageOffIcon className="size-6 opacity-60" />}
      <span className="text-xs">Preview not ready yet</span>
    </div>
  )
}

function PageCard({ page, onArchive, onRestore, copied, onCopy }: {
  page: Page; onArchive: (p: Page) => void; onRestore: (p: Page) => void; copied: boolean; onCopy: (p: Page) => void
}) {
  return (
    <Card className={cn("group/page relative gap-0 overflow-hidden p-0 transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md", page.archived && "opacity-70")}>
      <div className="relative aspect-[1200/630] w-full overflow-hidden border-b bg-muted">
        {page.img ? (
          <img src={page.img} alt="" loading="lazy" className={cn("size-full object-cover transition-transform duration-300 group-hover/page:scale-[1.02]", page.archived && "grayscale")} />
        ) : (
          <Placeholder />
        )}
        {!page.archived && (
          <span className="pointer-events-none absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-md bg-background/90 text-foreground opacity-0 shadow-sm ring-1 ring-border transition-opacity group-hover/page:opacity-100 group-focus-within/page:opacity-100">
            <ExternalLinkIcon className="size-3.5" />
          </span>
        )}
      </div>
      <div className="flex items-start gap-2 p-4">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-heading text-sm font-medium leading-snug">
            {page.archived ? (
              <span>{page.title}</span>
            ) : (
              <a href={page.url} target="_blank" rel="noreferrer" onClick={(e) => e.preventDefault()}
                className="outline-none after:absolute after:inset-0 after:z-0 after:content-['']">
                {page.title}<span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>v{page.version}</span><span aria-hidden>·</span>
            <span>{page.archived ? "Archived" : "Published"} {page.when.toLowerCase().startsWith("just") || page.when === "Yesterday" ? page.when.toLowerCase() : page.when}</span>
            {page.comments > 0 && (
              <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[11px]"><MessageSquareIcon className="size-3" />{page.comments} open</Badge>
            )}
          </div>
        </div>
        {page.archived ? (
          <Button variant="outline" size="sm" className="relative z-10 -mr-1 shrink-0" onClick={() => onRestore(page)}>
            <ArchiveRestoreIcon /> Restore
          </Button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="relative z-10 -mr-1.5 -mt-1 shrink-0 text-muted-foreground" aria-label={`Actions for ${page.title}`} />}>
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={() => onCopy(page)}>{copied ? <CheckIcon /> : <CopyIcon />} {copied ? "Copied" : "Copy link"}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => onArchive(page)}><ArchiveIcon /> Archive</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </Card>
  )
}

function EmptyMark({ live }: { live: boolean }) {
  if (useVariant() === "arcade") {
    return (
      <div className="relative px-10 py-2">
        <Star className="absolute left-1 top-0 size-3" fill="var(--pixel-star)" />
        <Star className="absolute bottom-1 right-2 size-4" fill="var(--pixel-star)" />
        <Star className="absolute right-0 top-3 size-2" fill="var(--pixel-star)" />
        <Planet className="h-14 w-auto" />
      </div>
    )
  }
  return (
    <div className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
      {live ? <BotIcon className="size-5" /> : <ArchiveIcon className="size-5" />}
    </div>
  )
}

function PagesScreen({ initialPages }: { initialPages: Page[] }) {
  const [pages, setPages] = useState(initialPages)
  const [tab, setTab] = useState<"live" | "archived">("live")
  const [confirm, setConfirm] = useState<Page | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const live = pages.filter((p) => !p.archived)
  const archived = pages.filter((p) => p.archived)
  const shown = tab === "live" ? live : archived
  const set = (id: string, archived: boolean) => setPages((ps) => ps.map((p) => (p.id === id ? { ...p, archived } : p)))
  return (
    <>
      <div className="sky relative mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-bold tracking-tight">Pages</h1>
          <p className="mt-1 text-sm text-muted-foreground">Everything your agents have published as you.</p>
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as "live" | "archived")}>
          <TabsList>
            <TabsTrigger value="live">Published <span className="ml-1 text-muted-foreground">{live.length}</span></TabsTrigger>
            <TabsTrigger value="archived">Archived <span className="ml-1 text-muted-foreground">{archived.length}</span></TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {shown.length === 0 ? (
        <Card className="border-dashed bg-transparent shadow-none">
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <EmptyMark live={tab === "live"} />
            <div>
              <p className="font-medium">{tab === "live" ? "No pages yet" : "Nothing archived"}</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {tab === "live" ? "Connect an agent and ask it to publish your first page. It will show up here with a preview." : "Pages you archive wait here. You can restore them any time."}
              </p>
            </div>
            {tab === "live" && <Button size="sm"><KeyRoundIcon /> Make a key</Button>}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => (
            <PageCard key={p.id} page={p} onArchive={setConfirm} onRestore={(x) => set(x.id, false)} copied={copied === p.id}
              onCopy={(x) => { setCopied(x.id); setTimeout(() => setCopied(null), 1500) }} />
          ))}
        </div>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive this page?</AlertDialogTitle>
            <AlertDialogDescription>
              “{confirm?.title}” stops being visible at its link right away. Nothing is deleted: you can restore it from the Archived tab.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { if (confirm) set(confirm.id, true); setConfirm(null) }}>Archive</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function Revoke({ what, onConfirm }: { what: string; onConfirm: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setOpen(true)}><Trash2Icon /> Revoke</Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke {what}?</AlertDialogTitle>
            <AlertDialogDescription>Anything using it stops working immediately. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { onConfirm(); setOpen(false) }}>Revoke</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function Row({ icon, title, meta, badge, action }: { icon: React.ReactNode; title: string; meta: React.ReactNode; badge?: React.ReactNode; action: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4">
      <div className="grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/50 text-muted-foreground">{icon}</div>
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex items-center gap-2"><span className="truncate text-sm font-medium">{title}</span>{badge}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{meta}</div>
      </div>
      {action}
    </div>
  )
}

function KeysScreen() {
  const [keys, setKeys] = useState<Key[]>(KEYS)
  const [agents, setAgents] = useState(AGENTS)
  const [dlg, setDlg] = useState(false)
  const [name, setName] = useState("")
  const [made, setMade] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const create = () => {
    const secret = "spk_live_7Qm2xVd9LrT4bNw8Kc3HsY1eJz0aPuR6"
    setKeys((k) => [{ id: "k" + Date.now(), name: name.trim() || "Untitled key", created: "Just now", used: "Never", tail: secret.slice(-4) }, ...k])
    setMade(secret)
  }
  const close = (o: boolean) => { setDlg(o); if (!o) { setMade(null); setName(""); setCopied(false) } }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold tracking-tight">Access</h1>
        <p className="mt-1 text-sm text-muted-foreground">Let agents and scripts publish pages as you.</p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1.5"><CardTitle>Publish keys</CardTitle><CardDescription>A key lets one tool publish pages. Make one per tool so you can revoke it alone.</CardDescription></div>
          <Button size="sm" onClick={() => setDlg(true)}><PlusIcon /> New key</Button>
        </CardHeader>
        <CardContent className="p-0">
          <Separator />
          <div className="divide-y">
            {keys.map((k) => (
              <Row key={k.id} icon={<KeyRoundIcon className="size-4" />} title={k.name}
                meta={<>Created {k.created} · Last used {k.used} · <code className="font-mono">spk_••••••••{k.tail}</code></>}
                action={<Revoke what={`“${k.name}”`} onConfirm={() => setKeys((ks) => ks.filter((x) => x.id !== k.id))} />} />
            ))}
            {keys.length === 0 && <p className="px-6 py-8 text-center text-sm text-muted-foreground">No keys yet.</p>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Agents you allowed</CardTitle><CardDescription>Agents you signed in for. An agent that goes unused for 30 days is stopped.</CardDescription></CardHeader>
        <CardContent className="p-0">
          <Separator />
          <div className="divide-y">
            {agents.map((a) => (
              <Row key={a.id} icon={<BotIcon className="size-4" />} title={a.name} badge={<Badge variant="outline">Allowed</Badge>}
                meta={<>Allowed {a.allowed} · Last used {a.used}</>}
                action={<Revoke what={a.name} onConfirm={() => setAgents((x) => x.filter((y) => y.id !== a.id))} />} />
            ))}
            {agents.length === 0 && <p className="px-6 py-8 text-center text-sm text-muted-foreground">You have not allowed an agent yet.</p>}
          </div>
        </CardContent>
      </Card>

      <Dialog open={dlg} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{made ? "Your new key" : "New key"}</DialogTitle>
            <DialogDescription>{made ? "Copy it now. For your safety it is shown only this once." : "Name it after the tool that will use it."}</DialogDescription>
          </DialogHeader>
          {made ? (
            <div className="flex items-center gap-2 rounded-lg border bg-muted/50 p-2 pl-3">
              <code className="min-w-0 flex-1 break-all font-mono text-xs">{made}</code>
              <Button size="sm" variant="outline" onClick={() => setCopied(true)}>{copied ? <CheckIcon /> : <CopyIcon />}{copied ? "Copied" : "Copy"}</Button>
            </div>
          ) : (
            <div className="space-y-2"><Label htmlFor="kn">Name</Label><Input id="kn" placeholder="e.g. Laptop, Claude Code" value={name} onChange={(e) => setName(e.target.value)} /></div>
          )}
          <DialogFooter>
            {made ? <Button onClick={() => close(false)}>Done</Button> : (<><Button variant="outline" onClick={() => close(false)}>Cancel</Button><Button onClick={create}><KeyRoundIcon /> Make key</Button></>)}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AccountScreen() {
  const [name, setName] = useState("Dan")
  const [saved, setSaved] = useState("Dan")
  const [picture, setPicture] = useState<string | null>(PICTURE)
  const [ways, setWays] = useState({ github: true, google: false })
  const [toast, setToast] = useState<string | null>(null)
  const note = (t: string) => setToast(t)
  const providers = [
    { id: "github" as const, label: "GitHub", Mark: GithubMark, how: "Signed in with GitHub" },
    { id: "google" as const, label: "Google", Mark: GoogleMark, how: "Not added yet" },
  ]
  const active = Object.values(ways).filter(Boolean).length
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl font-bold tracking-tight">Account</h1>
        <p className="mt-1 text-sm text-muted-foreground">How you look and how you sign in.</p>
      </div>
      {toast && <div role="status" className="flex items-center gap-2 rounded-lg border bg-muted/50 px-4 py-2.5 text-sm"><CheckIcon className="size-4" />{toast}</div>}

      <Card>
        <CardHeader><CardTitle>Your profile</CardTitle><CardDescription>Shown in the corner of every screen. Never on your published pages.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="flex flex-col items-center gap-3 sm:items-start">
            <Avatar className="size-20"><AvatarImage src={picture ?? undefined} alt="Your picture" /><AvatarFallback className="text-2xl">{saved.slice(0, 1).toUpperCase()}</AvatarFallback></Avatar>
          </div>
          <div className="flex-1 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="dn">Display name</Label>
              <div className="flex gap-2">
                <Input id="dn" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" className="max-w-xs" />
                <Button disabled={name.trim() === saved || name.trim() === ""} onClick={() => { setSaved(name.trim()); note("Name saved.") }}>Save</Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Picture</Label>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => { setPicture(PICTURE); note("Using your GitHub picture.") }}><GithubMark className="size-3.5" /> Use the picture from GitHub</Button>
                <Button variant="outline" size="sm" disabled={!ways.google}><GoogleMark className="size-3.5" /> Use the picture from Google</Button>
                <Button variant="ghost" size="sm" disabled={!picture} onClick={() => { setPicture(null); note("Picture removed. Your initial shows instead.") }}><ImageIcon /> Remove picture</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Ways to sign in</CardTitle><CardDescription>Add a second one so losing access to one never locks you out.</CardDescription></CardHeader>
        <CardContent className="p-0">
          <Separator />
          <div className="divide-y">
            {providers.map(({ id, label, Mark, how }) => (
              <Row key={id} icon={<Mark className="size-4" />} title={label}
                badge={ways[id] ? <Badge variant="outline">In use</Badge> : undefined}
                meta={ways[id] ? how : "Not added yet"}
                action={ways[id]
                  ? <Button variant="outline" size="sm" disabled={active < 2} onClick={() => setWays({ ...ways, [id]: false })}><UnlinkIcon /> Remove</Button>
                  : <Button variant="outline" size="sm" onClick={() => setWays({ ...ways, [id]: true })}><PlusIcon /> Add</Button>} />
            ))}
          </div>
        </CardContent>
        {active < 2 && <CardFooter className="border-t text-xs text-muted-foreground">You can’t remove your only way to sign in.</CardFooter>}
      </Card>
    </div>
  )
}

export default function App({ pages = PAGES, initialRoute = "pages" }: { pages?: Page[]; initialRoute?: Route }) {
  const [route, setRoute] = useState<Route>(((location.hash.slice(1) as Route) || initialRoute))
  const go = (r: Route) => { setRoute(r); try { history.replaceState(null, "", "#" + r) } catch { /* embedded preview */ } window.scrollTo(0, 0) }
  return (
    <TooltipProvider>
      <div className="min-h-screen bg-background text-foreground">
        <TopBar route={route} go={go} />
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          {route === "pages" && <PagesScreen initialPages={pages} />}
          {route === "keys" && <div className="max-w-3xl"><KeysScreen /></div>}
          {route === "account" && <div className="max-w-3xl"><AccountScreen /></div>}
        </main>
      </div>
    </TooltipProvider>
  )
}
