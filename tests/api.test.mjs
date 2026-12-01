import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, it } from "node:test";
import "./test-env.mjs";

const configuredDatabaseName = process.env.DB_NAME;
const testMongoUri = process.env.TEST_MONGODB_URI;
const testDatabaseName = process.env.TEST_DB_NAME;
const isolatedDatabaseConfigured =
  Boolean(testMongoUri) &&
  Boolean(testDatabaseName) &&
  /test/i.test(testDatabaseName ?? "") &&
  testDatabaseName?.toLowerCase() !== configuredDatabaseName?.toLowerCase();

let closeDB;
let connectDB;
let getEventsCollection;
let getParticipantsCollection;
let getUsersCollection;
let env;
let createApp;

if (isolatedDatabaseConfigured) {
  process.env.MONGODB_URI = testMongoUri;
  process.env.DB_NAME = testDatabaseName;
  process.env.NODE_ENV = "test";

  ({ closeDB, connectDB, getEventsCollection, getParticipantsCollection, getUsersCollection } =
    await import("../dist/config/db.js"));
  ({ env } = await import("../dist/config/env.js"));
  ({ createApp } = await import("../dist/app.js"));
} else {
  it(
    "requires TEST_MONGODB_URI and a distinct TEST_DB_NAME containing 'test' before database integration tests can run",
    { skip: "No isolated MongoDB test database was configured; no database was accessed." },
    () => {}
  );
}

let server;
let baseUrl;
let organizerToken;
let participantToken;
let createdEventId;
let testAuthUserIds = [];
let databaseConnected = false;

function signExchangePayload(authUserId, email, name) {
  testAuthUserIds.push(authUserId);
  const timestamp = Math.floor(Date.now() / 1000);
  const payload = `${authUserId}:${email.toLowerCase()}:${timestamp}`;
  const signature = crypto
    .createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(payload)
    .digest("hex");

  return {
    signature,
    body: {
      authUserId,
      email,
      name,
      photoURL: "https://example.com/avatar.png",
      timestamp,
    },
  };
}

async function api(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const json = await res.json();
  return { status: res.status, json };
}

if (isolatedDatabaseConfigured) {
  before(async () => {
    await connectDB();
    databaseConnected = true;
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (databaseConnected) {
      if (createdEventId) {
        const { ObjectId } = await import("mongodb");
        const eventId = new ObjectId(createdEventId);
        await getParticipantsCollection().deleteMany({ eventId });
        await getEventsCollection().deleteOne({ _id: eventId });
      }
      if (testAuthUserIds.length > 0) {
        await getUsersCollection().deleteMany({
          authUserId: { $in: testAuthUserIds },
        });
      }
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeDB();
  });

  describe("Kindora Backend API Integration Tests", () => {
  it("GET /api/health returns 200 and connected database", async () => {
    const { status, json } = await api("/api/health");
    assert.equal(status, 200);
    assert.equal(json.success, true);
    assert.equal(json.data.database, "connected");
  });

  it("POST /api/auth/token rejects invalid signature and issues JWT for valid HMAC", async () => {
    const invalid = await api("/api/auth/token", {
      method: "POST",
      headers: { "x-auth-signature": "invalid-sig" },
      body: JSON.stringify({
        authUserId: "test-user-1",
        email: "invalid@example.com",
        timestamp: Math.floor(Date.now() / 1000),
      }),
    });
    assert.equal(invalid.status, 401);

    const suffix = Date.now();
    const orgExchange = signExchangePayload(
      `org-${suffix}`,
      `organizer-${suffix}@kindora.org`,
      "Organizer User"
    );
    const orgRes = await api("/api/auth/token", {
      method: "POST",
      headers: { "x-auth-signature": orgExchange.signature },
      body: JSON.stringify(orgExchange.body),
    });
    assert.equal(orgRes.status, 200);
    assert.equal(orgRes.json.success, true);
    assert.ok(orgRes.json.data.token);
    organizerToken = orgRes.json.data.token;

    const partExchange = signExchangePayload(
      `part-${suffix}`,
      `participant-${suffix}@kindora.org`,
      "Participant User"
    );
    const partRes = await api("/api/auth/token", {
      method: "POST",
      headers: { "x-auth-signature": partExchange.signature },
      body: JSON.stringify(partExchange.body),
    });
    assert.equal(partRes.status, 200);
    participantToken = partRes.json.data.token;
  });

  it("Protected routes reject missing or invalid JWTs", async () => {
    const noToken = await api("/api/users/me");
    assert.equal(noToken.status, 401);

    const badToken = await api("/api/events/my-events", {
      headers: { Authorization: "Bearer invalid.jwt.token" },
    });
    assert.equal(badToken.status, 401);
  });

  it("POST /api/events validates input and creates an upcoming event", async () => {
    const pastDate = new Date(Date.now() - 86400000).toISOString();
    const invalidRes = await api("/api/events", {
      method: "POST",
      headers: { Authorization: `Bearer ${organizerToken}` },
      body: JSON.stringify({
        title: "Ab",
        description: "Too short",
        eventType: "InvalidType",
        thumbnailImage: "not-a-url",
        location: "Dhaka",
        eventDate: pastDate,
      }),
    });
    assert.equal(invalidRes.status, 400);
    assert.equal(invalidRes.json.success, false);
    assert.ok(Array.isArray(invalidRes.json.errors));

    const futureDate = new Date(Date.now() + 7 * 86400000).toISOString();
    const createRes = await api("/api/events", {
      method: "POST",
      headers: { Authorization: `Bearer ${organizerToken}` },
      body: JSON.stringify({
        title: `Tree Plantation Drive ${Date.now()}`,
        description:
          "Community tree plantation initiative to restore urban green cover.",
        eventType: "Plantation",
        thumbnailImage: "https://example.com/tree-drive.jpg",
        location: "Ramna Park, Dhaka",
        eventDate: futureDate,
      }),
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.success, true);
    assert.equal(createRes.json.data.participantsCount, 0);
    createdEventId = createRes.json.data._id;
  });

  it("Public event listing, recent 6, and event details work properly", async () => {
    const listRes = await api(
      "/api/events?page=1&limit=5&eventType=Plantation&search=Plantation"
    );
    assert.equal(listRes.status, 200);
    assert.ok(Array.isArray(listRes.json.data));
    assert.ok(listRes.json.meta.limit === 5);

    const recentRes = await api("/api/events/recent");
    assert.equal(recentRes.status, 200);
    assert.ok(recentRes.json.data.length <= 6);

    const detailRes = await api(`/api/events/${createdEventId}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json.data._id, createdEventId);
    assert.ok(detailRes.json.data.organizer);
    assert.equal(typeof detailRes.json.data.organizerPhoto, "string");

    const badIdRes = await api("/api/events/not-an-object-id");
    assert.equal(badIdRes.status, 400);

    const notFoundRes = await api("/api/events/507f1f77bcf86cd799439011");
    assert.equal(notFoundRes.status, 404);
  });

  it("Ownership verification blocks unauthorized updates and allows owner updates", async () => {
    const myEventsRes = await api("/api/events/my-events", {
      headers: { Authorization: `Bearer ${organizerToken}` },
    });
    assert.equal(myEventsRes.status, 200);
    assert.ok(myEventsRes.json.data.some((e) => e._id === createdEventId));

    const forbiddenUpdate = await api(`/api/events/${createdEventId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${participantToken}` },
      body: JSON.stringify({ location: "Hijacked Location" }),
    });
    assert.equal(forbiddenUpdate.status, 403);

    const ownerUpdate = await api(`/api/events/${createdEventId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${organizerToken}` },
      body: JSON.stringify({ location: "Hatirjheel, Dhaka" }),
    });
    assert.equal(ownerUpdate.status, 200);
    assert.equal(ownerUpdate.json.data.location, "Hatirjheel, Dhaka");
  });

  it("Event joining prevents duplicates and tracks joined events", async () => {
    const joinRes = await api(`/api/events/${createdEventId}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(joinRes.status, 201);

    const dupJoinRes = await api(`/api/events/${createdEventId}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(dupJoinRes.status, 409);

    const participantsRes = await api(
      `/api/events/${createdEventId}/participants`
    );
    assert.equal(participantsRes.status, 200);
    assert.equal(participantsRes.json.data.length, 1);

    const myJoinedRes = await api("/api/participants/my-events", {
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(myJoinedRes.status, 200);
    assert.ok(
      myJoinedRes.json.data.some((item) => item.event._id === createdEventId)
    );
  });

  it("Leaving an event removes the registration and keeps counts in sync", async () => {
    const leaveForbidden = await api(`/api/events/${createdEventId}/leave`, {
      method: "DELETE",
    });
    assert.equal(leaveForbidden.status, 401);

    const leaveRes = await api(`/api/events/${createdEventId}/leave`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(leaveRes.status, 200);
    assert.equal(leaveRes.json.success, true);
    assert.equal(leaveRes.json.data.eventId, createdEventId);
    assert.equal(leaveRes.json.data.participantsCount, 0);

    const repeatLeave = await api(`/api/events/${createdEventId}/leave`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(repeatLeave.status, 404);

    const participantsRes = await api(
      `/api/events/${createdEventId}/participants`
    );
    assert.equal(participantsRes.status, 200);
    assert.equal(participantsRes.json.data.length, 0);

    const detailRes = await api(`/api/events/${createdEventId}`);
    assert.equal(detailRes.json.data.participantsCount, 0);

    // Re-join so downstream tests still see a registered participant.
    const rejoinRes = await api(`/api/events/${createdEventId}/join`, {
      method: "POST",
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(rejoinRes.status, 201);
  });

  it("GET /api/stats returns real platform-wide counters", async () => {
    const { status, json } = await api("/api/stats");
    assert.equal(status, 200);
    assert.equal(json.success, true);

    const stats = json.data;
    for (const key of [
      "totalEvents",
      "upcomingEvents",
      "completedActivities",
      "activeVolunteers",
      "communitiesReached",
    ]) {
      assert.equal(typeof stats[key], "number", `${key} must be a number`);
      assert.ok(stats[key] >= 0, `${key} must not be negative`);
    }
    assert.ok(stats.totalEvents >= 1);
    assert.ok(stats.upcomingEvents >= 1);
    assert.ok(
      stats.upcomingEvents + stats.completedActivities === stats.totalEvents
    );
    assert.ok(stats.activeVolunteers >= 1);
  });

  it("User profile GET and PATCH update only own profile", async () => {
    const meRes = await api("/api/users/me", {
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(meRes.status, 200);
    assert.equal(typeof meRes.json.data.stats.joinedEventsCount, "number");
    assert.equal(typeof meRes.json.data.stats.createdEventsCount, "number");

    const patchRes = await api("/api/users/me", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${participantToken}` },
      body: JSON.stringify({
        name: "Updated Participant",
        photoURL: "https://example.com/new-avatar.png",
      }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.data.name, "Updated Participant");
  });

  it("Event deletion verifies ownership and cleans up participants", async () => {
    const forbiddenDel = await api(`/api/events/${createdEventId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(forbiddenDel.status, 403);

    const ownerDel = await api(`/api/events/${createdEventId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${organizerToken}` },
    });
    assert.equal(ownerDel.status, 200);

    const afterDelJoined = await api("/api/participants/my-events", {
      headers: { Authorization: `Bearer ${participantToken}` },
    });
    assert.equal(afterDelJoined.status, 200);
    assert.equal(
      afterDelJoined.json.data.some((item) => item.event._id === createdEventId),
      false
    );
  });
});
}
