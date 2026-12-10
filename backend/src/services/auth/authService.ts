import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../../config/env";
import { ConflictError, UnauthorizedError, ValidationError } from "../../lib/errors";
import { prisma } from "../../lib/prisma";

export const registerSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1).max(128),
});

export interface AuthTokenClaims {
  sub: string;
  email: string;
  tv: number;
}

function signToken(user: { id: string; email: string; tokenVersion: number }): string {
  const payload: Omit<AuthTokenClaims, "sub"> = {
    email: user.email,
    tv: user.tokenVersion,
  };
  return jwt.sign(payload, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
}

function publicUser(user: {
  id: string;
  email: string;
  name: string | null;
  createdAt: Date;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
  };
}

export async function register(input: z.infer<typeof registerSchema>) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing) {
    throw new ConflictError("An account with this email already exists");
  }

  if (input.password.length < 8) {
    throw new ValidationError("Password must be at least 8 characters");
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      name: input.name?.trim() || null,
      tokenVersion: 0,
    },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      tokenVersion: true,
    },
  });

  const token = signToken(user);
  return { user: publicUser(user), token };
}

export async function login(input: z.infer<typeof loginSchema>) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      passwordHash: true,
      tokenVersion: true,
    },
  });
  if (!user) {
    throw new UnauthorizedError("Invalid email or password");
  }

  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) {
    throw new UnauthorizedError("Invalid email or password");
  }

  const { passwordHash: _passwordHash, ...safeUser } = user;
  const token = signToken(safeUser);
  return { user: publicUser(safeUser), token };
}

export async function logout(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
  });
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, createdAt: true },
  });
  if (!user) {
    throw new UnauthorizedError("User not found");
  }
  return user;
}

export const updateProfileSchema = z.object({
  name: z
    .string()
    .max(120)
    .transform((v) => v.trim())
    .refine((v) => v.length === 0 || v.length >= 1, "Name is invalid")
    .optional()
    .nullable(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

export async function updateProfile(
  userId: string,
  input: z.infer<typeof updateProfileSchema>,
) {
  const name =
    input.name === undefined
      ? undefined
      : input.name === null || input.name === ""
        ? null
        : input.name;

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(name !== undefined ? { name } : {}),
    },
    select: { id: true, email: true, name: true, createdAt: true },
  });

  return user;
}

export async function changePassword(
  userId: string,
  input: z.infer<typeof changePasswordSchema>,
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      passwordHash: true,
      tokenVersion: true,
    },
  });
  if (!user) {
    throw new UnauthorizedError("User not found");
  }

  const ok = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!ok) {
    throw new UnauthorizedError("Current password is incorrect");
  }

  if (input.newPassword.length < 8) {
    throw new ValidationError("Password must be at least 8 characters");
  }

  const passwordHash = await bcrypt.hash(input.newPassword, env.BCRYPT_ROUNDS);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      tokenVersion: { increment: 1 },
    },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      tokenVersion: true,
    },
  });

  const token = signToken(updated);
  return { user: publicUser(updated), token };
}
