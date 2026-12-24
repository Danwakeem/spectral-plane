// One chat with the in-app assistant: one object per chat (FDN-111, FDN-112, T-0263, R-0028 section 3). It keeps the chat's messages
// and what it needs to change the page it made, and sends each new message to every socket of the chat, so a second device sees it.
//
// It decides nothing about who may use it (AP-009). It is reached only through workers/api/src/agent.ts, which names it from an
// account and a chat id a capability has checked; before every send it asks the core whether each socket's session may still hear it.
// It never holds a session token or a form token: a socket is tagged with the session's fingerprint, the hash the store keeps.
//
// The Agents SDK's plain `Agent`, not `AIChatAgent`: a turn here is not a streamed model conversation, and `AIChatAgent` takes messages,
// history and tool results from the client over the socket. Here a socket only listens: nothing a client sends on one does anything.
// NOTHING of a message is logged.
import { chatIsOpen, maySeeChats, runChatTurn, ASSISTANT_NOT_AVAILABLE, type ChatMade, type ChatMessage, type ChatObject } from "@spectral/core";
import { logAssistantTurn, logEvent } from "@spectral/core/log";
import { Agent, type Connection, type ConnectionContext } from "agents";
import type { Env } from "./env";
import { makeTemplateData } from "./model";
import { artifactStore } from "./store";

/** The most messages a chat keeps: the oldest go first. */
export const CHAT_MESSAGES_KEPT = 200;
/** The header the Worker names a socket's session with: on the request it writes itself, never on one a client sent. */
export const SESSION_HEADER = "x-chat-session";

export class AgentChat extends Agent<Env> implements ChatObject {
  // The SDK's first frames would tell a client the object's name, which holds the account's id.
  static override options = { sendIdentityOnConnect: false };
  // The SDK publishes its events on a diagnostics channel, which a Tail Worker would receive past the log guard (infra/MANUAL.md).
  override observability = undefined;
  /** A turn is running. Kept in memory only, so an object that was evicted is never left busy. */
  private running = false;
  /** The chat's row is gone: nothing more is kept. In memory is enough, as an evicted object has no turn running and a new one finds no row. */
  private gone = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql`CREATE TABLE IF NOT EXISTS chat_messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL)`;
    this.sql`CREATE TABLE IF NOT EXISTS chat_made (one INTEGER PRIMARY KEY, body TEXT NOT NULL)`;
  }

  // A socket only listens. No state of the SDK's is set by a client, none is sent to one, and no method is callable.
  override shouldConnectionBeReadonly(): boolean {
    return true;
  }
  override shouldSendProtocolMessages(): boolean {
    return false;
  }
  override validateStateChange(_state: unknown, source: unknown): void {
    if (source !== "server") throw new Error("this object takes no state from a client");
  }
  override getConnectionTags(_connection: Connection, { request }: ConnectionContext): string[] {
    const session = request.headers.get(SESSION_HEADER);
    return session ? [session] : [];
  }
  override async onConnect(connection: Connection): Promise<void> {
    await this.send(connection, { type: "messages", messages: this.messages() });
  }
  override onMessage(): void {}

  async history(): Promise<ChatMessage[]> {
    return this.messages();
  }

  async turn(input: { words: string; localDate?: string }): Promise<{ busy: true } | { busy: false; messages: ChatMessage[] }> {
    if (this.running) return { busy: true };
    this.running = true;
    try {
      return { busy: false, messages: await this.take(input) };
    } finally {
      this.running = false;
    }
  }

  async clear(rowGone = false): Promise<"cleared" | "busy"> {
    if (rowGone) this.gone = true;
    else if (this.running) return "busy";
    this.sql`DELETE FROM chat_messages`;
    this.sql`DELETE FROM chat_made`;
    for (const connection of [...this.getConnections()]) connection.close(1000, "deleted");
    return "cleared";
  }

  /** Closes the sockets whose session may no longer hear this chat: called after a sign-out, a suspension or a way removed. */
  async recheck(): Promise<void> {
    for (const connection of [...this.getConnections()]) await this.allowed(connection);
  }

  /** The object's name, `<account>:<chat>`, as workers/api/src/agent.ts writes it. */
  private who(): { accountId: string; chatId: string } {
    const [accountId, chatId] = this.name.split(":") as [string, string];
    return { accountId, chatId };
  }

  private async take(input: { words: string; localDate?: string }): Promise<ChatMessage[]> {
    const { accountId, chatId } = this.who();
    const now = new Date();
    const env = this.env;
    const store = artifactStore(env);
    // Nothing is stored or sent for an account that is suspended or a chat that is gone.
    if (!(await chatIsOpen({ accountId, chatId }, { store }))) {
      await this.recheck();
      return [{ id: crypto.randomUUID(), role: "assistant", text: ASSISTANT_NOT_AVAILABLE, at: now.toISOString() }];
    }
    const asked = await this.add({ role: "user", text: input.words, at: now.toISOString() });
    let done: Awaited<ReturnType<typeof runChatTurn>>;
    const made = this.made();
    try {
      done = await runChatTurn(
        { accountId, chatId, ...input, made },
        {
          store,
          now,
          viewBase: new URL(env.VIEW_BASE),
          ...(env.APP_ORIGIN ? { appBase: new URL(env.APP_ORIGIN) } : {}),
          authorKeySecret: env.EMAIL_MATCH_KEY ?? "",
          model: (request) => makeTemplateData(env, request, now),
        },
      );
    } catch {
      // Nothing of the error is kept: it can quote the words.
      logEvent("error", 500, "api_request");
      done = { reply: { text: "Something went wrong, and I could not finish that. Look at your Pages before you try again." } };
      logAssistantTurn("failed");
      return [asked, await this.add({ role: "assistant", ...done.reply, at: new Date().toISOString() })];
    }
    if (done.made && !this.gone) this.sql`INSERT OR REPLACE INTO chat_made (one, body) VALUES (1, ${JSON.stringify(done.made)})`;
    logAssistantTurn(done.made ? (made ? "changed" : "made") : "refused");
    return [asked, await this.add({ role: "assistant", ...done.reply, at: new Date().toISOString() })];
  }

  private messages(): ChatMessage[] {
    return this.sql<{ body: string }>`SELECT body FROM chat_messages ORDER BY seq`.map((row) => JSON.parse(row.body) as ChatMessage);
  }

  private made(): ChatMade | null {
    const row = this.sql<{ body: string }>`SELECT body FROM chat_made WHERE one = 1`[0];
    return row ? (JSON.parse(row.body) as ChatMade) : null;
  }

  /** Keeps a message and sends it to every socket that may hear it. */
  private async add(message: Omit<ChatMessage, "id">): Promise<ChatMessage> {
    const full: ChatMessage = { id: crypto.randomUUID(), ...message };
    if (this.gone) return full;
    this.sql`INSERT INTO chat_messages (body) VALUES (${JSON.stringify(full)})`;
    this.sql`DELETE FROM chat_messages WHERE seq NOT IN (SELECT seq FROM chat_messages ORDER BY seq DESC LIMIT ${CHAT_MESSAGES_KEPT})`;
    for (const connection of [...this.getConnections()]) await this.send(connection, { type: "message", message: full });
    return full;
  }

  private async allowed(connection: Connection): Promise<boolean> {
    const session = connection.tags.find((tag) => tag !== connection.id);
    const ok =
      session !== undefined &&
      (await maySeeChats({ accountId: this.who().accountId, session }, { store: artifactStore(this.env), now: new Date(), houseGithubId: this.env.HOUSE_GITHUB_ID }));
    if (!ok) connection.close(1008, "signed out");
    return ok;
  }

  private async send(connection: Connection, frame: { type: "messages"; messages: ChatMessage[] } | { type: "message"; message: ChatMessage }): Promise<void> {
    if (await this.allowed(connection)) connection.send(JSON.stringify(frame));
  }
}
