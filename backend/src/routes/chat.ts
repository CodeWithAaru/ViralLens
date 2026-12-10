import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { requireChatSessionOwner } from "../middleware/authorize";
import { validate } from "../middleware/validate";
import {
  askQuestion,
  askSchema,
  createSession,
  createSessionSchema,
  deleteSession,
  getSession,
  listSessions,
} from "../services/chat/chatService";

export const chatRouter = Router();

const idParamsSchema = z.object({
  id: z.string().uuid(),
});

chatRouter.use(requireAuth);

chatRouter.get("/sessions", async (req, res, next) => {
  try {
    const sessions = await listSessions(req.user!.id);
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

chatRouter.post("/sessions", validate(createSessionSchema), async (req, res, next) => {
  try {
    const session = await createSession(req.user!.id, req.body);
    res.status(201).json({ session });
  } catch (err) {
    next(err);
  }
});

chatRouter.get(
  "/sessions/:id",
  validate(idParamsSchema, "params"),
  requireChatSessionOwner,
  async (req, res, next) => {
    try {
      const session = await getSession(req.user!.id, req.params.id);
      res.json({ session });
    } catch (err) {
      next(err);
    }
  },
);

chatRouter.delete(
  "/sessions/:id",
  validate(idParamsSchema, "params"),
  requireChatSessionOwner,
  async (req, res, next) => {
    try {
      await deleteSession(req.user!.id, req.params.id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);

chatRouter.post("/ask", validate(askSchema), async (req, res, next) => {
  try {
    const result = await askQuestion(req.user!.id, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
