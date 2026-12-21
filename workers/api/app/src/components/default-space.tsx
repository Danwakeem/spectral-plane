// Where one key's or agent's pages go when a publish names no space (T-0229, FDN-097): "Publishes to: Personal" or the space's name, with a menu to change it among Personal
// and the spaces where the person is a Contributor or Admin. Space names are people's own text, drawn as text only.
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { DefaultSpaceData, SpaceData } from "@/lib/api";

export function DefaultSpace({ current, spaces, disabled, onChoose }: { current: DefaultSpaceData | null; spaces: SpaceData[]; disabled?: boolean; onChoose: (space: string | null) => void }) {
  const choices = spaces.filter((s) => s.role === "contributor" || s.role === "admin");
  const label = current === null ? "Personal" : current.usable ? (current.name ?? "A space") : "A space you cannot publish in now";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled} data-default-space className="min-w-0 max-w-full justify-between gap-2 max-md:h-10">
          <span className="shrink-0 text-muted-foreground">Publishes to:</span>
          <span className={`truncate ${current !== null && !current.usable ? "text-destructive" : ""}`}>{label}</span>
          <ChevronsUpDownIcon className="text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-2rem)]">
        <DropdownMenuItem className="max-md:min-h-10" onSelect={() => onChoose(null)}>
          <span className="flex-1 truncate">Personal</span>
          {current === null && <CheckIcon aria-hidden="true" />}
        </DropdownMenuItem>
        {choices.map((space) => (
          <DropdownMenuItem key={space.id} className="max-md:min-h-10" onSelect={() => onChoose(space.id)}>
            <span className="min-w-0 flex-1 truncate">{space.name}</span>
            {current?.id === space.id && <CheckIcon aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
