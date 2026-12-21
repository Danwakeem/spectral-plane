// The space picker of the Pages screen (T-0212, FDN-091): Personal first, then the shared spaces the person belongs to, then "New space…".
// The choice is the address (`/pages?space=<id>`), so a link in the menu is all it takes. Space names are people's own text, drawn as text only;
// only the person's own role is shown, never another member.
import { useState } from "react";
import { CheckIcon, ChevronsUpDownIcon, LogOutIcon, PlusIcon, SettingsIcon, UsersIcon } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { NameDialog } from "@/components/folder-dialogs";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { makeSpace, type SpaceData } from "@/lib/api";
import { pagesAddress } from "@/lib/spaces";
import { cn } from "@/lib/utils";

const ROLE = { viewer: "Viewer", contributor: "Contributor", admin: "Admin" } as const;

/** `current` is the id of the space the address names, or null for Personal. */
export function SpacePicker({ spaces, current, csrf }: { spaces: SpaceData[]; current: string | null; csrf: string }) {
  const navigate = useNavigate();
  const [making, setMaking] = useState(false);
  const here = current === null ? undefined : spaces.find((s) => s.id === current);
  const label = current === null ? "Personal" : (here?.name ?? "Unknown space");
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" aria-label={`Space: ${label}`} data-space-picker className="min-w-0 max-w-[55%] justify-between gap-2 max-md:h-10 sm:max-w-xs">
            <UsersIcon aria-hidden="true" />
            <span className="truncate">{label}</span>
            <ChevronsUpDownIcon className="text-muted-foreground" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-2rem)]">
          <DropdownMenuItem asChild>
            <Link to={pagesAddress(null)} aria-current={current === null ? "true" : undefined} className="max-md:min-h-10">
              <span className="flex-1 truncate">Personal</span>
              {current === null && <CheckIcon aria-hidden="true" />}
            </Link>
          </DropdownMenuItem>
          {spaces.map((space) => (
            <DropdownMenuItem key={space.id} asChild>
              <Link to={pagesAddress(space.id)} aria-current={current === space.id ? "true" : undefined} className="max-md:min-h-10">
                <span className="min-w-0 flex-1 truncate">{space.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{ROLE[space.role]}</span>
                {current === space.id && <CheckIcon aria-hidden="true" />}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {here !== undefined && (
            <DropdownMenuItem asChild>
              <Link to={`/spaces/${here.id}`} data-manage-space="" className="max-md:min-h-10">
                {here.role === "admin" ? <SettingsIcon /> : <LogOutIcon />}
                {here.role === "admin" ? "Manage space" : "Leave space…"}
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className={cn("max-md:min-h-10")} onSelect={() => setMaking(true)}>
            <PlusIcon />
            New space…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {making && (
        <NameDialog
          title="New space"
          description="A space is a place to keep pages with other people. You are its Admin."
          label="Space name"
          initial=""
          action="Create space"
          run={async (name) => {
            const done = await makeSpace(csrf, name);
            if (!done.ok) return { ok: false, code: "refused", message: done.message };
            void navigate(pagesAddress(done.space.id));
            return { ok: true, body: {} };
          }}
          onClose={() => setMaking(false)}
        />
      )}
    </>
  );
}
