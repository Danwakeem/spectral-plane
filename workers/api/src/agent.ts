// How the Worker reaches a chat's object (T-0263). An adapter (AP-009): every name here is made from an account and a chat id that a
// capability has checked, never from anything a client sent, and the SDK's own `/agents/…` routing is not used anywhere.
import { chatIdsOf, type AssistantContext, type ChatObject } from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { SESSION_HEADER } from "./agent-chat";
import { personContext } from "./app";
import type { Env } from "./env";
import { artifactStore } from "./store";

function stubOf(env: Env, accountId: string, chatId: string) {
  const chats = env.AGENT_CHAT!;
  return chats.get(chats.idFromName(`${accountId}:${chatId}`));
}

export function assistantContext(env: Env): AssistantContext {
  return {
    ...personContext(env),
    chat: (accountId, chatId): ChatObject => {
      const stub = stubOf(env, accountId, chatId);
      return { history: () => stub.history(), turn: (input) => stub.turn(input), clear: (rowGone) => stub.clear(rowGone) };
    },
  };
}

/** The socket of a chat the session was checked for. The request to the object is written here: nothing of the client's goes with it. */
export function chatSocket(env: Env, who: { accountId: string; chatId: string; session: string }): Promise<Response> {
  return stubOf(env, who.accountId, who.chatId).fetch("https://agent-chat/socket", { headers: { Upgrade: "websocket", [SESSION_HEADER]: who.session } });
}

/**
 * After a session of this account may have ended (sign-out, suspension, a way removed): each chat closes the sockets that may no longer
 * hear it. It never fails the request it follows: every send asks again in any case.
 */
export async function recheckChats(env: Env, accountId: string): Promise<void> {
  if (!env.AGENT_CHAT) return;
  try {
    const ids = await chatIdsOf(accountId, { store: artifactStore(env) });
    await Promise.all(ids.map((chatId) => stubOf(env, accountId, chatId).recheck()));
  } catch {
    logEvent("error", 500, "api_request");
  }
}
