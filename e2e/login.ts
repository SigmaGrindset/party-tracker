import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import { authOptions } from "@/server/auth";
import { getPool } from "@/server/db";

const create = () => betterAuth({ ...authOptions(), plugins: [testUtils()] });
let auth: ReturnType<typeof create> | undefined;

/** Cookies for a logged-in player. Only for tests and for trying the app on this computer: the app itself has no such door. */
export async function loginCookies(email: string, emailVerified = true) {
  const { test } = await (auth ??= create()).$context;
  const { rows } = await getPool().query<{ id: string }>('select id from "user" where email = $1', [email]);
  const user = rows[0] ?? (await test.saveUser(test.createUser({ email, emailVerified, name: "Test Player" })));
  return test.getCookies({ userId: user.id, domain: "localhost" });
}
