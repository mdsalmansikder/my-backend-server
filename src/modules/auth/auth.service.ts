import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { getUsersCollection } from "../../config/db.js";
import { env } from "../../config/env.js";
import { signBackendJWT } from "../../middleware/auth.middleware.js";
import { ApiError } from "../../utils/ApiError.js";

interface BetterAuthSessionResponse {
  user?: {
    id: string;
    email: string;
    name?: string | null;
    image?: string | null;
  };
  session?: {
    id: string;
    userId: string;
  };
}

interface VerifiedIdentity {
  authUserId: string;
  email: string;
  name: string;
  photoURL: string;
}

/**
 * Verify a Better Auth session by calling Better Auth's get-session endpoint.
 */
async function verifyBetterAuthSession(
  cookieHeader?: string,
  authHeader?: string
): Promise<VerifiedIdentity | null> {
  if (!cookieHeader && !authHeader) {
    return null;
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (cookieHeader) headers.cookie = cookieHeader;
  if (authHeader) headers.authorization = authHeader;

  let response: Response;
  try {
    response = await fetch(
      `${env.BETTER_AUTH_URL}/api/better-auth/get-session`,
      {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(5000),
      }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ApiError(504, "Timed out while verifying Better Auth session");
    }
    throw new ApiError(
      502,
      "Unable to reach Better Auth service to verify session"
    );
  }

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new ApiError(
        503,
        "Better Auth service is temporarily rate limited"
      );
    }
    throw new ApiError(502, "Better Auth service failed to verify session");
  }

  let data: BetterAuthSessionResponse | null;
  try {
    data = (await response.json()) as BetterAuthSessionResponse | null;
  } catch {
    throw new ApiError(
      502,
      "Better Auth service returned an invalid session response"
    );
  }

  if (!data?.user?.id || !data.user.email) {
    return null;
  }

  return {
    authUserId: data.user.id,
    email: data.user.email.toLowerCase(),
    name: data.user.name?.trim() || data.user.email.split("@")[0],
    photoURL: data.user.image ?? "",
  };
}

/**
 * Verify an HMAC-SHA256 signed server-to-server token exchange request
 * signed with BETTER_AUTH_SECRET (e.g., from a Next.js BFF).
 */
function verifyHmacExchange(
  signatureHeader: string | undefined,
  body: {
    authUserId?: string;
    email?: string;
    name?: string;
    photoURL?: string;
    timestamp?: number;
  }
): VerifiedIdentity | null {
  if (!signatureHeader || !body?.authUserId || !body?.email || !body?.timestamp) {
    return null;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - body.timestamp) > 300) {
    throw new ApiError(401, "Token exchange signature has expired");
  }

  const payload = `${body.authUserId}:${body.email.toLowerCase()}:${body.timestamp}`;
  const expected = crypto
    .createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(payload)
    .digest("hex");

  const sigBuf = Buffer.from(signatureHeader, "utf8");
  const expBuf = Buffer.from(expected, "utf8");

  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    throw new ApiError(401, "Invalid token exchange signature");
  }

  return {
    authUserId: body.authUserId,
    email: body.email.toLowerCase(),
    name: body.name?.trim() || body.email.split("@")[0],
    photoURL: body.photoURL ?? "",
  };
}

export async function exchangeSessionForJWT(params: {
  cookieHeader?: string;
  authHeader?: string;
  signatureHeader?: string;
  body?: {
    authUserId?: string;
    email?: string;
    name?: string;
    photoURL?: string;
    timestamp?: number;
  };
}) {
  let identity: VerifiedIdentity | null = null;

  if (params.signatureHeader) {
    identity = verifyHmacExchange(params.signatureHeader, params.body ?? {});
  } else {
    identity = await verifyBetterAuthSession(
      params.cookieHeader,
      params.authHeader
    );
  }

  if (!identity) {
    throw new ApiError(
      401,
      "Valid Better Auth session or signed exchange request is required"
    );
  }

  const users = getUsersCollection();
  const now = new Date();

  let existing = await users.findOne({ authUserId: identity.authUserId });
  if (!existing) {
    existing = await users.findOne({ email: identity.email });
  }

  let userId: ObjectId;
  let userName = identity.name;
  let userPhoto = identity.photoURL;

  if (existing) {
    userId = existing._id;
    userName = existing.name || identity.name;
    userPhoto = existing.photoURL || identity.photoURL;
    await users.updateOne(
      { _id: existing._id },
      {
        $set: {
          authUserId: identity.authUserId,
          email: identity.email,
          updatedAt: now,
        },
      }
    );
  } else {
    userId = new ObjectId();
    await users.insertOne({
      _id: userId,
      authUserId: identity.authUserId,
      name: identity.name,
      email: identity.email,
      photoURL: identity.photoURL,
      createdAt: now,
      updatedAt: now,
    });
  }

  const token = await signBackendJWT({
    userId: userId.toHexString(),
    authUserId: identity.authUserId,
    email: identity.email,
    name: userName,
  });

  return {
    token,
    user: {
      _id: userId.toHexString(),
      authUserId: identity.authUserId,
      name: userName,
      email: identity.email,
      photoURL: userPhoto,
    },
  };
}
