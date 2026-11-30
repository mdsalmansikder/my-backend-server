import type { NextFunction, Request, Response } from "express";
import { jwtVerify, SignJWT, type JWTPayload } from "jose";
import { ObjectId } from "mongodb";
import { env } from "../config/env.js";
import type { AuthenticatedUser } from "../types/index.js";
import { ApiError } from "../utils/ApiError.js";

const jwtSecretKey = new TextEncoder().encode(env.JWT_SECRET);

interface BackendJwtClaims extends JWTPayload {
  sub: string;
  authUserId: string;
  email: string;
  name?: string;
}

/**
 * Sign a backend-compatible JWT for an authenticated user.
 */
export async function signBackendJWT(user: AuthenticatedUser): Promise<string> {
  return new SignJWT({
    authUserId: user.authUserId,
    email: user.email,
    name: user.name,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.userId)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(env.JWT_EXPIRES_IN)
    .sign(jwtSecretKey);
}

/**
 * Verify JWT signature, expiration, issuer, and audience, then attach req.user.
 */
export async function verifyJWT(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new ApiError(401, "Authentication token is required");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new ApiError(401, "Authentication token is required");
    }

    const { payload } = await jwtVerify(token, jwtSecretKey, {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      algorithms: ["HS256"],
    });

    const claims = payload as BackendJwtClaims;

    if (
      !claims.sub ||
      !ObjectId.isValid(claims.sub) ||
      !claims.authUserId ||
      !claims.email
    ) {
      throw new ApiError(401, "Invalid token claims");
    }

    req.user = {
      userId: claims.sub,
      authUserId: claims.authUserId,
      email: claims.email,
      name: claims.name ?? "",
    };

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Ensure the request has a verified authenticated user.
 */
export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.user) {
    next();
    return;
  }
  void verifyJWT(req, res, next);
}
