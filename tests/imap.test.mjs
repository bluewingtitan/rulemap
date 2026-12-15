import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { sqliteInboxes } from "../server/adapters/inboxes.ts";
import { inboxService } from "../server/application/inboxes.ts";

test("only the connection adapter receives the decrypted password", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1)");
  const repo = sqliteInboxes(db, ":memory:", "");
  const seen = [];
  const service = inboxService(repo, async item => seen.push(item.password));
  const item = service.save(1, {
    name: "One", username: "a", password: "private-value", host: "imap.example.com", security: "tls", port: 993,
  });
  assert.equal(Buffer.from(db.prepare("SELECT secret FROM inboxes").get().secret).includes("private-value"), false);
  service.save(1, { ...item, name: "Two", password: "" }, item.id);
  await service.test(1, item.id);
  service.save(1, { ...item, password: "updated" }, item.id);
  await service.test(1, item.id);
  assert.deepEqual(seen, ["private-value", "updated"]);
  db.close();
});

import tls from "node:tls";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { verifyImap } from "../server/adapters/imap.ts";

test("ImapFlow authenticates over TLS and logs out without reading messages", async t => {
  const dir = mkdtempSync(tmpdir() + "/rulemap-");
  t.after(() => rmSync(dir, { recursive: true }));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=imap.test", "-addext", "subjectAltName=DNS:imap.test",
    "-keyout", dir + "/key", "-out", dir + "/cert"], { stdio: "ignore" });
  const cert = readFileSync(dir + "/cert", "utf8");
  const original = tls.getCACertificates();
  tls.setDefaultCACertificates([cert]);
  t.after(() => tls.setDefaultCACertificates(original));
  const commands = [];
  const server = tls.createServer({ cert, key: readFileSync(dir + "/key") }, socket => {
    socket.write("* OK IMAP ready\r\n");
    let pending = "";
    socket.on("data", data => {
      pending += data;
      while (pending.includes("\r\n")) {
        const line = pending.slice(0, pending.indexOf("\r\n"));
        pending = pending.slice(line.length + 2);
        const [tag, command] = line.split(" ");
        commands.push(command);
        if (command === "CAPABILITY") socket.write("* CAPABILITY IMAP4rev1\r\n");
        if (command === "LIST") socket.write('* LIST () "/" "INBOX"\r\n');
        if (command === "LOGOUT") socket.write("* BYE\r\n");
        socket.write(tag + " OK done\r\n");
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  await verifyImap({ host: "imap.test", port: server.address().port, security: "tls",
    username: "test", password: "example" }, "127.0.0.1");
  assert.ok(commands.includes("LOGIN"));
  assert.ok(commands.includes("LOGOUT"));
  assert.ok(!commands.includes("FETCH"));
});
