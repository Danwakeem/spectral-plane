// What one chat with the assistant holds outside React (T-0264), read with useSyncExternalStore (FDN-027): its messages, what is being
// written and sent, and its socket. The socket only brings messages of other devices sooner: every message also comes with a load or
// with the answer to a send. One that closes is opened again on the next thing that happens (the tab shown, the browser online, a
// send), never by a timer.
import { openChatSocket, sendChatMessage, type MessageData } from "./api";

export interface ChatView {
  messages: readonly MessageData[];
  /** What is in the box. */
  draft: string;
  /** The words being sent, while the turn runs. */
  pending: string | null;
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
}

const EMPTY: ChatView = { messages: [], draft: "", pending: null, refusal: null, deleted: false };
const NOT_SENT = "Your message was not sent. Reload the page and try again.";
const LOST = "No answer came back. Reload the page and look before you send it again.";

/** The chat at `chatId`; with null, the chat not made yet, which has no socket. */
function createChatStore(chatId: string | null): ChatStore {
  let view = EMPTY;
  let socket: WebSocket | null = null;
  const listeners = new Set<() => void>();
  const set = (next: Partial<ChatView>) => {
    view = { ...view, ...next };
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
  const connect = () => {
    if (chatId === null || socket !== null || listeners.size === 0 || view.deleted) return;
    const opened = openChatSocket(chatId);
    socket = opened;
    opened.onmessage = (event) => {
      const frame = JSON.parse(String(event.data)) as { type?: string; messages?: MessageData[]; message?: MessageData };
      if (frame.type === "messages" && frame.messages) read(frame.messages);
      else if (frame.type === "message" && frame.message) add([frame.message]);
    };
    opened.onclose = (event) => {
      if (socket !== opened) return;
      socket = null;
      if (event.reason === "deleted") set({ deleted: true });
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
  const sending = (words: string) => set({ pending: words, draft: "", refusal: null });
  const refused = (words: string, why: string | null) => set({ pending: null, draft: words, refusal: why ?? NOT_SENT });
  const sent = () => set({ pending: null });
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
