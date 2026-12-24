// A page's short name on its owner's connected domain (T-0246): the line that shows the address, with its copy button, and the dialog that sets it.
import { useState } from "react";
import { CopyIcon } from "lucide-react";
import { Frame, refusedWords, Said } from "@/components/folder-dialogs";
import { AlertDialogCancel, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setPageName, type Change, type PageData } from "@/lib/api";
import { copyShortAddress, shortAddressOf } from "@/lib/copy-link";
import { cn } from "@/lib/utils";

/** `<domain>/<name>` and a copy button, or nothing for a page without a short address. */
export function ShortAddress({ page, say, className }: { page: PageData; say: (ok: boolean, text: string) => void; className?: string }) {
  const address = shortAddressOf(page);
  if (address === null) return null;
  return (
    <div className={cn("flex min-w-0 items-center gap-1 text-xs text-muted-foreground", className)} data-short-address="">
      <span className="min-w-0 font-mono [overflow-wrap:anywhere]">{page.domain}/<wbr />{page.shortName}</span>
      <Button type="button" variant="ghost" size="icon" className="relative z-10 size-10 shrink-0 md:size-7" aria-label={`Copy the short address of ${page.title}`} title="Copy short address" onClick={() => copyShortAddress(page, say)}>
        <CopyIcon className="size-3.5" />
      </Button>
    </div>
  );
}

/** "Short name…": the name, the address it gives, Save and Remove name. `start` is called as a change starts, and what it gives back after a change the server made (null: the name was removed). */
export function ShortNameDialog({ page, csrf, space, start, onClose }: { page: PageData; csrf: string; space: string | null; start: () => (name: string | null) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(page.shortName ?? "");
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // As the server reads it.
  const read = name.trim().toLowerCase();
  async function send(to: string | null) {
    setBusy(true);
    const done = start();
    const answer: Change = await setPageName(csrf, page.id, to, space);
    if (answer.ok) {
      await done(to === null ? null : read);
      onClose();
      return;
    }
    setBusy(false);
    setSaid(refusedWords(answer, "Nothing was saved. Please try again."));
  }
  return (
    <Frame title="Short name" description={<>A short address for “{page.title}” on your domain. Letters a to z, digits and “-”. A page appears on the domain’s home once it is public and has a short name.</>} onClose={onClose}>
      <form
        className="grid min-w-0 gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send(name);
        }}
      >
        <label htmlFor="short-name" className="sr-only">Short name</label>
        <Input id="short-name" value={name} onChange={(event) => {
            setName(event.target.value);
            // What was refused is no longer what is in the field.
            setSaid(null);
          }} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus className="max-md:h-10" />
        <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground" data-short-preview="">
          Address: <span className="font-mono text-foreground">{page.domain}/{read === "" ? "…" : read}</span>
        </p>
        {page.visibility === "restricted" && <p className="text-sm text-muted-foreground">This page is private. The address opens it only while the page is public.</p>}
        <Said words={said} />
        <AlertDialogFooter>
          {page.shortName ? (
            <Button type="button" variant="ghost" className="text-destructive sm:mr-auto" disabled={busy} onClick={() => void send(null)}>Remove name</Button>
          ) : null}
          <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
          <Button type="submit" disabled={busy || read === ""}>Save</Button>
        </AlertDialogFooter>
      </form>
    </Frame>
  );
}
