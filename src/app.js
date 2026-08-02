import express from "express";
import helmet from "helmet";
import cors from "cors";
import morgan from "morgan";
import logger from "./utils/logger.js";
import cookieParser from "cookie-parser";
import session from "express-session";
import passport from "passport";
import mongoose from "mongoose";
import path from "path";
import { fileURLToPath } from "url";
import { globalLimiter } from "./middleware/rateLimiter.middleware.js";
import { configurePassport } from "./config/passport.js";

import authRoutes from "./routes/auth.routes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.set("trust proxy", 1);

configurePassport();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "https://accounts.google.com"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https://*.googleusercontent.com", "https://api.dicebear.com"],
        connectSrc: ["'self'", "https://accounts.google.com"],
        frameSrc: ["'self'", "https://accounts.google.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: [],
      },
    },
  })
);

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  : ["http://localhost:5173", "http://localhost:5174"];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      if (
        process.env.NODE_ENV !== "production" &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }
      callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "X-CSRF-Token",
    ],
    exposedHeaders: ["X-New-Access-Token"],
    credentials: true,
  })
);

app.use(
  session({
    secret: process.env.SESSION_SECRET || "session-secret-change-in-production",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000,
    },
  })
);

app.use(passport.initialize());
app.use(passport.session());

app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());

function sanitizeValue(value, replaceWith = "_") {
  if (typeof value === "object" && value !== null) {
    if (Array.isArray(value)) {
      return value.map((v) => sanitizeValue(v, replaceWith));
    }
    const sanitized = {};
    for (const [k, v] of Object.entries(value)) {
      const isDollarKey = k.startsWith("$");
      if (isDollarKey) {
        logger.warn(`MongoDB injection attempt blocked: ${k}`);
      }
      sanitized[isDollarKey ? replaceWith + k.slice(1) : k] = sanitizeValue(v, replaceWith);
    }
    return sanitized;
  }
  return value;
}

app.use((req, res, next) => {
  ["body", "params", "headers"].forEach((key) => {
    if (req[key] && typeof req[key] === "object") {
      const sanitized = sanitizeValue(req[key]);
      if (sanitized !== req[key]) Object.assign(req[key], sanitized);
    }
  });
  if (req.query && typeof req.query === "object") {
    const sanitized = sanitizeValue(req.query);
    Object.keys(req.query).forEach((k) => delete req.query[k]);
    Object.assign(req.query, sanitized);
  }
  next();
});

app.use((req, res, next) => {
  const csrfCookie = req.cookies["XSRF-TOKEN"];
  const csrfHeader = req.headers["x-csrf-token"];

  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    if (csrfCookie && csrfHeader && csrfCookie !== csrfHeader) {
      return res.status(403).json({
        error: "CSRF token mismatch",
        code: "CSRF_ERROR",
      });
    }
  }

  if (!csrfCookie) {
    const token = crypto.randomUUID();
    res.cookie("XSRF-TOKEN", token, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });
  }
  next();
});

app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), interest-cohort=()"
  );
  next();
});

app.use("/uploads", express.static(path.join(__dirname, "../uploads")));

app.use("/api/auth", globalLimiter);
app.use("/api/auth", authRoutes);

app.get(["/health", "/api/health"], (req, res) => {
  const mongoStatus = mongoose.connection.readyState;
  const mongoStatusText = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  }[mongoStatus] || "unknown";

  res.status(mongoStatus === 1 ? 200 : 503).json({
    status: mongoStatus === 1 ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    database: {
      status: mongoStatusText,
      connected: mongoStatus === 1,
    },
    environment: process.env.NODE_ENV,
  });
});

app.use((req, res) => {
  logger.warn(`404 Not Found: ${req.method} ${req.path}`);
  res.status(404).json({ error: "Route not found", code: "NOT_FOUND" });
});

app.use((err, req, res, next) => {
  logger.error("Unhandled error:", err);

  const status = err.status || 500;
  const message = err.message || "Internal Server Error";

  res.status(status).json({
    error: message,
    status,
    code: err.code || "INTERNAL_ERROR",
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
});

export default app;


