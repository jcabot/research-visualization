import { randomBytes, timingSafeEqual } from "node:crypto";

import bcrypt from "bcrypt";
import type { CookieOptions, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";

import type { FileStore, StoredUser } from "./storage";

declare global {
  namespace Express {
    interface Request {
      user?: {
        uid: string;
        email: string;
      };
    }
  }
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const AUTH_COOKIE = "auth_token";
export const CSRF_COOKIE = "csrf_token";
export const CSRF_HEADER = "x-csrf-token";

export const credentialsSchema = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(10).max(256)
}).strict();

type TokenClaims = {
  uid: string;
  email: string;
};

export class AuthService {
  readonly requireAuth: RequestHandler;
  readonly requireCsrf: RequestHandler;

  constructor(
    private readonly store: FileStore,
    private readonly jwtSecret: string,
    private readonly secureCookies = process.env.NODE_ENV === "production"
  ) {
    if (jwtSecret.length < 32) {
      throw new Error("JWT_SECRET must contain at least 32 characters");
    }

    this.requireAuth = async (request, response, next) => {
      const token = request.cookies?.[AUTH_COOKIE] as string | undefined;
      if (!token) {
        response.status(401).json({ error: "Authentication required" });
        return;
      }

      try {
        const claims = this.verifyToken(token);
        const user = await this.store.findUserByUid(claims.uid);
        if (!user || user.email !== claims.email) {
          response.status(401).json({ error: "Authentication required" });
          return;
        }
        request.user = claims;
        next();
      } catch {
        response.clearCookie(AUTH_COOKIE, this.authCookieOptions());
        response.status(401).json({ error: "Authentication required" });
      }
    };

    this.requireCsrf = (request, response, next) => {
      const cookie = request.cookies?.[CSRF_COOKIE] as string | undefined;
      const header = request.get(CSRF_HEADER);
      if (!cookie || !header || !safeEqual(cookie, header)) {
        response.status(403).json({ error: "Invalid CSRF token" });
        return;
      }
      next();
    };
  }

  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  setSession(response: Response, user: StoredUser): string {
    const csrfToken = randomBytes(32).toString("base64url");
    const authToken = jwt.sign(
      { uid: user.uid, email: user.email } satisfies TokenClaims,
      this.jwtSecret,
      { expiresIn: "30d", algorithm: "HS256" }
    );
    response.cookie(AUTH_COOKIE, authToken, this.authCookieOptions());
    response.cookie(CSRF_COOKIE, csrfToken, this.csrfCookieOptions());
    return csrfToken;
  }

  ensureCsrfCookie(response: Response, existingToken?: string): string {
    if (existingToken) {
      return existingToken;
    }
    const csrfToken = randomBytes(32).toString("base64url");
    response.cookie(CSRF_COOKIE, csrfToken, this.csrfCookieOptions());
    return csrfToken;
  }

  clearSession(response: Response): void {
    response.clearCookie(AUTH_COOKIE, this.authCookieOptions());
    response.clearCookie(CSRF_COOKIE, this.csrfCookieOptions());
  }

  private verifyToken(token: string): TokenClaims {
    const payload = jwt.verify(token, this.jwtSecret, { algorithms: ["HS256"] });
    if (
      typeof payload === "string"
      || typeof payload.uid !== "string"
      || typeof payload.email !== "string"
    ) {
      throw new Error("Invalid token");
    }
    return { uid: payload.uid, email: payload.email };
  }

  private authCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: "lax",
      secure: this.secureCookies,
      maxAge: THIRTY_DAYS_MS,
      path: "/"
    };
  }

  private csrfCookieOptions(): CookieOptions {
    return {
      httpOnly: false,
      sameSite: "lax",
      secure: this.secureCookies,
      maxAge: THIRTY_DAYS_MS,
      path: "/"
    };
  }
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}
