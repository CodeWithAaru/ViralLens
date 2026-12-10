import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "../config/env";
import { ValidationError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { requireDocumentOwner } from "../middleware/authorize";
import { validate } from "../middleware/validate";
import {
  activateDocumentVersion,
  createDocumentFromUpload,
  deleteDocument,
  getDocument,
  getDocumentFile,
  listDocuments,
  listDocumentVersions,
  reprocessBodySchema,
  reprocessDocument,
  uploadDocumentVersion,
  uploadMetaSchema,
} from "../services/documents/documentService";

export const documentsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_BYTES, files: 1 },
});

const idParamsSchema = z.object({
  id: z.string().uuid(),
});

const versionParamsSchema = z.object({
  id: z.string().uuid(),
  versionId: z.string().uuid(),
});

function multerSingle(req: Request, res: Response, next: NextFunction) {
  upload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      next(new ValidationError(err.message));
      return;
    }
    if (err) {
      next(err);
      return;
    }
    next();
  });
}

documentsRouter.use(requireAuth);

documentsRouter.get("/", async (req, res, next) => {
  try {
    const documents = await listDocuments(req.user!.id);
    res.json({ documents });
  } catch (err) {
    next(err);
  }
});

documentsRouter.get(
  "/:id/file",
  validate(idParamsSchema, "params"),
  requireDocumentOwner,
  async (req, res, next) => {
    try {
      const file = await getDocumentFile(req.user!.id, req.params.id);
      const mime = file.mimeType || "application/octet-stream";
      const inline =
        mime === "application/pdf" ||
        mime.startsWith("text/") ||
        mime === "application/json";
      res.setHeader("Content-Type", mime);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Disposition",
        `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(file.filename)}"`,
      );
      res.setHeader("Content-Length", String(file.buffer.byteLength));
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.get(
  "/:id/versions",
  validate(idParamsSchema, "params"),
  requireDocumentOwner,
  async (req, res, next) => {
    try {
      const versions = await listDocumentVersions(req.user!.id, req.params.id);
      res.json({ versions });
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.post(
  "/:id/versions",
  validate(idParamsSchema, "params"),
  requireDocumentOwner,
  multerSingle,
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new ValidationError("File is required (multipart field name: file)");
      }
      const version = await uploadDocumentVersion({
        userId: req.user!.id,
        documentId: req.params.id,
        file: req.file,
      });
      res.status(201).json({ version });
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.post(
  "/:id/versions/:versionId/activate",
  validate(versionParamsSchema, "params"),
  requireDocumentOwner,
  async (req, res, next) => {
    try {
      const result = await activateDocumentVersion(
        req.user!.id,
        req.params.id,
        req.params.versionId,
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.get(
  "/:id",
  validate(idParamsSchema, "params"),
  requireDocumentOwner,
  async (req, res, next) => {
    try {
      const document = await getDocument(req.user!.id, req.params.id);
      res.json({ document });
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.post("/", multerSingle, async (req, res, next) => {
  try {
    if (!req.file) {
      throw new ValidationError("File is required (multipart field name: file)");
    }
    const meta = uploadMetaSchema.parse({
      title: typeof req.body?.title === "string" ? req.body.title : undefined,
    });
    const document = await createDocumentFromUpload({
      userId: req.user!.id,
      file: req.file,
      title: meta.title,
    });
    res.status(201).json({ document });
  } catch (err) {
    next(err);
  }
});

documentsRouter.post(
  "/:id/reprocess",
  validate(idParamsSchema, "params"),
  requireDocumentOwner,
  async (req, res, next) => {
    try {
      const body = reprocessBodySchema.parse(req.body ?? {});
      const result = await reprocessDocument(
        req.user!.id,
        req.params.id,
        body.versionId,
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.delete(
  "/:id",
  validate(idParamsSchema, "params"),
  requireDocumentOwner,
  async (req, res, next) => {
    try {
      const result = await deleteDocument(req.user!.id, req.params.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);
