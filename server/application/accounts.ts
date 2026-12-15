import type { Accounts, Passwords } from "./ports/accounts";

export class AccountError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function password(value: unknown, min = 12): string {
  if (typeof value !== "string" || value.length < min || value.length > 256)
    throw new AccountError(400, "Use a password of 12 to 256 characters.");
  return value;
}

type Input = Record<string, unknown>;

export function accountService(repo: Accounts, passwords: Passwords) {
  function admin(token: string) {
    const user = repo.session(token);
    if (!user) throw new AccountError(401, "Please sign in.");
    if (user.role !== "admin") throw new AccountError(403, "Administrator access required.");
  }

  return {
    state(token: string) {
      return { setup: !repo.initialized(), user: repo.session(token) ?? null };
    },
    list(token: string) {
      admin(token);
      return repo.list();
    },
    async create(token: string, input: Input, initial: boolean) {
      if (!initial) admin(token);
      const closed = new AccountError(409, "Setup is already complete.");
      if (initial && repo.initialized()) throw closed;
      const role = initial ? "admin" : input.role;
      if (role !== "admin" && role !== "user") throw new AccountError(400, "Invalid role.");
      const username = input.username;
      if (typeof username !== "string" || !/^[a-zA-Z0-9._-]{3,48}$/.test(username))
        throw new AccountError(400, "Use 3–48 letters, digits, dots, underscores or hyphens.");
      const passwordHash = await passwords.hash(password(input.password));
      if (!initial) admin(token);
      const user = repo.create({ username, role, passwordHash }, initial);
      if (!user) throw initial ? closed : new AccountError(409, "Username already taken.");
      return user;
    },
    async login(input: Input, token: string, expires: number) {
      const user = repo.find(typeof input.username === "string" ? input.username : "");
      const valid = await passwords.verify(password(input.password, 1),
        user?.passwordHash ?? "missing:" + "00".repeat(64));
      if (!valid || !user || !repo.startSession(user, token, expires))
        throw new AccountError(401, "Incorrect username or password.");
    },
    async change(token: string, input: Input) {
      const actor = repo.session(token);
      if (!actor) throw new AccountError(401, "Please sign in.");
      const user = repo.find(actor.username)!;
      if (!await passwords.verify(password(input.currentPassword, 1), user.passwordHash))
        throw new AccountError(400, "Incorrect current password.");
      const hash = await passwords.hash(password(input.password));
      if (!repo.session(token) || !repo.changePassword(user, hash))
        throw new AccountError(401, "Please sign in again.");
    },
    logout: repo.logout,
  };
}
