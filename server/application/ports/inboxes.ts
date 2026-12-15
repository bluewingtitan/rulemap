import type { Inbox } from "../../../shared/inbox";

export interface Inboxes {
  list(owner: number): Inbox[];
  insert(owner: number, inbox: Inbox, password: string): void;
  update(owner: number, inbox: Inbox, password?: string): void;
  remove(owner: number, id: string): boolean;
  credentials(owner: number, id: string): (Inbox & { password: string }) | undefined;
}

export type TestConnection = (connection: Inbox & { password: string }) => Promise<void>;
