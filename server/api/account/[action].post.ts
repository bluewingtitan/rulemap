import { randomBytes } from "node:crypto";
import { AccountError } from "../../application/accounts";

export default defineEventHandler(async event => {
  if (getHeader(event, "content-type")?.split(";")[0] !== "application/json" ||
      getHeader(event, "sec-fetch-site") === "cross-site")
    throw createError({ statusCode: 403 });
  const input = await readBody(event);
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw createError({ statusCode: 400 });
  const accounts = event.context.accounts;
  const token = sessionId(event);
  try {
    switch (getRouterParam(event, "action")) {
      case "log-limit":
        return accounts.setLogLimit(token, input.limit);
      case "ai":
        return accounts.updateAi(token, input);
      case "setup":
        return await accounts.create(token, input, true);
      case "users":
        return await accounts.create(token, input, false);
      case "login": {
        const secret = randomBytes(32).toString("base64url");
        const maxAge = 12 * 3600;
        await accounts.login(input, digest(secret), Date.now() + maxAge * 1000);
        accounts.logout(token);
        setCookie(event, "rulemap", secret, {
          httpOnly: true, sameSite: "lax", secure: getRequestProtocol(event) === "https",
          path: "/", maxAge,
        });
        break;
      }
      case "password":
        await accounts.change(token, input);
        deleteCookie(event, "rulemap", { path: "/" });
        break;
      case "logout":
        accounts.logout(token);
        deleteCookie(event, "rulemap", { path: "/" });
        break;
      default:
        throw createError({ statusCode: 404 });
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof AccountError)
      throw createError({ statusCode: error.status, message: error.message });
    throw error;
  }
});
