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
| setup | username, password | Empty instance only |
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
