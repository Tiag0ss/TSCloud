import { Button, Card, Stack, Typography } from "@tiag0ss/tsui";
import { ProtectedAccessForm } from "./ProtectedAccessForm";
import type { ProtectedFolder } from "./bridge";

type ProtectedFolderCardProps = {
  folder: ProtectedFolder;
  accountId: string;
  asking: boolean;
  t: (key: string) => string;
  onAsk: () => void;
  onCancel: () => void;
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
};

function accessLabel(folder: ProtectedFolder, t: (key: string) => string) {
  if (folder.access === "always" && folder.unlocked) return t("protectedAlwaysOn");
  if (folder.access === "session" && folder.unlocked) return t("protectedSessionOn");
  return t("protectedLocked");
}

export function ProtectedFolderCard({
  folder,
  accountId,
  asking,
  t,
  onAsk,
  onCancel,
  onChanged,
  onError,
}: ProtectedFolderCardProps) {
  async function drop() {
    onError("");
    const result = await window.tscloud.dropProtected({ id: accountId, folderId: folder.id });
    if (result.error) {
      onError(t(result.error));
      return;
    }
    await onChanged();
  }

  const alwaysOn = folder.access === "always" && folder.unlocked;
  const sessionOn = folder.access === "session" && folder.unlocked;

  return (
    <Card>
      <Stack gap={2}>
        <Typography variant="h4">{folder.path}</Typography>
        <Typography variant="caption" muted>{accessLabel(folder, t)}</Typography>
        {asking ? (
          <ProtectedAccessForm
            accountId={accountId}
            folderId={folder.id}
            t={t}
            onCancel={onCancel}
            onGranted={onChanged}
            onError={onError}
          />
        ) : (
          <Stack direction="row" gap={2}>
            {alwaysOn ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => void drop()}>{t("protectedStopAlways")}</Button>
            ) : sessionOn ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => void drop()}>{t("protectedRevoke")}</Button>
            ) : (
              <Button type="button" size="sm" onClick={onAsk}>{t("protectedAsk")}</Button>
            )}
          </Stack>
        )}
      </Stack>
    </Card>
  );
}
