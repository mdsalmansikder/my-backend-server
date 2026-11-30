import { Collection, Db, MongoClient, ServerApiVersion } from "mongodb";
import { env } from "./env.js";
import type {
  EventDocument,
  ParticipantDocument,
  UserDocument,
} from "../types/index.js";

let client: MongoClient | null = null;
let db: Db | null = null;

/**
 * Connect to MongoDB Atlas/local instance and initialize collection indexes.
 */
export async function connectDB(): Promise<Db> {
  if (db) {
    return db;
  }

  client = new MongoClient(env.MONGODB_URI, {
    serverApi: {
      version: ServerApiVersion.v1,
      strict: true,
      deprecationErrors: true,
    },
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  await client.connect();
  db = client.db(env.DB_NAME);
  await db.command({ ping: 1 });
  await ensureIndexes(db);

  return db;
}

/**
 * Create required indexes for users, events, and participants collections.
 */
export async function ensureIndexes(database: Db): Promise<void> {
  const users = database.collection<UserDocument>("users");
  const events = database.collection<EventDocument>("events");
  const participants = database.collection<ParticipantDocument>("participants");

  await Promise.all([
    users.createIndex({ authUserId: 1 }, { unique: true }),
    users.createIndex({ email: 1 }, { unique: true }),

    events.createIndex({ eventDate: 1 }),
    events.createIndex({ organizerId: 1 }),
    events.createIndex({ eventType: 1 }),
    events.createIndex({ eventType: 1, eventDate: 1 }),

    participants.createIndex({ eventId: 1 }),
    participants.createIndex({ userId: 1 }),
    participants.createIndex({ eventId: 1, userId: 1 }, { unique: true }),
  ]);
}

export function getDB(): Db {
  if (!db) {
    throw new Error("Database not initialized. Call connectDB() first.");
  }
  return db;
}

export function getClient(): MongoClient {
  if (!client) {
    throw new Error("MongoClient not initialized. Call connectDB() first.");
  }
  return client;
}

export function getUsersCollection(): Collection<UserDocument> {
  return getDB().collection<UserDocument>("users");
}

export function getEventsCollection(): Collection<EventDocument> {
  return getDB().collection<EventDocument>("events");
}

export function getParticipantsCollection(): Collection<ParticipantDocument> {
  return getDB().collection<ParticipantDocument>("participants");
}

export async function pingDB(): Promise<boolean> {
  if (!db) return false;
  try {
    await db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

export async function closeDB(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}
