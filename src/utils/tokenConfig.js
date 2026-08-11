import { configDotenv } from "dotenv";
configDotenv();

export function parseDuration(duration) {
  if (typeof duration === "number") return duration;
  if (!duration || typeof duration !== "string") return null;

  const match = duration.match(/^(\d+)\s*(s|m|h|d)$/);
  if (!match) return null;

  const value = parseInt(match[1], 10);
  const unit = match[2];

  switch (unit) {
    case "s": return value * 1000;
    case "m": return value * 60 * 1000;
    case "h": return value * 60 * 60 * 1000;
    case "d": return value * 24 * 60 * 60 * 1000;
    default: return null;
  }
}

export const ACCESS_TOKEN_EXPIRES = process.env.JWT_ACCESS_EXPIRES || "15m";
export const REFRESH_TOKEN_EXPIRES = process.env.JWT_REFRESH_EXPIRES || "30d";
export const ACCESS_TOKEN_EXPIRES_MS = parseDuration(ACCESS_TOKEN_EXPIRES);
export const REFRESH_TOKEN_EXPIRES_MS = parseDuration(REFRESH_TOKEN_EXPIRES);
export const REFRESH_TOKEN_TTL_SECONDS = parseInt(process.env.REFRESH_TOKEN_TTL_SECONDS, 10) || (REFRESH_TOKEN_EXPIRES_MS ? Math.floor(REFRESH_TOKEN_EXPIRES_MS / 1000) : 604800);
export const JWT_ACCESS_GRACE = parseInt(process.env.JWT_ACCESS_GRACE_SECONDS, 10) || 30;
export const MAX_CONCURRENT_SESSIONS = parseInt(process.env.MAX_CONCURRENT_SESSIONS, 10) || 1;

const isProductionLike = () =>
  process.env.NODE_ENV === "production" ||
  process.env.NODE_ENV === "staging" ||
  !!process.env.HTTPS;

export const COOKIE_SECURE =
  process.env.COOKIE_SECURE === undefined
    ? isProductionLike()
    : process.env.COOKIE_SECURE === "true";

export const COOKIE_SAME_SITE =
  process.env.COOKIE_SAME_SITE || (isProductionLike() ? "none" : "lax");

export const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN || undefined;
