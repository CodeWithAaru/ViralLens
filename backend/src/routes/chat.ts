import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  askQuestion,
  askSchema,
  createConversation,
  createConversationSchema,
  deleteConversation,
  getConversation,
  listConversations,
} from "../services/chat/chatService";

export const chatRouter = Router();

const idParamsSchema = z.object({
  id: z.string().uuid(),
});

chatRouter.use(requireAuth);

chatRouter.get("/conversations", async (req, res, next) => {
  try {
    const conversations = await listConversations(req.user!.id);
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

chatRouter.post(
  "/conversations",
  validate(createConversationSchema),
  async (req, res, next) => {
    try {
      const conversation = await createConversation(req.user!.id, req.body);
      res.status(201).json({ conversation });
    } catch (err) {
      next(err);
    }
  },
);

chatRouter.get(
  "/conversations/:id",
  validate(idParamsSchema, "params"),
  async (req, res, next) => {
    try {
      const conversation = await getConversation(req.user!.id, req.params.id);
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  },
);

chatRouter.delete(
  "/conversations/:id",
  validate(idParamsSchema, "params"),
  async (req, res, next) => {
    try {
      await deleteConversation(req.user!.id, req.params.id);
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
