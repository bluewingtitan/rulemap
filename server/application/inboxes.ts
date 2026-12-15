import { randomUUID } from "node:crypto";
import type { Inboxes, TestConnection } from "./ports/inboxes";

export class InboxError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function field(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 255 || /[\x00-\x1f]/.test(value))
    throw new InboxError(400, "Invalid " + label + ".");
  return value.trim();
}

export function inboxService(repo: Inboxes, test: TestConnection) {
  const missing = () => new InboxError(404, "Inbox not found.");
  return {
    list: repo.list,
    save(owner: number, input: Record<string, unknown>, id?: string) {
      const previous = id ? repo.list(owner).find(item => item.id === id) : undefined;
      if (id && !previous) throw missing();
      const name = field(input.name, "name");
      const username = field(input.username, "username");
      const host = field(input.host, "host").toLowerCase();
      if (host.length > 253 || !host.split(".").every(part => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(part)))
        throw new InboxError(400, "Use a server hostname without a protocol or port.");
      const { port, security, password } = input;
      if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535)
        throw new InboxError(400, "Invalid port.");
      if (security !== "tls" && security !== "starttls")
        throw new InboxError(400, "Select TLS or STARTTLS.");
      if (password !== undefined && (typeof password !== "string" || password.length > 1024 || /[\r\n\0]/.test(password)))
        throw new InboxError(400, "Invalid password.");
      if (!password && (!previous || previous.host !== host || previous.port !== port || previous.security !== security))
        throw new InboxError(400, "Enter the password for this server.");
      const inbox = { id: id ?? randomUUID(), name, host, port, security, username } as const;
      if (previous) repo.update(owner, inbox, password || undefined);
      else repo.insert(owner, inbox, password!);
      return inbox;
    },
    remove(owner: number, id: string) {
      if (!repo.remove(owner, id)) throw missing();
    },
    async test(owner: number, id: string) {
      const connection = repo.credentials(owner, id);
      if (!connection) throw missing();
      await test(connection);
    },
  };
}
