jest.mock("../../config/redis.js", () => ({
  __esModule: true,
  default: {
    set: jest.fn(),
    get: jest.fn(),
    del: jest.fn(),
    setEx: jest.fn(),
    expire: jest.fn(),
    ttl: jest.fn(),
    incr: jest.fn(),
    sAdd: jest.fn(),
    sRem: jest.fn(),
    sMembers: jest.fn(),
    sCard: jest.fn(),
    sPop: jest.fn(),
    multi: jest.fn(),
  },
}));

jest.mock("../../middleware/rateLimiter.middleware.js", () => ({
  __esModule: true,
  otpLimiter: jest.fn((req, res, next) => next()),
  verifyOtpLimiter: jest.fn((req, res, next) => next()),
  refreshTokenLimiter: jest.fn((req, res, next) => next()),
  globalLimiter: jest.fn((req, res, next) => next()),
}));

jest.mock("../../controllers/auth.controller.js", () => {
  const impl = {
    sendOTP: jest.fn((req, res) =>
      res.status(200).json({ message: "OTP sent successfully", expiresIn: 300 })
    ),
    resendOTP: jest.fn((req, res) =>
      res.status(200).json({ message: "OTP resent successfully", expiresIn: 300 })
    ),
    verifyOTP: jest.fn((req, res) =>
      res.status(200).json({
        message: "OTP verified successfully",
        user: { id: "test-id", email: "test@example.com", role: "user" },
        accessToken: "mock-access-token",
        refreshToken: "mock-refresh-token",
      })
    ),
    signup: jest.fn((req, res) => {
      if (req.body.password) {
        return res.status(201).json({
          message: "Account created successfully",
          user: { id: "test-id", name: req.body.name, email: req.body.email, role: "user", authMethod: "password" },
          accessToken: "mock-access-token",
          refreshToken: "mock-refresh-token",
        });
      }
      return res.status(200).json({ message: "Signup OTP sent successfully", expiresIn: 300 });
    }),
    login: jest.fn((req, res) => {
      if (req.body.password) {
        return res.status(200).json({
          message: "Login successful",
          user: { id: "test-id", email: req.body.email, role: "user", authMethod: "password" },
          accessToken: "mock-access-token",
          refreshToken: "mock-refresh-token",
        });
      }
      return res.status(200).json({ message: "Login OTP sent successfully", expiresIn: 300 });
    }),
    refreshToken: jest.fn((req, res) =>
      res.status(200).json({
        message: "Access token refreshed successfully",
        user: { id: "test-id", email: "test@example.com", role: "user" },
        accessToken: "new-access-token",
        refreshToken: "new-refresh-token",
      })
    ),
    getProfile: jest.fn((req, res) =>
      res.status(200).json({ user: { id: "test-id", name: "Test", email: "test@example.com", role: "user" } })
    ),
    logout: jest.fn((req, res) =>
      res.status(200).json({ message: "Logged out successfully", code: "LOGOUT_SUCCESS" })
    ),
    listSessions: jest.fn((req, res) =>
      res.status(200).json({ sessions: [{ jti: "test-jti", isCurrent: true, expiresIn: 3600 }], count: 1 })
    ),
    revokeSessionById: jest.fn((req, res) =>
      res.status(200).json({ message: "Session revoked successfully", code: "SESSION_REVOKED" })
    ),
    revokeAllSessions: jest.fn((req, res) =>
      res.status(200).json({ message: "All other sessions revoked", code: "ALL_SESSIONS_REVOKED", count: 2 })
    ),
    changePassword: jest.fn((req, res) =>
      res.status(200).json({ message: "Password changed successfully. Please login again.", code: "PASSWORD_CHANGED" })
    ),
    setupAdmin: jest.fn((req, res) =>
      res.status(201).json({
        message: "Admin setup complete",
        user: { id: "test-id", email: "admin@example.com", role: "admin" },
        accessToken: "admin-access-token",
        refreshToken: "admin-refresh-token",
      })
    ),
  };
  return { __esModule: true, ...impl, default: impl };
});

jest.mock("../../middleware/auth.middleware.js", () => ({
  __esModule: true,
  default: {
    authenticate: jest.fn((req, res, next) => {
      req.user = { id: "test-id", email: "test@example.com", role: "user", name: "Test" };
      next();
    }),
  },
}));

jest.mock("passport", () => ({
  authenticate: jest.fn((strategy, opts) => (req, res, next) => {
    req.user = { id: "test-id", email: "test@example.com", name: "Google User" };
    if (req.url.includes("callback")) {
      return next();
    }
    res.status(200).json({ message: "Google auth initiated" });
  }),
  initialize: jest.fn(() => (req, res, next) => next()),
  session: jest.fn(() => (req, res, next) => next()),
  serializeUser: jest.fn(),
  deserializeUser: jest.fn(),
  use: jest.fn(),
  _strategies: {},
  _key: "passport",
}));

jest.mock("../../controllers/oauth.controller.js", () => ({
  __esModule: true,
  default: {
    googleCallback: jest.fn((req, res) =>
      res.redirect("/auth/callback?accessToken=mock-token")
    ),
    linkGoogle: jest.fn((req, res) => res.redirect("/api/auth/google")),
  },
  googleCallback: jest.fn((req, res) =>
    res.redirect("/auth/callback?accessToken=mock-token")
  ),
  linkGoogle: jest.fn(),
}));

import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import authRoutes from "../auth.routes.js";

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/auth", authRoutes);

jest.setTimeout(10000);

describe("Auth Routes — Full Integration", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("OTP Authentication", () => {
    it("POST /api/auth/send-otp — should send OTP", async () => {
      const res = await request(app)
        .post("/api/auth/send-otp")
        .send({ email: "test@example.com" });
      expect(res.status).toBe(200);
      expect(res.body.message).toContain("OTP sent");
    });

    it("POST /api/auth/resend-otp — should resend OTP", async () => {
      const res = await request(app)
        .post("/api/auth/resend-otp")
        .send({ email: "test@example.com" });
      expect(res.status).toBe(200);
      expect(res.body.message).toContain("OTP resent");
    });

    it("POST /api/auth/verify-otp — should verify OTP and return tokens", async () => {
      const res = await request(app)
        .post("/api/auth/verify-otp")
        .send({ email: "test@example.com", otp: "123456" });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTruthy();
      expect(res.body.refreshToken).toBeTruthy();
    });
  });

  describe("Password Authentication", () => {
    it("POST /api/auth/signup — with password should create account", async () => {
      const res = await request(app)
        .post("/api/auth/signup")
        .send({ name: "New User", email: "new@example.com", password: "password123" });
      expect(res.status).toBe(201);
      expect(res.body.user.authMethod).toBe("password");
    });

    it("POST /api/auth/signup — without password should send OTP", async () => {
      const res = await request(app)
        .post("/api/auth/signup")
        .send({ name: "New User", email: "new@example.com" });
      expect(res.status).toBe(200);
      expect(res.body.expiresIn).toBeDefined();
    });

    it("POST /api/auth/login — with password should authenticate", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "test@example.com", password: "password123" });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTruthy();
    });

    it("POST /api/auth/login — without password should send OTP", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "test@example.com" });
      expect(res.status).toBe(200);
      expect(res.body.expiresIn).toBeDefined();
    });
  });

  describe("Token Management", () => {
    it("POST /api/auth/refresh-token — should refresh tokens", async () => {
      const res = await request(app)
        .post("/api/auth/refresh-token")
        .set("Cookie", ["refreshToken=old-refresh-token"]);
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBe("new-access-token");
    });

    it("POST /api/auth/logout — should clear session", async () => {
      const res = await request(app).post("/api/auth/logout");
      expect(res.status).toBe(200);
      expect(res.body.code).toBe("LOGOUT_SUCCESS");
    });
  });

  describe("Session Management", () => {
    it("GET /api/auth/sessions — should list sessions", async () => {
      const res = await request(app).get("/api/auth/sessions");
      expect(res.status).toBe(200);
      expect(res.body.sessions).toBeInstanceOf(Array);
    });

    it("DELETE /api/auth/sessions/:jti — should revoke session", async () => {
      const res = await request(app).delete("/api/auth/sessions/test-jti");
      expect(res.status).toBe(200);
      expect(res.body.code).toBe("SESSION_REVOKED");
    });

    it("DELETE /api/auth/sessions — should revoke all sessions", async () => {
      const res = await request(app).delete("/api/auth/sessions");
      expect(res.status).toBe(200);
      expect(res.body.code).toBe("ALL_SESSIONS_REVOKED");
    });
  });

  describe("Profile & Password", () => {
    it("GET /api/auth/profile — should return user profile", async () => {
      const res = await request(app).get("/api/auth/profile");
      expect(res.status).toBe(200);
      expect(res.body.user).toBeDefined();
    });

    it("POST /api/auth/change-password — should change password", async () => {
      const res = await request(app)
        .post("/api/auth/change-password")
        .send({ currentPassword: "oldpass", newPassword: "newpass123" });
      expect(res.status).toBe(200);
      expect(res.body.code).toBe("PASSWORD_CHANGED");
    });
  });

  describe("Admin Setup", () => {
    it("POST /api/auth/setup-admin — should setup admin", async () => {
      const res = await request(app)
        .post("/api/auth/setup-admin")
        .send({ name: "Admin", email: "admin@example.com", secretKey: "admin-setup-key-2024" });
      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe("admin");
    });
  });

  describe("OAuth Routes", () => {
    it("GET /api/auth/google — should call passport authenticate", async () => {
      const res = await request(app).get("/api/auth/google");
      expect(res.status).toBe(200);
    });

    it("GET /api/auth/google/callback — should handle callback", async () => {
      const res = await request(app).get("/api/auth/google/callback");
      expect(res.status).toBe(302);
    });

    it("GET /api/auth/google/failure — should return error", async () => {
      const res = await request(app).get("/api/auth/google/failure");
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("OAUTH_FAILED");
    });
  });
});
