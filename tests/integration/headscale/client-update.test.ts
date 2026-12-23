import { expect, test } from "vitest";

import { loader, action } from "~/routes/machines/machine";

import { createTailnet } from "../../harness/tailnet";
import { CLIENT_UPDATE_PREVIEW } from "../../harness/versions";

test("only opted-in clients start updates and a second request is blocked", async () => {
  await using tailnet = await createTailnet({ version: CLIENT_UPDATE_PREVIEW });
  const user = await tailnet.user("updates@");
  const node = await tailnet.node({ name: "laptop", user: user.name });
  const app = await tailnet.headplane();
  const { cookie: as } = await app.signIn("owner");
  const path = `/machines/${node.id}`;
  const params = { id: node.id };
  const page = await app.call(loader, path, { as, params });
  expect(page).toMatchObject({ updateStatus: "not-updating" });
  const request = () =>
    app.call(action, path, { as, params, form: { intent: "update_client", node_id: node.id } });
  expect(await request()).toMatchObject({
    data: { ok: false, errors: { form: expect.stringContaining("declined") } },
  });
  expect(await tailnet.api.nodes.updateStatus(node.id)).toBe("not-updating");
  await node.tailscale(["set", "--auto-update"]);
  // Reconnect to publish the opt-in to Headscale before requesting the update.
  await node.down();
  expect(await request()).toMatchObject({
    data: { errors: { form: expect.stringContaining("Connect") } },
  });
  await node.up();
  expect(await request()).toMatchObject({ ok: true });
  expect(await app.call(loader, path, { as, params })).toMatchObject({ updateStatus: "updating" });
  expect(await request()).toMatchObject({ init: { status: 409 } });
});
