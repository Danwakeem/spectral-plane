// The assistant's screen (T-0264): the chats beside the open one; on a phone, the list and then the chat. Who may use it is the server's
// answer on the session: without it this screen says so and asks nothing of the assistant's routes. Titles and messages are drawn as text.
import { useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { ArrowLeftIcon, ArrowUpIcon, FileTextIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Link, redirect, useFetcher, useLoaderData, useNavigate, useRevalidator, useRouteLoaderData, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { deleteChat, getChat, getChats, getSession, startChat, type ChatData, type MessageData, type SessionData } from "@/lib/api";
import { chatStore, dropChatStore } from "@/lib/chat-store";
import { cn } from "@/lib/utils";
import { when } from "@/lib/when";

/** The address of a chat not made yet: it is made when its first message is sent, so no empty chat is left behind. */
const NEW = "new";

type Data =
  | { available: false }
  | {
      available: true;
      chats: ChatData[];
      /** What the address names: a chat's id, `new`, or nothing (the list). */
      at: string | null;
      /** The open chat, or null: none is named, it is a new one, or there is none at that id. */
      chat: ChatData | null;
    };

export async function loader({ params }: LoaderFunctionArgs): Promise<Data> {
  // Asked first: a session that may not use the assistant makes no request to its routes.
  if (!(await getSession()).assistant) return { available: false };
  const at = params.chatId ?? null;
  const [chats, read] = await Promise.all([getChats(), at === null || at === NEW ? null : getChat(at)]);
  if (read) chatStore(read.chat.id).read(read.messages);
  return { available: true, chats, at, chat: read?.chat ?? null };
}

interface Outcome {
  message: string | null;
}

/** Deleting a chat. The page it made is the person's and stays. */
export async function action({ request, params }: ActionFunctionArgs) {
  const form = await request.formData();
  const chatId = String(form.get("chatId") ?? "");
  const done = await deleteChat(String(form.get("csrf") ?? ""), chatId);
  if (!done.ok && done.code !== "not_found") return { message: done.message ?? "The chat was not deleted. Please try again." } satisfies Outcome;
  dropChatStore(chatId);
  return params.chatId === chatId ? redirect("/assistant") : ({ message: null } satisfies Outcome);
}

export function Component() {
  const data = useLoaderData() as Data;
  if (!data.available) {
    return (
      <>
        <h1 className="mb-6 font-heading text-3xl font-bold tracking-tight">Assistant</h1>
        <Card className="border-dashed bg-transparent shadow-none">
          <CardContent className="py-16 text-center text-sm">The assistant is not available yet.</CardContent>
        </Card>
      </>
    );
  }
  const { chats, at, chat } = data;
  // A phone shows one of the two: the list, or a chat (and the start screen where there is no chat to list).
  const listOnPhone = at === null && chats.length > 0;
  return (
    <div className="flex h-[calc(100dvh-7.5rem)] min-h-96 flex-col max-md:-my-5 max-md:h-[calc(100dvh-5rem)]">
      <div className={cn("sky relative mb-4 flex h-10 shrink-0 items-center justify-between gap-3", at !== null && "max-md:hidden")}>
        <h1 className="font-heading text-3xl font-bold tracking-tight">Assistant</h1>
        <Button asChild size="sm" className="relative max-md:h-10">
          <Link to={`/assistant/${NEW}`}><PlusIcon />New chat</Link>
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] gap-4 md:grid-cols-[18rem_minmax(0,1fr)]">
        <ChatList chats={chats} at={at} className={cn(!listOnPhone && "max-md:hidden")} />
        {at !== null && at !== NEW && chat === null ? (
          <Card className="border-dashed bg-transparent shadow-none">
            <CardContent className="flex flex-col items-center gap-3 py-16 text-center text-sm">
              <p>This chat is not there. It may have been deleted.</p>
              <Button asChild size="sm" className="max-md:h-10"><Link to="/assistant">Back to your chats</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <Chat key={chat?.id ?? NEW} chat={chat} at={at} className={cn(listOnPhone && "max-md:hidden")} />
        )}
      </div>
    </div>
  );
}

/** Newest first, as the server lists them. */
function ChatList({ chats, at, className }: { chats: ChatData[]; at: string | null; className?: string }) {
  const session = useRouteLoaderData("root") as SessionData;
  const fetcher = useFetcher<Outcome>();
  const [confirming, setConfirming] = useState<ChatData | null>(null);
  const refusal = fetcher.state === "idle" ? fetcher.data?.message : null;
  return (
    <nav aria-label="Chats" className={cn("min-h-0 overflow-y-auto", className)}>
      {refusal && <p role="alert" className="mb-2 rounded-md border border-destructive px-3 py-2 text-sm text-destructive">{refusal}</p>}
      {chats.length === 0 ? (
        <p className="px-1 py-2 text-sm text-muted-foreground">No chats yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {chats.map((chat) => (
            <li key={chat.id} className={cn("flex items-center gap-1 rounded-lg border bg-card pr-1", chat.id === at && "border-primary bg-secondary")}>
              <Link to={`/assistant/${chat.id}`} aria-current={chat.id === at ? "page" : undefined} className="min-w-0 flex-1 rounded-lg px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="block truncate text-sm font-medium">{chat.title}</span>
                <span className="block text-xs text-muted-foreground">{when(chat.updatedAt)}</span>
              </Link>
              <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 text-muted-foreground" aria-label={`Delete the chat “${chat.title}”`} onClick={() => setConfirming(chat)}>
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">The messages of “{confirming?.title}” are removed. The page it made stays in your Pages.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="max-md:h-10">Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" className="max-md:h-10" onClick={() => confirming && void fetcher.submit({ csrf: session.csrf, chatId: confirming.id }, { method: "post" })}>
              Delete chat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </nav>
  );
}

function Chat({ chat, at, className }: { chat: ChatData | null; at: string | null; className?: string }) {
  const session = useRouteLoaderData("root") as SessionData;
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const store = chatStore(chat?.id ?? null);
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const working = view.pending !== null;
  // The socket usually brings the words, and the reply, back before the turn is over: then they are not drawn twice.
  const unheard = view.heard === "nothing" ? view.pending : null;
  const empty = view.messages.length === 0 && !working;

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const words = view.draft.trim();
    if (words === "" || working) return;
    // The box keeps the keyboard through the turn: the Send button that may hold it now is about to be disabled.
    box.current?.focus();
    // The newest message: the list is laid out from its end, so the start of its scroll is the bottom.
    scroller.current?.scrollTo({ top: 0 });
    if (chat !== null) {
      await store.send(session.csrf, words);
    } else {
      store.sending(words);
      const made = await startChat(session.csrf).catch(() => null);
      if (made === null || !made.ok) return store.refused(words, made?.message ?? null);
      const id = (made.body.chat as ChatData).id;
      const theirs = chatStore(id);
      const turn = theirs.send(session.csrf, words);
      // The new chat has a box of its own: it takes the keyboard, unless the person has moved it elsewhere meanwhile.
      if (document.activeElement === box.current) theirs.focusNext();
      await navigate(`/assistant/${id}`, { replace: true });
      // Cleared only now, so that the start screen does not come back for a moment on the way there.
      store.sent();
      await turn;
    }
    // The list's titles and times.
    await revalidator.revalidate();
  }

  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // The Enter that ends an input method's composition is not a send. Safari reports it after the composition, as keyCode 229.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    void send();
  };

  return (
    <section aria-label="Chat" className={cn("flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card", className)}>
      <div className={cn("flex h-12 shrink-0 items-center gap-1 border-b px-3", at === null && "hidden")}>
        <Button asChild variant="ghost" size="icon" className="-ml-2 size-10 md:hidden">
          <Link to="/assistant" aria-label="Back to your chats"><ArrowLeftIcon /></Link>
        </Button>
        <h2 className="min-w-0 truncate text-sm font-semibold">{chat?.title ?? "New chat"}</h2>
      </div>
      {/* Laid out from the end (column-reverse), so the newest message stays in view as messages come, with no script. */}
      <div ref={scroller} className={cn("flex min-h-0 flex-1 overflow-y-auto", empty ? "flex-col" : "flex-col-reverse")}>
        <div className="flex shrink-0 grow flex-col justify-end p-4">
          {empty && <Start suggestions={session.assistant?.suggestions ?? []} onPick={(words) => { store.write(words); box.current?.focus(); }} />}
          <div role="log" aria-label="Messages" aria-live="polite">
            <ul className="flex flex-col gap-4">
              {view.messages.map((message) => <Message key={message.id} message={message} />)}
              {unheard !== null && <Message message={{ id: "pending", role: "user", text: unheard, at: "" }} />}
              {working && view.heard !== "reply" && (
                <li className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="flex gap-1" aria-hidden="true">
                    {["", "[animation-delay:150ms]", "[animation-delay:300ms]"].map((delay) => <span key={delay} className={cn("size-1.5 animate-bounce rounded-full bg-primary motion-reduce:animate-none", delay)} />)}
                  </span>
                  The assistant is working…
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>
      <div className="shrink-0 border-t p-3">
        {view.deleted && <p role="alert" className="mb-2 text-sm text-destructive">This chat was deleted.</p>}
        {view.refusal !== null && <p role="alert" className="mb-2 rounded-md border border-destructive px-3 py-2 text-sm text-destructive [overflow-wrap:anywhere]">{view.refusal}</p>}
        <form onSubmit={send} className="flex items-end gap-2">
          <label htmlFor="assistant-words" className="sr-only">Your message to the assistant</label>
          <textarea
            id="assistant-words"
            ref={(node) => {
              box.current = node;
              if (node && store.takeFocus()) node.focus();
            }}
            rows={2}
            value={view.draft}
            // Read only, not disabled, while a turn runs: a disabled box loses the keyboard.
            readOnly={working}
            disabled={view.deleted}
            onChange={(event) => store.write(event.target.value)}
            onKeyDown={keys}
            placeholder="Say what to make or change"
            className="block max-h-40 min-w-0 flex-1 resize-none rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 read-only:opacity-50 disabled:opacity-50 md:text-sm dark:bg-input/30"
          />
          <Button type="submit" size="icon" className="size-10 shrink-0" aria-label="Send" disabled={working || view.deleted || view.draft.trim() === ""}>
            <ArrowUpIcon />
          </Button>
        </form>
      </div>
    </section>
  );
}

function Start({ suggestions, onPick }: { suggestions: { templateId: string; words: string }[]; onPick: (words: string) => void }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl grow flex-col justify-center gap-4 py-2">
      <div className="text-center">
        <p className="font-heading text-xl font-bold">What shall I make?</p>
        <p className="mt-2 text-sm">I can make a page from a template, then change it as you ask.</p>
        <p className="mt-1 text-sm text-muted-foreground">The page is private until you share it.</p>
        <p className="text-sm text-muted-foreground">Your words are sent to a model run by Cloudflare.</p>
      </div>
      <ul aria-label="Suggestions" className="grid gap-2 sm:grid-cols-2">
        {suggestions.map((suggestion) => (
          <li key={suggestion.templateId}>
            <Button type="button" variant="outline" className="h-full w-full justify-start px-3 py-2 text-left font-normal whitespace-normal" onClick={() => onPick(suggestion.words)}>
              {suggestion.words}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Who said it is in words and in the side it is on, not only in its colour. */
function Message({ message }: { message: MessageData }) {
  const mine = message.role === "user";
  // A reply's address of the page is the link below it, not text to read out.
  const text = message.url === undefined ? message.text : message.text.replace(`: ${message.url}`, ".");
  return (
    <li className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
      <span className="text-xs font-medium text-muted-foreground">{mine ? "You" : "Assistant"}</span>
      <div className={cn("max-w-[85%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]", mine ? "rounded-br-sm bg-secondary text-secondary-foreground" : "rounded-bl-sm border bg-background")}>
        {text}
        {message.artifactId !== undefined && (
          <Button asChild variant="outline" size="sm" className="mt-2 flex w-fit max-md:h-10">
            <Link to={`/pages/${message.artifactId}`}><FileTextIcon />Open the page</Link>
          </Button>
        )}
      </div>
    </li>
  );
}
