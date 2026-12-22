import { betterAuth, type BetterAuthOptions } from "better-auth";
import { getPool } from "./db";

const DAY = 24 * 60 * 60;

export const authOptions = () =>
  ({
    appName: "Party Tracker",
    database: getPool(),
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID ?? "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
        prompt: "select_account",
      },
    },
    // Where a login ends that Google or the browser gave up on. The login page says it didn't go through.
    onAPIError: { errorURL: "/" },
    // You stay logged in for 90 days after you last used the app.
    session: { expiresIn: 90 * DAY, updateAge: DAY },
  }) satisfies BetterAuthOptions;

const create = () => betterAuth(authOptions());
let auth: ReturnType<typeof create> | undefined;

/** Google login. Made on first use so the app can be built without a database. */
export const getAuth = () => (auth ??= create());
