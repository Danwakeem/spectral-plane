import { removePerson, revokeInvite } from "@/lib/api";

/** The two writes of the Sharing dialog, shared by the actions of the page view and of the list: a person removed, or a live link revoked. */
export async function sharingChange(intent: "remove-person" | "revoke-invite", csrf: string, artifactId: string, form: FormData): Promise<{ ok: boolean; message: string }> {
  const done = intent === "remove-person" ? await removePerson(csrf, artifactId, String(form.get("person") ?? "")) : await revokeInvite(csrf, artifactId, String(form.get("inviteId") ?? ""));
  if (done.ok) return { ok: true, message: intent === "remove-person" ? "Removed. They no longer have access." : "Revoked. That link no longer works." };
  return { ok: false, message: done.code === "not_found" ? "Nothing was changed: that is not there any more." : "Nothing was changed. Please try again." };
}
