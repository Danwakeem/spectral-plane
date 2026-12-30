// What each MCP tool says it does (T-0283): the whole table, so that a new tool without annotations, or a changed hint, fails.
// The reasons are in the README, "What each MCP tool says it does". Change a row only with the capability it describes.
import { beforeAll, describe, expect, it } from "vitest";
import { migrate, rpc } from "./helpers";

beforeAll(migrate);

// name: [title, readOnlyHint, destructiveHint, idempotentHint, openWorldHint]
const TOOLS: Record<string, [string, boolean, boolean, boolean, boolean]> = {
  publish_artifact: ["Publish a page", false, false, false, false],
  get_artifact: ["Look up a page", true, false, true, false],
  read_artifact: ["Read a page's HTML", true, false, true, false],
  revise_artifact: ["Revise a page", false, true, true, false],
  add_image: ["Add a picture", false, false, false, true],
  take_down_artifact: ["Take a page down", false, true, true, false],
  put_back_artifact: ["Put a page back", false, false, true, false],
  set_state: ["Change a page's saved data", false, true, true, false],
  read_state: ["Read a page's saved data", true, false, true, false],
  wait_for_state: ["Wait for saved data to change", true, false, true, false],
  list_artifacts: ["List pages", true, false, true, false],
  create_account: ["Create an account", false, false, false, false],
  create_account_key: ["Create a publish key", false, false, false, false],
  revoke_account_key: ["Revoke a publish key", false, true, true, false],
  suspend_account: ["Suspend an account", false, true, true, false],
  restore_account: ["Restore an account", false, false, true, false],
  set_default_space: ["Set the default space", false, true, true, false],
  whoami: ["Show who is connected", true, false, true, false],
  add_preview_image: ["Add a picture (old name)", false, false, false, true],
  show_page: ["Show a page in the chat", true, false, true, false],
  preview_page: ["Load or save for the shown page", false, true, true, false],
  read_page: ["Read the shown page", true, false, true, false],
  list_comments: ["List comments", true, false, true, false],
  add_comment: ["Add a comment", false, false, false, false],
  save_comment: ["Save a person's comment", false, false, false, false],
  set_comment_resolved: ["Resolve or reopen a comment", false, false, true, false],
};

describe("tool annotations (T-0283)", () => {
  it("lists every tool with a title and all four hints, as in the table", async () => {
    const { result } = await rpc("tools/list", {});
    const listed = Object.fromEntries(result.tools.map((t: any) => [t.name, t.annotations]));
    const expected = Object.fromEntries(
      Object.entries(TOOLS).map(([name, [title, readOnlyHint, destructiveHint, idempotentHint, openWorldHint]]) => [
        name,
        { title, readOnlyHint, destructiveHint, idempotentHint, openWorldHint },
      ]),
    );
    expect(listed).toStrictEqual(expected);
  });
});
