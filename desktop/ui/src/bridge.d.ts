export type LocaleInfo = {
  locale: string;
  locales: string[];
  labels: Record<string, string>;
  notifications: boolean;
  messages: Record<string, string>;
};

export type Account = {
  id: string;
  name: string;
  server: string;
  username: string;
  folder: string;
  mode: "drive" | "folder";
  running: boolean;
  starting?: boolean;
  pending?: number;
  busy?: boolean;
  error?: boolean;
};

export type SyncItem = {
  id: string;
  path: string;
  op: string;
  status: string;
  sent: number;
  size: number;
  error?: string;
  accountId?: string;
};

export type SyncStatus = {
  pending: number;
  busy: boolean;
  error: boolean;
  items: SyncItem[];
  accounts: Array<{ accountId: string; pending: number; busy: boolean; error: boolean; items: SyncItem[] }>;
};

export type HistoryItem = {
  accountId: string;
  action: string;
  path: string;
  at: string;
};

export type AccountPayload = {
  id?: string;
  name: string;
  server: string;
  username: string;
  password: string;
  totp: string;
  challenge: string;
  folder: string;
  mode: "drive" | "folder";
};

export type ProtectedFolder = {
  id: string;
  path: string;
  access: "always" | "session" | "none";
  unlocked: boolean;
};

export type TscloudBridge = {
  list: () => Promise<{ accounts: Account[] }>;
  add: (payload: AccountPayload) => Promise<{ ok?: boolean; error?: string; challenge?: string }>;
  update: (payload: AccountPayload) => Promise<{ ok?: boolean; error?: string; challenge?: string }>;
  remove: (id: string) => Promise<unknown>;
  start: (id: string) => Promise<{ error?: string }>;
  stop: (id: string) => Promise<unknown>;
  openProtected: (id: string) => Promise<unknown>;
  protectedFolders: (id: string) => Promise<{ folders?: ProtectedFolder[]; error?: string }>;
  grantProtected: (payload: { id: string; folderId: string; password: string; persist: boolean }) => Promise<{ ok?: boolean; error?: string }>;
  dropProtected: (payload: { id: string; folderId: string }) => Promise<{ ok?: boolean; error?: string }>;
  onProtected: (callback: () => void) => void;
  onLocale: (callback: () => void) => void;
  defaultFolder: (name: string) => Promise<string>;
  chooseFolder: () => Promise<string | undefined>;
  openFolder: (folder: string) => Promise<unknown>;
  locale: () => Promise<LocaleInfo>;
  setLocale: (locale: string) => Promise<LocaleInfo>;
  quit: () => Promise<unknown>;
  minimize: () => Promise<unknown>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<unknown>;
  maximized: () => Promise<boolean>;
  onMaximized: (callback: (value: boolean) => void) => void;
  history: (accountId: string) => Promise<HistoryItem[]>;
  openHistory: (accountId: string) => Promise<unknown>;
  openProgress: () => Promise<unknown>;
  syncStatus: () => Promise<SyncStatus>;
  onSyncStatus: (callback: (status: SyncStatus) => void) => void;
  setNotifications: (enabled: boolean) => Promise<{ notifications: boolean }>;
  onHistory: (callback: (items: HistoryItem[]) => void) => void;
  onHistoryOpen: (callback: (accountId: string) => void) => void;
  onOptionsOpen: (callback: () => void) => void;
  onAccountsChanged: (callback: () => void) => void;
  onNotifications: (callback: (enabled: boolean) => void) => void;
};

declare global {
  interface Window {
    tscloud: TscloudBridge;
  }
}
