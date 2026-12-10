import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { UnauthorizedError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import type { AuthTokenClaims } from "../services/auth/authService";

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new UnauthorizedError("Missing or invalid authorization header");
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      throw new UnauthorizedError("Missing token");
    }

    let payload: AuthTokenClaims;
    try {
      const verified = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload & {
        email?: string;
        tv?: number;
      };
      if (!verified.sub || typeof verified.email !== "string" || typeof verified.tv !== "number") {
        throw new UnauthorizedError("Invalid token claims");
      }
      payload = {
        sub: verified.sub,
        email: verified.email,
        tv: verified.tv,
      };
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      throw new UnauthorizedError("Invalid or expired token");
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, tokenVersion: true },
    });

    if (!user) {
      throw new UnauthorizedError("User not found");
    }

    if (user.tokenVersion !== payload.tv) {
      throw new UnauthorizedError("Token has been revoked");
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
    };
    next();
  } catch (err) {
    next(err);
  }
}
