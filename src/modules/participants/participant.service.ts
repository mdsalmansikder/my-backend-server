import { ObjectId } from "mongodb";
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
            organizerName: "$event.organizerName",
            participantsCount: "$event.participantsCount",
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
