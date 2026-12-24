// What one chat with the assistant holds outside React (T-0264), read with useSyncExternalStore (FDN-027): its messages, what is being
// written and sent, and its socket. The socket only brings messages of other devices sooner: every message also comes with a load or
// with the answer to a send. One that closes is opened again on the next thing that happens (the tab shown, the browser online, a
// send), never by a timer.
import { getChat, openChatSocket, sendChatMessage, type MessageData } from "./api";

export interface ChatView {
  messages: readonly MessageData[];
  /** What is in the box. */
  draft: string;
  /** The words being sent, while the turn runs. */
  pending: string | null;
  /** What of the last send the messages show: nothing yet, the words themselves, or a reply to them. */
  heard: "nothing" | "words" | "reply";
  /** Why the last send did not go, in words. */
  refusal: string | null;
  /** The chat was deleted on another device. */
  deleted: boolean;
}

export interface ChatStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ChatView;
  /** A whole history, from a load or the socket. */
  read(history: readonly MessageData[]): void;
  write(draft: string): void;
  /** The words are on their way: the box empties and the turn shows. */
  sending(words: string): void;
  /** They did not go: they are back in the box, with why. */
  refused(words: string, why: string | null): void;
  sent(): void;
  send(csrf: string, words: string): Promise<void>;
  /** The box of this chat is to take the keyboard when it is drawn: a new chat's box replaces the one on the start screen. */
  focusNext(): void;
  /** True once after `focusNext`. */
  takeFocus(): boolean;
}

const EMPTY: ChatView = { messages: [], draft: "", pending: null, heard: "nothing", refusal: null, deleted: false };
const NOT_SENT = "Your message was not sent. Reload the page and try again.";
const LOST = "No answer came back. Reload the page and look before you send it again.";

/** The words of a send, and the messages there were before it. */
interface Asked {
  words: string;
  before: ReadonlySet<string>;
}

/** A turn adds the person's words and then the reply, and only one turn runs at a time. */
function heardOf(messages: readonly MessageData[], { words, before }: Asked): ChatView["heard"] {
  const at = messages.findIndex((m) => m.role === "user" && m.text === words && !before.has(m.id));
  if (at < 0) return "nothing";
  return messages.slice(at + 1).some((m) => m.role === "assistant") ? "reply" : "words";
}

/** The chat at `chatId`; with null, the chat not made yet, which has no socket. */
function createChatStore(chatId: string | null): ChatStore {
  let view = EMPTY;
  let socket: WebSocket | null = null;
  const listeners = new Set<() => void>();
  /** The send under way, or one that failed and whose reply may still come. */
  let asked: Asked | null = null;
  let focus = false;
  const set = (next: Partial<ChatView>) => {
    view = { ...view, ...next };
    view.heard = asked === null ? "nothing" : heardOf(view.messages, asked);
    // No answer came back to the send, but the reply is there: the turn ran. Nothing is left to warn of or to send again.
    if (asked !== null && view.pending === null && view.heard === "reply") {
      view = { ...view, refusal: null, draft: view.draft === asked.words ? "" : view.draft };
      asked = null;
    }
    for (const listener of listeners) listener();
  };
  // A history is in the server's order; a message newer than its end, heard already, stays after it.
  const read = (history: readonly MessageData[]) => {
    const known = new Set(history.map((m) => m.id));
    const end = history.at(-1)?.at ?? "";
    set({ messages: [...history, ...view.messages.filter((m) => !known.has(m.id) && m.at >= end)] });
  };
  const add = (messages: readonly MessageData[]) => {
    const known = new Set(view.messages.map((m) => m.id));
    set({ messages: [...view.messages, ...messages.filter((m) => !known.has(m.id))] });
  };
  // The chat's object closes its sockets as "deleted" before the chat's row is removed, and removing it can fail: ask before saying so.
  // True only when the chat is not there; no answer says nothing.
  const gone = async () => {
    if ((await getChat(chatId!).catch(() => undefined)) !== null) return false;
    set({ deleted: true });
    return true;
  };
  // `again`: opened after a "deleted" that the chat's row still denied. One that then does not open asks once more, and stops there.
  const connect = (again = false) => {
    if (chatId === null || socket !== null || listeners.size === 0 || view.deleted) return;
    const opened = openChatSocket(chatId);
    socket = opened;
    let up = false;
    opened.onopen = () => {
      up = true;
    };
    opened.onmessage = (event) => {
      const frame = JSON.parse(String(event.data)) as { type?: string; messages?: MessageData[]; message?: MessageData };
      if (frame.type === "messages" && frame.messages) read(frame.messages);
      else if (frame.type === "message" && frame.message) add([frame.message]);
    };
    opened.onclose = (event) => {
      if (socket !== opened) return;
      socket = null;
      if (event.reason === "deleted") void gone().then((yes) => yes || connect(true));
      else if (again && !up) void gone();
    };
  };
  const disconnect = () => {
    const open = socket;
    socket = null;
    open?.close();
  };
  const shown = () => {
    if (document.visibilityState === "visible") connect();
  };
  // A socket from before the network was lost can look open and be dead: a new one.
  const online = () => {
    disconnect();
    connect();
  };
  const sending = (words: string) => {
    asked = { words, before: new Set(view.messages.map((m) => m.id)) };
    set({ pending: words, draft: "", refusal: null });
  };
  const refused = (words: string, why: string | null) => set({ pending: null, draft: words, refusal: why ?? NOT_SENT });
  const sent = () => {
    asked = null;
    set({ pending: null });
  };
  return {
    subscribe(listener) {
      if (listeners.size === 0) {
        document.addEventListener("visibilitychange", shown);
        window.addEventListener("online", online);
      }
      listeners.add(listener);
      connect();
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        document.removeEventListener("visibilitychange", shown);
        window.removeEventListener("online", online);
        disconnect();
      };
    },
    getSnapshot: () => view,
    read,
    write: (draft) => set({ draft }),
    sending,
    refused,
    sent,
    focusNext: () => {
      focus = true;
    },
    takeFocus: () => {
      const take = focus;
      focus = false;
      return take;
    },
    async send(csrf, words) {
      sending(words);
      connect();
      try {
        const done = await sendChatMessage(csrf, chatId!, words, new Date().toLocaleDateString("en-CA"));
        if (!done.ok) return refused(words, done.message);
        add((done.body.messages ?? []) as MessageData[]);
        sent();
      } catch {
        refused(words, LOST);
      }
    },
  };
}

const stores = new Map<string | null, ChatStore>();
/** The store of one chat, kept while the app is open, so that a turn and a draft outlast a look at another screen. */
export function chatStore(chatId: string | null): ChatStore {
  let store = stores.get(chatId);
  if (!store) stores.set(chatId, (store = createChatStore(chatId)));
  return store;
}
export const dropChatStore = (chatId: string) => stores.delete(chatId);
