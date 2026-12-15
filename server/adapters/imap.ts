import { RunError } from "../application/runErrors.ts";
import PostalMime, { type Address } from "postal-mime";
import type { Mailbox } from "../application/ports/rules";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { ImapFlow } from "imapflow";
import { InboxError } from "../application/inboxes.ts";
import type { TestConnection } from "../application/ports/inboxes";

async function resolveServer(inbox: Parameters<TestConnection>[0]) {
  const addresses = await lookup(inbox.host, { all: true, order: "ipv4first" }).catch(() => []);
  // Pin the validated address and retain the hostname for certificate verification.
  const target = addresses.find(({ address }) => ipaddr.parse(address).range() === "unicast");
  if (!target) throw new InboxError(400, "Use a publicly resolvable IMAP server.");
  return target.address;
}

export const testImap: TestConnection = async inbox => {
  await verifyImap(inbox, await resolveServer(inbox));
};

function imapClient(inbox: Parameters<TestConnection>[0], address: string, verifyOnly: boolean) {
  const client = new ImapFlow({
    host: address,
    servername: isIP(inbox.host) ? undefined : inbox.host,
    port: inbox.port,
    secure: inbox.security === "tls",
    doSTARTTLS: inbox.security === "starttls",
    tls: { rejectUnauthorized: true },
    auth: { user: inbox.username, pass: inbox.password },
    verifyOnly,
    logger: false,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
  client.on("error", () => client.close());
  return client;
}

export async function verifyImap(inbox: Parameters<TestConnection>[0], address: string) {
  const client = imapClient(inbox, address, true);
  const timeout = setTimeout(() => client.close(), 20000);
  try {
    await client.connect();
  } catch {
    throw new InboxError(422, "Connection failed. Check the server, TLS settings and credentials.");
  } finally {
    clearTimeout(timeout);
    client.close();
  }
}

function addresses(items: Address[]) {
  return items.flatMap(item => item.group ?? [item]).flatMap(item => [item.name, item.address]).filter(Boolean);
}

const flags = {
  read: ["\\Seen", true], unread: ["\\Seen", false],
  star: ["\\Flagged", true], unstar: ["\\Flagged", false],
  answered: ["\\Answered", true], unanswered: ["\\Answered", false],
  delete: ["\\Deleted", true], restore: ["\\Deleted", false],
} as const;

export async function openInbox(inbox: Parameters<TestConnection>[0]): Promise<Mailbox> {
  return openMailbox(inbox, await resolveServer(inbox));
}

export async function openMailbox(inbox: Parameters<TestConnection>[0], address: string): Promise<Mailbox> {
  const client = imapClient(inbox, address, false);
  const byUid = { uid: true };
  try {
    await client.connect();
    const box = await client.mailboxOpen("INBOX");
    const next = box.uidNext;
    const validity = box.uidValidity;
    if (!box.uidValidity || !Number.isSafeInteger(next) || next < 1) throw new RunError("Missing mailbox UID metadata");
    return {
      next, validity: String(box.uidValidity),
      async search(from) {
        const ids = await client.search({ uid: from + ":" + (next - 1) }, byUid);
        if (!ids) throw new RunError("Search failed");
        return ids;
      },
      async read(uid) {
        const result = await client.fetchOne(String(uid), { source: true }, byUid);
        if (!result || !result.source) throw new RunError("Cannot fetch message");
        const mail = await PostalMime.parse(result.source);
        return {
          headers: mail.headers.map(h => h.originalKey + ": " + h.value),
          subject: [mail.subject ?? ""], body: [(mail.text ?? mail.html ?? "").trim()],
          sender: addresses(mail.from ? [mail.from] : []),
          receiver: addresses([...(mail.to ?? []), ...(mail.cc ?? []), ...(mail.bcc ?? [])]),
          inbox: [inbox.name, inbox.username], folder: [box.path],
        };
      },
      async apply(uid, actions, completed) {
        let id = String(uid);
        let switched = false;
        for (const [index, step] of actions.entries()) {
          const key = step.action;
          if (key === "stop") break;
          if (key === "move") {
            // A COPY + EXPUNGE fallback may delete unrelated mail.
            if (!client.capabilities.has("MOVE")) throw new RunError("MOVE unsupported");
            const moved = await client.messageMove(id, step.folder!, byUid);
            if (!moved) throw new RunError("Move failed");
            completed?.(step);
            if (index + 1 < actions.length) {
              const mapped = moved.uidMap?.get(Number(id));
              if (!mapped || !moved.uidValidity) throw new RunError("Missing destination UID");
              const destination = await client.mailboxOpen(step.folder!);
              if (destination.uidValidity !== moved.uidValidity) throw new RunError("Destination changed");
              switched = true;
              id = String(mapped);
            }
            continue;
          }
          if (key === "copy") {
            if (!await client.messageCopy(id, step.folder!, byUid)) throw new RunError("Copy failed");
            completed?.(step);
            continue;
          }
          const [flag, add] = flags[key];
          const ok = add ? await client.messageFlagsAdd(id, [flag], byUid)
            : await client.messageFlagsRemove(id, [flag], byUid);
          if (!ok) throw new RunError("Flag update failed");
          completed?.(step);
        }
        if (switched && (await client.mailboxOpen("INBOX")).uidValidity !== validity)
          throw new RunError("Inbox changed");
      },
      close: () => client.close(),
    };
  } catch (error) {
    client.close();
    throw error;
  }
}
