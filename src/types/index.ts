import type { ObjectId } from "mongodb";

export const EVENT_TYPES = [
  "Cleanup",
  "Plantation",
  "Donation",
  "Education",
  "Healthcare",
  "Community",
  "Food Drive",
  "Disaster Relief",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export interface UserDocument {
  _id: ObjectId;
  authUserId: string;
  name: string;
  email: string;
  photoURL: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface EventDocument {
  _id: ObjectId;
  title: string;
  description: string;
  eventType: EventType;
  thumbnailImage: string;
  location: string;
  eventDate: Date;
  organizerId: ObjectId;
  organizerEmail: string;
  organizerName: string;
  participantsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ParticipantDocument {
  _id: ObjectId;
  eventId: ObjectId;
  userId: ObjectId;
  userEmail: string;
  userName: string;
  joinedAt: Date;
}

export interface AuthenticatedUser {
  userId: string;
  authUserId: string;
  email: string;
  name: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
