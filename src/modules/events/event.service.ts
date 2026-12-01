import { ObjectId, type Filter } from "mongodb";
import {
  getClient,
  getEventsCollection,
  getParticipantsCollection,
  getUsersCollection,
} from "../../config/db.js";
import type {
  AuthenticatedUser,
  EventDocument,
  PaginationMeta,
} from "../../types/index.js";
import { ApiError } from "../../utils/ApiError.js";
import { escapeRegex, parseObjectId } from "../../utils/objectId.js";
import type {
  CreateEventInput,
  ListEventsQuery,
  UpdateEventInput,
} from "./event.validation.js";

const eventListProjection = {
  _id: 1,
  title: 1,
  description: 1,
  eventType: 1,
  thumbnailImage: 1,
  location: 1,
  eventDate: 1,
  organizerId: 1,
  organizerName: 1,
  participantsCount: 1,
  createdAt: 1,
} as const;

export async function listUpcomingEvents(query: ListEventsQuery): Promise<{
  events: Partial<EventDocument>[];
  meta: PaginationMeta;
}> {
  const eventsCol = getEventsCollection();
  const filter: Filter<EventDocument> = {
    eventDate: { $gt: new Date() },
  };

  if (query.eventType) {
    filter.eventType = query.eventType;
  }

  if (query.search) {
    filter.title = { $regex: escapeRegex(query.search), $options: "i" };
  }

  const skip = (query.page - 1) * query.limit;

  const [events, total] = await Promise.all([
    eventsCol
      .find(filter, { projection: eventListProjection })
      .sort({ eventDate: 1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    eventsCol.countDocuments(filter),
  ]);

  return {
    events,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit) || 1,
    },
  };
}

export async function getRecentUpcomingEvents() {
  return getEventsCollection()
    .find(
      { eventDate: { $gt: new Date() } },
      { projection: eventListProjection }
    )
    .sort({ eventDate: 1 })
    .limit(6)
    .toArray();
}

export async function getEventById(eventId: string) {
  const objectId = parseObjectId(eventId, "event ID");
  const event = await getEventsCollection().findOne({ _id: objectId });

  if (!event) {
    throw new ApiError(404, "Event not found");
  }

  const organizer = await getUsersCollection().findOne(
    { _id: event.organizerId },
    { projection: { _id: 1, name: 1, email: 1, photoURL: 1 } }
  );

  return {
    ...event,
    // Flat field consumed by the event details page; `organizer` below keeps
    // the existing richer shape for backwards compatibility.
    organizerPhoto: organizer?.photoURL ?? "",
    organizer: organizer ?? {
      _id: event.organizerId,
      name: event.organizerName,
      email: event.organizerEmail,
      photoURL: "",
    },
  };
}

export async function createEvent(
  input: CreateEventInput,
  authUser: AuthenticatedUser
) {
  const organizerObjectId = parseObjectId(authUser.userId, "user ID");
  let organizerName = authUser.name;

  if (!organizerName) {
    const user = await getUsersCollection().findOne(
      { _id: organizerObjectId },
      { projection: { name: 1 } }
    );
    organizerName = user?.name ?? authUser.email.split("@")[0];
  }

  const now = new Date();
  const newEvent: EventDocument = {
    _id: new ObjectId(),
    title: input.title,
    description: input.description,
    eventType: input.eventType,
    thumbnailImage: input.thumbnailImage,
    location: input.location,
    eventDate: input.eventDate,
    organizerId: organizerObjectId,
    organizerEmail: authUser.email,
    organizerName,
    participantsCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  await getEventsCollection().insertOne(newEvent);
  return newEvent;
}

export async function getMyCreatedEvents(userId: string) {
  const organizerObjectId = parseObjectId(userId, "user ID");
  return getEventsCollection()
    .find({ organizerId: organizerObjectId })
    .sort({ eventDate: 1 })
    .toArray();
}

export async function updateEvent(
  eventId: string,
  userId: string,
  input: UpdateEventInput
) {
  const eventObjectId = parseObjectId(eventId, "event ID");
  const userObjectId = parseObjectId(userId, "user ID");
  const eventsCol = getEventsCollection();

  const existing = await eventsCol.findOne({ _id: eventObjectId });
  if (!existing) {
    throw new ApiError(404, "Event not found");
  }

  if (!existing.organizerId.equals(userObjectId)) {
    throw new ApiError(403, "You are not authorized to update this event");
  }

  const updated = await eventsCol.findOneAndUpdate(
    { _id: eventObjectId, organizerId: userObjectId },
    {
      $set: {
        ...input,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw new ApiError(404, "Event not found");
  }

  return updated;
}

export async function deleteEvent(eventId: string, userId: string) {
  const eventObjectId = parseObjectId(eventId, "event ID");
  const userObjectId = parseObjectId(userId, "user ID");
  const eventsCol = getEventsCollection();
  const participantsCol = getParticipantsCollection();

  const existing = await eventsCol.findOne({ _id: eventObjectId });
  if (!existing) {
    throw new ApiError(404, "Event not found");
  }

  if (!existing.organizerId.equals(userObjectId)) {
    throw new ApiError(403, "You are not authorized to delete this event");
  }

  const session = getClient().startSession();
  try {
    await session.withTransaction(async () => {
      await eventsCol.deleteOne(
        { _id: eventObjectId, organizerId: userObjectId },
        { session }
      );
      await participantsCol.deleteMany({ eventId: eventObjectId }, { session });
    });
  } catch (err) {
    if (isTransactionUnsupportedError(err)) {
      await eventsCol.deleteOne({
        _id: eventObjectId,
        organizerId: userObjectId,
      });
      await participantsCol.deleteMany({ eventId: eventObjectId });
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  return { deletedEventId: eventObjectId.toHexString() };
}

function isTransactionUnsupportedError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 20
  );
}
