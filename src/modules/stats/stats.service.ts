import {
  getEventsCollection,
  getParticipantsCollection,
} from "../../config/db.js";

export interface PlatformStats {
  totalEvents: number;
  upcomingEvents: number;
  completedActivities: number;
  activeVolunteers: number;
  communitiesReached: number;
}

/**
 * Aggregate real platform-wide figures for the public homepage.
 * Only projected/limited fields are read so the query stays cheap.
 */
export async function getPlatformStats(): Promise<PlatformStats> {
  const eventsCol = getEventsCollection();
  const participantsCol = getParticipantsCollection();
  const now = new Date();

  const [totalEvents, upcomingEvents, completedActivities, volunteerGroups, locations] =
    await Promise.all([
      eventsCol.countDocuments(),
      eventsCol.countDocuments({ eventDate: { $gt: now } }),
      eventsCol.countDocuments({ eventDate: { $lte: now } }),
      participantsCol
        .aggregate<{ total?: number }>([
          { $group: { _id: "$userId" } },
          { $count: "total" },
        ])
        .toArray(),
      // $group instead of distinct(): the connection pins MongoDB API
      // version 1 with strict mode, where `distinct` is not available.
      eventsCol
        .aggregate<{ _id: string | null }>([
          { $group: { _id: "$location" } },
        ])
        .toArray(),
    ]);

  // "Community" is the first segment of a location, e.g. "Dhanmondi Lake, Dhaka" -> "dhanmondi lake".
  const communities = new Set(
    locations
      .map((doc) => doc._id?.split(",")[0]?.trim().toLowerCase() ?? "")
      .filter((segment) => Boolean(segment))
  );

  return {
    totalEvents,
    upcomingEvents,
    completedActivities,
    activeVolunteers: volunteerGroups[0]?.total ?? 0,
    communitiesReached: communities.size,
  };
}
