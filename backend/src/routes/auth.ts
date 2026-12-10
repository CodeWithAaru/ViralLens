import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  changePassword,
  changePasswordSchema,
  getMe,
  login,
  loginSchema,
  logout,
  register,
  registerSchema,
  updateProfile,
  updateProfileSchema,
} from "../services/auth/authService";

export const authRouter = Router();

authRouter.post("/register", validate(registerSchema), async (req, res, next) => {
  try {
    const result = await register(req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", validate(loginSchema), async (req, res, next) => {
  try {
    const result = await login(req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", requireAuth, async (req, res, next) => {
  try {
    await logout(req.user!.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await getMe(req.user!.id);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.patch("/me", requireAuth, validate(updateProfileSchema), async (req, res, next) => {
  try {
    const user = await updateProfile(req.user!.id, req.body);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  "/change-password",
  requireAuth,
  validate(changePasswordSchema),
  async (req, res, next) => {
    try {
      const result = await changePassword(req.user!.id, req.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);
