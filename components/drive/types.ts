export type NodeItem = {
  id: string;
  parentId: string | null;
  kind: "folder" | "file";
  name: string;
  mime: string;
  size: number;
  version: number;
  updatedAt: string;
  locked: boolean;
  protected: boolean;
  sealed?: boolean;
  nameSealed?: boolean;
  nameEnc?: string | null;
  inVault?: boolean;
  color?: string | null;
  icon?: string | null;
  path?: string;
  access?: "owner" | "read" | "edit";
  shared?: boolean;
  ownerName?: string | null;
  home?: boolean;
  root?: boolean;
  favorite?: boolean;
};

export type DriveDialog = { kind: string; node?: NodeItem; nodes?: NodeItem[]; parentId?: string; ext?: string };
