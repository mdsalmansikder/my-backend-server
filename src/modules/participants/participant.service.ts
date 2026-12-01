import { ObjectId, type ClientSession } from "mongodb";
import {
  getClient,
  getEventsCollection,
  getParticipantsCollection,
  getUsersCollection,
} from "../../config/db.js";
import type { AuthenticatedUser, ParticipantDocument } from "../../types/index.js";
import { ApiError } from "../../utils/ApiError.js";
import { parseObjectId } from "../../utils/objectId.js";

export async function joinEvent(
  eventId: string,
  authUser: AuthenticatedUser
): Promise<ParticipantDocument> {
  const eventObjectId = parseObjectId(eventId, "event ID");
  const userObjectId = parseObjectId(authUser.userId, "user ID");
  const eventsCol = getEventsCollection();
  const participantsCol = getParticipantsCollection();

  const event = await eventsCol.findOne({ _id: eventObjectId });
  if (!event) {
    throw new ApiError(404, "Event not found");
  }

  if (event.eventDate.getTime() <= Date.now()) {
    throw new ApiError(400, "Cannot join an event that has already passed");
  }

  let userName = authUser.name;
  if (!userName) {
    const user = await getUsersCollection().findOne(
      { _id: userObjectId },
      { projection: { name: 1 } }
    );
    userName = user?.name ?? authUser.email.split("@")[0];
  }

  const participantDoc: ParticipantDocument = {
    _id: new ObjectId(),
    eventId: eventObjectId,
    userId: userObjectId,
    userEmail: authUser.email,
    userName,
    joinedAt: new Date(),
  };

  const session = getClient().startSession();
  try {
    await session.withTransaction(async () => {
      const existing = await participantsCol.findOne(
        { eventId: eventObjectId, userId: userObjectId },
        { session }
      );
      if (existing) {
        throw new ApiError(409, "You have already joined this event");
      }

      await participantsCol.insertOne(participantDoc, { session });
      await eventsCol.updateOne(
        { _id: eventObjectId },
        { $inc: { participantsCount: 1 }, $set: { updatedAt: new Date() } },
        { session }
      );
    });
  } catch (err) {
    if (isTransactionUnsupportedError(err)) {
      await joinWithoutTransaction(
        eventObjectId,
        participantDoc,
        eventsCol,
        participantsCol
      );
    } else if (isMongoDuplicateKeyError(err)) {
      throw new ApiError(409, "You have already joined this event");
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  return participantDoc;
}

/**
 * Remove the authenticated user's registration for an event and keep
 * `participantsCount` in sync (never below zero).
 */
export async function leaveEvent(
  eventId: string,
  authUser: AuthenticatedUser
): Promise<{ eventId: string; participantsCount: number }> {
  const eventObjectId = parseObjectId(eventId, "event ID");
  const userObjectId = parseObjectId(authUser.userId, "user ID");
  const eventsCol = getEventsCollection();
  const participantsCol = getParticipantsCollection();

  const event = await eventsCol.findOne({ _id: eventObjectId });
  if (!event) {
    throw new ApiError(404, "Event not found");
  }

  if (event.eventDate.getTime() <= Date.now()) {
    throw new ApiError(400, "Cannot leave an event that has already passed");
  }

  const existing = await participantsCol.findOne({
    eventId: eventObjectId,
    userId: userObjectId,
  });
  if (!existing) {
    throw new ApiError(404, "You have not joined this event");
  }

  const session = getClient().startSession();
  try {
    await session.withTransaction(async () => {
      const deleted = await participantsCol.deleteOne(
        { _id: existing._id },
        { session }
      );
      if (deleted.deletedCount === 0) {
        throw new ApiError(404, "You have not joined this event");
      }
      await decrementParticipantCount(eventsCol, eventObjectId, session);
    });
  } catch (err) {
    if (isTransactionUnsupportedError(err)) {
      await leaveWithoutTransaction(
        eventObjectId,
        existing,
        eventsCol,
        participantsCol
      );
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  const updated = await eventsCol.findOne(
    { _id: eventObjectId },
    { projection: { participantsCount: 1 } }
  );

  return {
    eventId: eventObjectId.toHexString(),
    participantsCount: updated?.participantsCount ?? 0,
  };
}

/**
 * Decrement the event counter only while it is positive so a stale or
 * partially-written document can never drive the count below zero.
 */
async function decrementParticipantCount(
  eventsCol: ReturnType<typeof getEventsCollection>,
  eventObjectId: ObjectId,
  session?: ClientSession
): Promise<void> {
  await eventsCol.updateOne(
    { _id: eventObjectId, participantsCount: { $gt: 0 } },
    { $inc: { participantsCount: -1 }, $set: { updatedAt: new Date() } },
    session ? { session } : undefined
  );
}

/**
 * Standalone (non-transactional) leave. If the counter update fails the
 * original participant document is restored so the event stays consistent.
 */
async function leaveWithoutTransaction(
  eventObjectId: ObjectId,
  participant: ParticipantDocument,
  eventsCol: ReturnType<typeof getEventsCollection>,
  participantsCol: ReturnType<typeof getParticipantsCollection>
): Promise<void> {
  const deleted = await participantsCol.deleteOne({ _id: participant._id });
  if (deleted.deletedCount === 0) {
    throw new ApiError(404, "You have not joined this event");
  }

  try {
    await decrementParticipantCount(eventsCol, eventObjectId);
  } catch (err) {
    try {
      await participantsCol.insertOne(participant);
    } catch (insertErr) {
      if (!isMongoDuplicateKeyError(insertErr)) {
        throw insertErr;
      }
    }
    throw err;
  }
}

async function joinWithoutTransaction(
  eventObjectId: ObjectId,
  participantDoc: ParticipantDocument,
  eventsCol: ReturnType<typeof getEventsCollection>,
  participantsCol: ReturnType<typeof getParticipantsCollection>
) {
  try {
    await participantsCol.insertOne(participantDoc);
  } catch (err) {
    if (isMongoDuplicateKeyError(err)) {
      throw new ApiError(409, "You have already joined this event");
    }
    throw err;
  }

  try {
    await eventsCol.updateOne(
      { _id: eventObjectId },
      { $inc: { participantsCount: 1 }, $set: { updatedAt: new Date() } }
    );
  } catch (err) {
    await participantsCol.deleteOne({ _id: participantDoc._id });
    throw err;
  }
}

export async function getParticipantsByEventId(eventId: string) {
  const eventObjectId = parseObjectId(eventId, "event ID");

  const eventExists = await getEventsCollection().findOne(
    { _id: eventObjectId },
    { projection: { _id: 1 } }
  );
  if (!eventExists) {
    throw new ApiError(404, "Event not found");
  }

  return getParticipantsCollection()
    .find(
      { eventId: eventObjectId },
      {
        projection: {
          _id: 1,
          eventId: 1,
          userId: 1,
          userName: 1,
          userEmail: 1,
          joinedAt: 1,
        },
      }
    )
    .sort({ joinedAt: -1 })
    .toArray();
}

export async function getMyJoinedEvents(userId: string) {
  const userObjectId = parseObjectId(userId, "user ID");

  return getParticipantsCollection()
    .aggregate([
      { $match: { userId: userObjectId } },
      {
        $lookup: {
          from: "events",
          localField: "eventId",
          foreignField: "_id",
          as: "event",
        },
      },
      { $unwind: "$event" },
      { $sort: { "event.eventDate": 1 } },
      {
        $project: {
          _id: 1,
          joinedAt: 1,
          event: {
            _id: "$event._id",
            title: "$event.title",
            description: "$event.description",
            eventType: "$event.eventType",
            thumbnailImage: "$event.thumbnailImage",
            location: "$event.location",
            eventDate: "$event.eventDate",
            organizerId: "$event.organizerId",
            organizerEmail: "$event.organizerEmail",
            organizerName: "$event.organizerName",
            participantsCount: "$event.participantsCount",
            createdAt: "$event.createdAt",
            updatedAt: "$event.updatedAt",
          },
        },
      },
    ])
    .toArray();
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function isTransactionUnsupportedError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 20
  );
}
