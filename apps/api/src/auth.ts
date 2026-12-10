import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Request, Response, Router } from "express";
import { z } from "zod";
import type { Db } from "./db";
import { newId, nowIso } from "./lib/ids";
import type { UserRow } from "./types";

export interface AuthOptions {
  secret: string;
  cookieName: string;
  ttlSeconds: number;
  secure: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: { id: string; email: string };
    }
  }
}

const credentials = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
});

/** Tiny in-memory throttle. Enough for a single-node take-home, no extra deps. */
function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (key: string): boolean => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt < now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}

export function signSession(user: { id: string; email: string }, opts: AuthOptions): string {
  return jwt.sign({ sub: user.id, email: user.email }, opts.secret, { expiresIn: opts.ttlSeconds });
}

export function setSessionCookie(res: Response, token: string, opts: AuthOptions): void {
  res.cookie(opts.cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: opts.secure,
    maxAge: opts.ttlSeconds * 1000,
    path: "/",
  });
}

/** Resolves the session cookie into req.user, or leaves it undefined. */
export function attachUser(db: Db, opts: AuthOptions) {
  return (req: Request, _res: Response, next: () => void) => {
    const token = req.cookies?.[opts.cookieName];
    if (typeof token === "string" && token.length > 0) {
      try {
        const payload = jwt.verify(token, opts.secret) as { sub: string; email: string };
        const user = db.prepare("SELECT id, email FROM users WHERE id = ?").get(payload.sub) as
          | { id: string; email: string }
          | undefined;
        if (user) req.user = { id: user.id, email: user.email };
      } catch {
        /* expired or tampered cookie: treat as signed out */
      }
    }
    next();
  };
}

export function requireUser(req: Request, res: Response, next: () => void): void {
  if (!req.user) {
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }
  next();
}

export function authRouter(db: Db, opts: AuthOptions): Router {
  const router = Router();
  const limitAuth = rateLimit(20, 10 * 60 * 1000);

  router.post("/signup", async (req: Request, res: Response) => {
    if (!limitAuth(`signup:${req.ip}`)) {
      res.status(429).json({ error: "Too many attempts. Try again in a few minutes." });
      return;
    }
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email and a password of at least 8 characters." });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      res.status(409).json({ error: "That email already has an account." });
      return;
    }
    const user: UserRow = {
      id: newId("usr"),
      email,
      password_hash: await bcrypt.hash(parsed.data.password, 10),
      created_at: nowIso(),
    };
    db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)").run(
      user.id,
      user.email,
      user.password_hash,
      user.created_at,
    );
    setSessionCookie(res, signSession(user, opts), opts);
    res.status(201).json({ user: { id: user.id, email: user.email } });
  });

  router.post("/login", async (req: Request, res: Response) => {
    if (!limitAuth(`login:${req.ip}`)) {
      res.status(429).json({ error: "Too many attempts. Try again in a few minutes." });
      return;
    }
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter your email and password." });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
    const ok = user ? await bcrypt.compare(parsed.data.password, user.password_hash) : false;
    if (!user || !ok) {
      res.status(401).json({ error: "Wrong email or password." });
      return;
    }
    setSessionCookie(res, signSession(user, opts), opts);
    res.json({ user: { id: user.id, email: user.email } });
  });

  router.post("/logout", (_req: Request, res: Response) => {
    res.clearCookie(opts.cookieName, { path: "/" });
    res.json({ ok: true });
  });

  router.get("/me", (req: Request, res: Response) => {
    res.json({ user: req.user ?? null });
  });

  return router;
}
