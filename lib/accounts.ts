import { deleteNode, ensureRoot, listTopLevel } from "./nodes";
import { deleteUserRow, findUserById } from "./users";

export async function purgeUser(id: string) {
  const user = await findUserById(id);
  if (!user) return false;
  await ensureRoot(id);
  for (const node of await listTopLevel(id, true)) await deleteNode(node);
  await deleteUserRow(id);
  return true;
}
