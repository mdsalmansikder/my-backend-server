import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { getClient, getDB } from "./db.js";
import { env } from "./env.js";

export function createAuth() {
  return betterAuth({
    appName: "Kindora",
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/better-auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.allowedOrigins,
    database: mongodbAdapter(getDB(), {
      client: getClient(),
      transaction: false,
    }),
    plugins: [jwt()],
    session: {
      cookieCache: {
        enabled: true,
        strategy: "jwt",
        maxAge: 7 * 24 * 60 * 60,
      },
    },
  });
}
