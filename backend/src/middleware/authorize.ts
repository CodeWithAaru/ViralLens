import type { NextFunction, Request, Response } from "express";
import { NotFoundError, UnauthorizedError } from "../lib/errors";
import { prisma } from "../lib/prisma";

type OwnedResource = { id: string; userId: string };

/**
 * Load a resource and ensure it belongs to the authenticated user.
 * Non-owned resources return 404 to avoid leaking existence across users.
 */
export function requireOwnership<T extends OwnedResource>(
  loader: (id: string) => Promise<T | null>,
  paramName = "id",
) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        throw new UnauthorizedError("Unauthorized");
      }

      const resourceId = req.params[paramName];
      if (!resourceId) {
        throw new NotFoundError("Resource not found");
      }

      const resource = await loader(resourceId);
      if (!resource || resource.userId !== req.user.id) {
        throw new NotFoundError("Resource not found");
      }

      (req as Request & { ownedResource?: T }).ownedResource = resource;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function loadOwnedDocument(id: string) {
  return prisma.document.findUnique({
    where: { id },
    select: { id: true, userId: true, title: true, currentVersionId: true },
  });
}

export async function loadOwnedChatSession(id: string) {
  return prisma.chatSession.findUnique({
    where: { id },
    select: { id: true, userId: true, documentId: true, title: true },
  });
}

export const requireDocumentOwner = requireOwnership(loadOwnedDocument);
export const requireChatSessionOwner = requireOwnership(loadOwnedChatSession);
