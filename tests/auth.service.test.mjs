import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "./test-env.mjs";

const { exchangeSessionForJWT } = await import(
  "../dist/modules/auth/auth.service.js"
);

const originalFetch = globalThis.fetch;

async function withFetch(fetchImpl, callback) {
  globalThis.fetch = fetchImpl;
  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

describe("Better Auth session exchange failures", () => {
  it("reports an invalid session as 401", async () => {
    await withFetch(
      async () => new Response(null, { status: 401 }),
      async () => {
        await assert.rejects(
          exchangeSessionForJWT({ authHeader: "Bearer invalid-session" }),
          (error) => error.statusCode === 401
        );
      }
    );
  });

  it("reports upstream failures as 502 instead of authentication failures", async () => {
    await withFetch(
      async () => new Response(null, { status: 503 }),
      async () => {
        await assert.rejects(
          exchangeSessionForJWT({ authHeader: "Bearer session" }),
          (error) => error.statusCode === 502
        );
      }
    );
  });

  it("reports an upstream 403 as a service failure, not a bad user session", async () => {
    await withFetch(
      async () => new Response(null, { status: 403 }),
      async () => {
        await assert.rejects(
          exchangeSessionForJWT({ authHeader: "Bearer session" }),
          (error) => error.statusCode === 502
        );
      }
    );
  });

  it("reports a network failure as 502", async () => {
    await withFetch(
      async () => {
        throw new TypeError("fetch failed");
      },
      async () => {
        await assert.rejects(
          exchangeSessionForJWT({ authHeader: "Bearer session" }),
          (error) => error.statusCode === 502
        );
      }
    );
  });

  it("reports upstream rate limiting as 503", async () => {
    await withFetch(
      async () => new Response(null, { status: 429 }),
      async () => {
        await assert.rejects(
          exchangeSessionForJWT({ authHeader: "Bearer session" }),
          (error) => error.statusCode === 503
        );
      }
    );
  });

  it("reports malformed upstream JSON as 502", async () => {
    await withFetch(
      async () => new Response("{", { status: 200 }),
      async () => {
        await assert.rejects(
          exchangeSessionForJWT({ authHeader: "Bearer session" }),
          (error) => error.statusCode === 502
        );
      }
    );
  });
});
