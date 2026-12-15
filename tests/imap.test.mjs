import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { sqliteInboxes } from "../server/adapters/inboxes.ts";
import { inboxService } from "../server/application/inboxes.ts";

test("only the connection adapter receives the decrypted password", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES (1)");
  const repo = sqliteInboxes(db, Buffer.alloc(32));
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
import { openMailbox, verifyImap } from "../server/adapters/imap.ts";

test("TLS verification does not read messages and polling acts on the selected UID", async t => {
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
  const lines = [];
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
        lines.push(line);
        if (command === "SELECT") socket.write("* FLAGS (\\Seen \\Flagged)\r\n* 1 EXISTS\r\n* OK [UIDNEXT 4] next\r\n* OK [UIDVALIDITY 17] valid\r\n");
        if (line.includes("UID SEARCH")) socket.write("* SEARCH 3\r\n");
        if (line.includes("UID FETCH")) {
          const message = "From: Tester <team@example.com>\r\nTo: Me <me@example.com>\r\nSubject: Newsletter\r\n\r\nWelcome";
          socket.write("* 1 FETCH (UID 3 BODY[] {" + message.length + "}\r\n" + message + ")\r\n");
        }
        if (command === "CAPABILITY") socket.write("* CAPABILITY IMAP4rev1 MOVE\r\n");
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
  assert.ok(!lines.some(line => line.includes("FETCH")));
  const box = await openMailbox({ name: "Team", host: "imap.test", port: server.address().port,
    security: "tls", username: "test", password: "example" }, "127.0.0.1");
  t.after(() => box.close());
  assert.equal(box.next, 4);
  assert.equal(box.validity, "17");
  assert.deepEqual(await box.search(3), [3]);
  const mail = await box.read(3);
  assert.deepEqual(mail.subject, ["Newsletter"]);
  assert.deepEqual(mail.body, ["Welcome"]);
  assert.ok(mail.sender.includes("team@example.com"));
  await box.apply(3, [{action:"star"}, {action:"copy", folder:"Copy"}, {action:"move", folder:"Archive"}]);
  assert.ok(lines.some(line => line.includes("UID STORE 3") && line.includes("\\Flagged")));
  assert.ok(lines.some(line => line.includes("UID COPY 3")));
  assert.ok(lines.some(line => line.includes("UID MOVE 3")));
});
