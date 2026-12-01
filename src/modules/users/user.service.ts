import { getEventsCollection, getParticipantsCollection, getUsersCollection } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { parseObjectId } from "../../utils/objectId.js";
import type { UpdateProfileInput } from "./user.validation.js";

const userProjection = {
  _id: 1,
  authUserId: 1,
  name: 1,
  email: 1,
  photoURL: 1,
  createdAt: 1,
  updatedAt: 1,
} as const;

export async function getMyProfile(userId: string) {
  const objectId = parseObjectId(userId, "user ID");
  const user = await getUsersCollection().findOne(
    { _id: objectId },
    { projection: userProjection }
  );

  if (!user) {
    throw new ApiError(404, "User profile not found");
  }

  const [createdEventsCount, joinedEventsCount] = await Promise.all([
    getEventsCollection().countDocuments({ organizerId: objectId }),
    getParticipantsCollection().countDocuments({ userId: objectId }),
  ]);

  return {
    ...user,
    stats: { joinedEventsCount, createdEventsCount },
  };
}

export async function updateMyProfile(
  userId: string,
  payload: UpdateProfileInput
) {
  const objectId = parseObjectId(userId, "user ID");
  const updates: Partial<{ name: string; photoURL: string; updatedAt: Date }> =
    {
      updatedAt: new Date(),
    };

  if (payload.name !== undefined) updates.name = payload.name;
  if (payload.photoURL !== undefined) updates.photoURL = payload.photoURL;

  const updated = await getUsersCollection().findOneAndUpdate(
    { _id: objectId },
    { $set: updates },
    { returnDocument: "after", projection: userProjection }
  );

  if (!updated) {
    throw new ApiError(404, "User profile not found");
  }

  return updated;
}
