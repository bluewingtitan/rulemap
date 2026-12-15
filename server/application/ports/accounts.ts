import type { AiInput, AiSettings } from "../../../shared/ai";

export interface AiConfiguration {
  settings(): AiSettings;
  save(input: AiInput): boolean;
}
import type { User } from "../../../shared/account";

export type Credentials = User & { passwordHash: string };

export interface Accounts {
  initialized(): boolean;
  find(username: string): Credentials | undefined;
  list(): User[];
  create(user: Omit<Credentials, "id">, initial?: AiInput): User | undefined;
  changePassword(user: Credentials, hash: string): boolean;
  startSession(user: Credentials, token: string, expires: number): boolean;
  session(token: string): User | undefined;
  logout(token: string): void;
}

export interface Passwords {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}
