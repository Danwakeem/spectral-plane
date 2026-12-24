import { BanIcon, BotIcon, KeyRoundIcon } from "lucide-react";
import { useState } from "react";
import { useFetcher, useLoaderData, useRevalidator, useRouteLoaderData, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { AccountNotices, CredentialNotices } from "@/components/abuse-notices";
import { ConfirmButton, ListRow, Said, type Outcome } from "@/components/list-row";
import { MakeKeyDialog } from "@/components/make-key-dialog";
import { Notices, dismiss } from "@/components/notices";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { DefaultSpace } from "@/components/default-space";
import { getAgents, getKeys, getLanding, getNotices, getSpaces, heldWords, revokeAgent, revokeKey, setDefaultSpace, type AgentData, type KeysData, type LandingData, type NoticesData, type SessionData, type SpaceData } from "@/lib/api";
import { when } from "@/lib/when";

interface Data {
  keys: KeysData;
  /** null: the agents could not be read just now. */
  agents: AgentData[] | null;
  /** The spaces the person belongs to: the choices of "Publishes to". */
  spaces: SpaceData[];
  /** The notice of a way added by address, or null. */
  landing: LandingData | null;
  /** The signs of abuse (T-0239), or null: they could not be read just now. */
  notices: NoticesData | null;
}

export const loader = async (_: LoaderFunctionArgs): Promise<Data> => {
  const [keys, agents, landing, spaces, notices] = await Promise.all([getKeys(), getAgents(), getLanding(new URLSearchParams()), getSpaces(), getNotices()]);
  return { keys, agents, landing, spaces, notices };
};

/** The words after a change: fixed, chosen by the code, never the server's. */
const FAILED: Record<string, string> = {
  not_found: "Nothing was changed: that one is not among yours.",
  unavailable: "Nothing was changed: the agents could not be reached just now. Please try again.",
};

export async function action({ request }: ActionFunctionArgs): Promise<Outcome> {
  const form = await request.formData();
  const csrf = String(form.get("csrf") ?? "");
  if (form.get("intent") === "dismiss") return await dismiss(csrf, String(form.get("provider") ?? ""));
  if (form.get("intent") === "default-space") {
    const kind = form.get("kind") === "agent" ? "agent" : "key";
    const space = String(form.get("space") ?? "");
    const set = await setDefaultSpace(csrf, kind, String(form.get("id") ?? ""), space === "" ? null : space);
    if (set.ok) return { ok: true, message: `Done. From now on, a publish with no space named goes to ${space === "" ? "your own pages" : "that space"}.` };
    return { ok: false, message: set.code === "held" ? heldWords("Nothing was changed", "change where a key or agent publishes") : set.code === "not_found" ? "Nothing was changed: that key, agent or space is not available to you." : (FAILED[set.code] ?? "Nothing was changed. Please try again.") };
  }
  const agent = form.get("intent") === "revoke-agent";
  const done = agent ? await revokeAgent(csrf, String(form.get("agentId") ?? "")) : await revokeKey(csrf, String(form.get("keyId") ?? ""));
  if (done.ok) {
    return {
      ok: true,
      message: agent ? "The agent was revoked. It may keep working for up to about a minute, then it is refused." : "The key was revoked. An agent that uses it is refused from now on.",
    };
  }
  return { ok: false, message: FAILED[done.code] ?? "Nothing was changed. Please try again." };
}

export function Component() {
  const { keys, agents, landing, spaces, notices } = useLoaderData() as Data;
  const session = useRouteLoaderData("root") as SessionData;
  const fetcher = useFetcher<Outcome>();
  const busy = fetcher.state !== "idle";
  const send = (fields: Record<string, string>) => void fetcher.submit({ csrf: session.csrf, ...fields }, { method: "post" });
  const revalidator = useRevalidator();
  const [making, setMaking] = useState(false);
  const full = keys.inUse >= keys.max;

  return (
    <div className="space-y-6">
      <div className="sky relative">
        <h1 className="font-heading text-3xl font-bold tracking-tight">Access</h1>
        <p className="mt-1 text-sm text-muted-foreground">Let agents and scripts publish pages as you.</p>
      </div>

      {/* Not while the lists are read again after a change: the words and the rows they speak of are drawn together (T-0261). */}
      <Said outcome={fetcher.state === "loading" ? undefined : fetcher.data} />

      <Notices landing={landing} csrf={session.csrf} busy={busy} onDismiss={(provider) => send({ intent: "dismiss", provider })} />

      <AccountNotices notices={notices} />

      <Card>
        <CardHeader>
          <CardTitle>Publish keys</CardTitle>
          <CardDescription>A key lets one tool publish pages. Make one per tool so you can revoke it alone. You may have {keys.max} in use at once.</CardDescription>
          {full ? (
            <p className="text-sm text-muted-foreground">You have {keys.max} keys in use, the most allowed. Revoke one to make another.</p>
          ) : (
            <div className="pt-2">
              <Button type="button" className="max-md:h-10" onClick={() => setMaking(true)}><KeyRoundIcon />Make a key</Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <Separator />
          {keys.keys.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-muted-foreground">You have not made a key yet.</p>
          ) : (
            <ul className="divide-y">
              {keys.keys.map((key) => (
                <ListRow
                  key={key.id}
                  icon={<KeyRoundIcon className="size-4" />}
                  title={key.name}
                  badge={<Badge variant={key.inUse ? "outline" : "secondary"}>{key.inUse ? "In use" : "Revoked"}</Badge>}
                  meta={<>Made {when(key.createdAt)}<CredentialNotices notices={notices} credential="key" id={key.id} madeAt={key.createdAt} inUse={key.inUse} /></>}
                  action={
                    key.inUse ? (
                      <div className="flex flex-wrap items-center gap-2">
                      <DefaultSpace current={key.defaultSpace} spaces={spaces} disabled={busy} onChoose={(space) => send({ intent: "default-space", kind: "key", id: key.id, space: space ?? "" })} />
                      <ConfirmButton
                        label="Revoke"
                        icon={<BanIcon />}
                        title={`Revoke the key “${key.name}”?`}
                        description="Anything using it stops working right away. This cannot be undone."
                        confirm="Revoke"
                        disabled={busy}
                        onConfirm={() => send({ intent: "revoke-key", keyId: key.id })}
                      />
                      </div>
                    ) : undefined
                  }
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Agents you allowed</CardTitle>
          <CardDescription>
            An agent you allow can publish, read, change and take down your own pages, and pages in the spaces you belong to as your role allows, until you revoke it or it goes unused for 30 days. Connecting the same agent again replaces its earlier connection. A revoked agent can keep working for up to about a minute.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Separator />
          {agents === null ? (
            <p role="alert" className="px-6 py-8 text-center text-sm text-destructive">The agents you allowed could not be loaded just now. Your keys above are not affected. Please try again in a moment.</p>
          ) : agents.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-muted-foreground">You have not allowed an agent yet.</p>
          ) : (
            <ul className="divide-y">
              {agents.map((agent) => (
                <ListRow
                  key={agent.id}
                  icon={<BotIcon className="size-4" />}
                  title={agent.name}
                  badge={<Badge variant="outline">Allowed</Badge>}
                  meta={<>Allowed {when(agent.allowedAt)}<CredentialNotices notices={notices} credential="agent" id={agent.id} madeAt={agent.allowedAt} inUse /></>}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                    <DefaultSpace current={agent.defaultSpace} spaces={spaces} disabled={busy} onChoose={(space) => send({ intent: "default-space", kind: "agent", id: agent.id, space: space ?? "" })} />
                    <ConfirmButton
                      label="Revoke"
                      icon={<BanIcon />}
                      title={`Revoke the agent “${agent.name}”?`}
                      description="It may keep working for up to about a minute, then it is refused. This cannot be undone."
                      confirm="Revoke"
                      disabled={busy}
                      onConfirm={() => send({ intent: "revoke-agent", agentId: agent.id })}
                    />
                    </div>
                  }
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {making && <MakeKeyDialog csrf={session.csrf} onMade={() => void revalidator.revalidate()} onClose={() => setMaking(false)} />}
    </div>
  );
}
