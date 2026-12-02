import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { MongoNetworkError, MongoServerSelectionError } from "mongodb";
import "./test-env.mjs";

process.env.CLIENT_URL = "http://allowed.example";
const { createApp } = await import("../dist/app.js");
const { errorHandler } = await import("../dist/middleware/error.middleware.js");

let server;
let baseUrl;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe("HTTP application startup and CORS", () => {
  it("serves the root status without requiring a database connection", async () => {
    const response = await fetch(`${baseUrl}/`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.data.status, "online");
  });

  it("allows only configured browser origins", async () => {
    const allowed = await fetch(`${baseUrl}/`, {
      headers: { Origin: "http://allowed.example" },
    });
    assert.equal(allowed.headers.get("access-control-allow-origin"), "http://allowed.example");

    const denied = await fetch(`${baseUrl}/`, {
      headers: { Origin: "http://blocked.example" },
    });
    assert.equal(denied.status, 403);
  });

  it("returns 503 only for transient MongoDB connectivity failures", () => {
    for (const error of [
      new MongoNetworkError("network unavailable"),
      new MongoServerSelectionError("no server available", {
        error: new Error("no server available"),
      }),
    ]) {
      let statusCode;
      let body;
      const response = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(value) {
          body = value;
          return this;
        },
      };

      errorHandler(error, {}, response, () => {});

      assert.equal(statusCode, 503);
      assert.equal(body.message, "Database is temporarily unavailable");
    }

    let statusCode;
    const response = {
      status(code) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      },
    };

    errorHandler(new Error("invalid database configuration"), {}, response, () => {});

    assert.equal(statusCode, 500);
  });
});
