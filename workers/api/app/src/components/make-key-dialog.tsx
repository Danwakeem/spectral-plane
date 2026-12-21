// Make a key (T-0219, FDN-095). A new publish key is a bearer secret. It is in the answer of one request, held here in this component's own state (never in router
// data, the address, history, storage or a cookie), shown as text with Copy, and gone when the dialog closes: the dialog is mounted only while it is open, so
// closing it unmounts the state. The page behind it never sees the key; the keys list it reads again has the new row (name, date) and never a secret.
import { useState, type FormEvent } from "react";
import { KeyRoundIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { makeKey } from "@/lib/api";

/** What a refusal says, by its code: fixed words, never the server's. */
const WORDS: Record<string, string> = {
  conflict: "You already have 5 keys in use. Revoke one first, then make another.",
  invalid_request: "Nothing was made: a key's name is 1 to 64 letters, digits, spaces or punctuation (no accents or emoji).",
  held: "Nothing was made: a way was added to this account because its address matched less than 7 days ago, and this session did not sign in with a way that was here before it. Sign in with an older way to make a key, or wait.",
};
const FAILED = "Nothing was made. Please try again.";

export function MakeKeyDialog({ csrf, onMade, onClose }: { csrf: string; /** Called once a key exists, so the keys list is read again. It is given no key. */ onMade: () => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [making, setMaking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const [copy, setCopy] = useState<"copied" | "by-hand" | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (making) return;
    setMaking(true);
    setProblem(null);
    try {
      const done = await makeKey(csrf, name);
      if (done.ok) {
        setMade({ name: name.trim(), key: done.key });
        onMade();
      } else setProblem(WORDS[done.code] ?? FAILED);
    } catch {
      setProblem(FAILED);
    } finally {
      setMaking(false);
    }
  };
  const copyKey = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key);
      setCopy("copied");
    } catch {
      setCopy("by-hand");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* With a key on the screen, only the Done button or Escape closes: a stray click outside must not drop the one chance to copy it. */}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" onInteractOutside={(event) => made !== null && event.preventDefault()}>
        {made === null ? (
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Make a key</DialogTitle>
              <DialogDescription>A key lets one tool publish pages as you. Name it after the tool, so you can revoke it alone.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="key-name">Name</Label>
              <Input id="key-name" name="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={64} required placeholder="laptop" autoComplete="off" autoFocus className="max-md:h-10" />
            </div>
            {problem !== null && (
              <p role="alert" data-key-problem="" className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive">
                {problem}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" className="max-md:h-10" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={making} className="max-md:h-10">
                <KeyRoundIcon />
                Make a key
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <div data-new-key="" className="space-y-4">
            <DialogHeader>
              <DialogTitle>Your new key</DialogTitle>
              <DialogDescription>
                The key “{made.name}” is made. Copy it now: it is shown this once and cannot be shown again.
              </DialogDescription>
            </DialogHeader>
            <p data-key-text="" aria-label="New key" className="select-all break-all rounded-md border bg-muted px-3 py-2 font-mono text-xs">
              {made.key}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" size="sm" onClick={() => void copyKey(made.key)}>
                {copy === "copied" ? "Copied" : "Copy"}
              </Button>
              {copy === "by-hand" && (
                <p role="status" className="text-sm text-muted-foreground">
                  Your browser did not let this page copy. Select the key and copy it by hand.
                </p>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Give it to your agent or tool as <code>Authorization: Bearer</code> followed by the key, at <code>{window.location.origin}/mcp</code>. Anyone who has it can publish as you until you revoke it.
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" className="max-md:h-10" onClick={onClose}>
                Done
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
