import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { ImapFlow } from "imapflow";
import { InboxError } from "../application/inboxes.ts";
import type { TestConnection } from "../application/ports/inboxes";

export const testImap: TestConnection = async inbox => {
  const addresses = await lookup(inbox.host, { all: true, order: "ipv4first" }).catch(() => []);
  // Pin the validated address and retain the hostname for certificate verification.
  const target = addresses.find(({ address }) => ipaddr.parse(address).range() === "unicast");
  if (!target) throw new InboxError(400, "Use a publicly resolvable IMAP server.");
  await verifyImap(inbox, target.address);
};

export async function verifyImap(inbox: Parameters<TestConnection>[0], address: string) {
  const client = new ImapFlow({
    host: address,
    servername: isIP(inbox.host) ? undefined : inbox.host,
    port: inbox.port,
    secure: inbox.security === "tls",
    doSTARTTLS: inbox.security === "starttls",
    tls: { rejectUnauthorized: true },
    auth: { user: inbox.username, pass: inbox.password },
    verifyOnly: true,
    logger: false,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
  client.on("error", () => client.close());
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
