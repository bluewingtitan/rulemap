# rulemap
Intelligent IMAP rule engine with a proper editor.

## Server storage

Use Node.js 24 and run `npm run dev`. Nitro opens one SQLite connection per
server instance and closes it on shutdown. The default file is
`.data/rulemap.sqlite` under the working directory. Set `NUXT_DATABASE_PATH`
to override it. Use a writable persistent directory in production.

`GET /api/ready` returns HTTP 200 when the server can read the database
schema and HTTP 503 if the check fails.

Application ports live in `server/application/ports`. The Nitro plugin wires
the SQLite adapter to the storage health port. Add rule repository methods
through a separate application port as the rule model evolves.

## Accounts

Open `/` on a fresh instance and complete `/setup` before exposing the
server to other people. The first successful setup request owns the instance.
Usernames are case-insensitive and allow 3–48 ASCII letters, digits, dots,
underscores and hyphens. Passwords must be 12–256 characters.

Sign in at `/login`. Administrators can list accounts and create users or
other administrators at `/users`. Everyone can change their own password at
`/settings` using their current password. This ends all their sessions.
Sessions otherwise expire after 12 hours.

`GET /api/account` returns setup status, the signed-in user and an admin-only
account list. Send JSON to the following POST routes under `/api/account/`.

| Route | Fields | Access |
| --- | --- | --- |
| setup | username, password, ai (baseUrl, model, apiKey) | Empty instance only |
| ai | baseUrl, model, apiKey | Admin |
| login | username, password | Public |
| users | username, password, role (admin or user) | Admin |
| password | currentPassword, password | Signed in |
| logout | Empty object | Current session |

For public deployment use HTTPS and apply request rate limits at the proxy.
Run `npm run build && node --test tests/accounts.test.mjs` to exercise the
built server with an isolated in-memory database.

## IMAP inboxes

Open **Inboxes** at `/inboxes` to add a named connection. Use a public IMAP
host with a trusted certificate. Direct TLS defaults to port 993 and required
STARTTLS defaults to 143. Use an app password if the provider requires one.
Private and loopback addresses are excluded from connection tests.

Save the connection, then choose **Test connection** to authenticate and
log out. Saving does not test the credentials. The result is shown only on
the current page. Deleting a connection removes its saved configuration
and password from Rulemap and leaves the remote mailbox untouched.

Each inbox belongs to its creator, including when that person is an admin.
Passwords are write-only. Leave the password blank to keep it on edits.
Changing the host, port or security mode requires a password.

### Credential storage

Rulemap encrypts IMAP passwords with AES-256-GCM. By default it creates a
private key file alongside SQLite at `<databasePath>.key`. Protect and back up
the key separately from the database. For production, set `NUXT_INBOX_KEY`
to a persistent 64-digit hexadecimal secret (generate with `openssl rand -hex 32`)
before adding any inboxes. Use the same key across restarts and replicas.
Losing or replacing the key requires re-entering saved passwords.

Run `npm run build && node --test tests/*.test.mjs` with Node 24 and OpenSSL
to exercise the API, encrypted storage and a local TLS IMAP server.

## Rules

Choose **Rules → New rule**, name it and select one or more inboxes. Adding a
node uses the selected node's first free output. Select a filter to add its
second branch. Drag between handles or use the output menus to connect nodes.
Multiple branches can share a destination. An empty output ends the current
rule. **Stop processing** also skips later rules for that message.

New rules are paused by default. Active rules run in creation order on a
long-running Node server. Activation schedules an immediate check, then the
server checks every minute, processing up to 100 messages per inbox per pass.
The first successful check records the next INBOX UID for each new target.
Messages already present at that point are skipped. Pausing and reactivating,
changing mailbox identity or a change in UIDVALIDITY starts a fresh baseline.
Keep SQLite persistent across restarts.

Filters ignore case. Match compares the full value and contain looks for a
substring. Headers are individual header lines. Sender and receiver compare
names or addresses. Inbox compares the connection name or IMAP username.
Folder starts at INBOX and tracks moves. Body uses decoded plain text with
HTML as a fallback.

Use existing destination folders. Move requires IMAP MOVE and continuing
after a move requires a destination UID mapping. Mark for deletion sets
the IMAP deletion flag. Rulemap does not issue EXPUNGE. Server retention
policies can still permanently remove flagged mail.

The worker records the UID before applying actions to avoid duplicate copies
after a restart. A failed or interrupted action can therefore leave a message
partially processed. Check server logs for processing failures. Test with a
non-critical inbox before enabling rules on important mail.

## AI provider

First-run setup requires an HTTPS base URL, a model slug and a nonempty API
key. Defaults are `https://openrouter.ai/api` and `~typesafe/jev-latest`.
Existing administrators can configure the provider under **Settings**.
The configuration is shared across the instance.

The API returns only the URL, model and a configured flag to administrators.
A blank key preserves the stored key when the URL is unchanged. A new URL
requires a new key entry. The key is encrypted using the same instance key
as IMAP credentials. Include that key in secure backups.

Saving validates the fields locally. It makes no provider request and does
not verify credentials, model availability or routing.

### AI rule nodes

Add a **Noul** to evaluate a statement. Set an attribute name such as
`is_invoice` and ask "Is this an invoice?" At the default minimum of 0.8,
a yes probability of at least 0.8 routes to true and a yes probability of
0.2 or less routes to false. Other answers route to unsure.

Add a **Choice** to classify mail. Enter a question and at least two named
options with descriptions. Connect each output to its next node. The
highest probability wins if it meets the minimum. Ties for first place and
scores below the minimum route to unsure. Renaming an option keeps its link.

Each reached AI node sends the question, criteria when applicable, sender,
recipients, subject and message body to the instance provider. Place a filter
before AI nodes to limit which messages are sent. Unreached nodes make no
requests. Mailbox credentials, raw headers and attachments are excluded.

Provider failures and invalid results stop the current inbox pass before
any actions on that message. The worker retries from that message on the
next pass. Persistent failures delay later mail in the same inbox. Check the
server logs and provider configuration, or pause the affected rule.

## Rule run logs

Open a saved rule in the editor and expand **Run logs**. The editor fetches
25 entries at a time, newest first. Use **Older** and **Newer** to page
through history or **Refresh** to return to the latest runs.

Each evaluation attempt records the UTC timestamp, inbox name, message UID,
branch decisions and action outcomes. Retries get separate entries. Rules
skipped after Stop processing have no entry. Logs exclude subjects, bodies,
credentials and raw provider errors. Only the rule owner can read them.

AI decisions include the selected probability and minimum. An unsure
result shows the leading option and its probability or the tied options.
For Noul, a false result reports the probability of false.

Failures include the affected operation and safe details when available,
such as HTTP status, timeout or exception type. Mailbox failures before
evaluation appear in the logs of active rules targeting that inbox.

Admins can change **Settings → Rule logs**. The default keeps the newest
1,000 entries per rule across all its inboxes. Lowering the instance limit
immediately prunes older records. Zero clears history and disables logging.
Deleting a rule also deletes its history.

## Docker

See [Self-hosting Rulemap](hosting.md) for Docker and Docker Compose instructions.

Build locally and start with a persistent data volume.

```sh
docker build -t rulemap:local .
docker run --rm -p 127.0.0.1:3000:3000 -v rulemap-data:/data rulemap:local
```

Open `http://localhost:3000` to complete setup. The container runs as the
Node user. Keep `/data` writable and persistent for SQLite and its generated
encryption key. For production, supply `NUXT_INBOX_KEY` as described above.

## Releases

Push a stable version tag such as `v1.2.3` to trigger the release workflow.
It runs the test suite, publishes one multi-platform image for Linux x86_64
and ARM64, then creates a GitHub release with generated notes and the image
digest. The workflow uses the repository's built-in `GITHUB_TOKEN`.

For example, `v1.2.3` publishes `ghcr.io/bluewingtitan/rulemap` with tags
`1`, `1.2`, `1.2.3` and `latest`. Every release updates the moving tags,
including when publishing an older version. Pin the full version or digest
for reproducible deployments.
