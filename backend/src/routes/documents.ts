import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "../config/env";
import { ValidationError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { requireDocumentOwner } from "../middleware/authorize";
import { validate } from "../middleware/validate";
import {
  createDocumentFromUpload,
  deleteDocument,
  getDocument,
  getDocumentFile,
  listDocuments,
  reprocessDocument,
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
      res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${encodeURIComponent(file.filename)}"`,
      );
      res.setHeader("Content-Length", String(file.buffer.byteLength));
      res.send(file.buffer);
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

documentsRouter.post(
  "/",
  (req, res, next) => {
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
  },
  async (req, res, next) => {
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
  },
);

documentsRouter.post(
  "/:id/reprocess",
  validate(idParamsSchema, "params"),
  requireDocumentOwner,
  async (req, res, next) => {
    try {
      const result = await reprocessDocument(req.user!.id, req.params.id);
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
      await deleteDocument(req.user!.id, req.params.id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);
