import express from "express";
import passport from "passport";
import authController from "../controllers/auth.controller.js";
import oauthController from "../controllers/oauth.controller.js";
import authMiddleware from "../middleware/auth.middleware.js";
import {
  otpLimiter,
  verifyOtpLimiter,
  refreshTokenLimiter,
} from "../middleware/rateLimiter.middleware.js";

const router = express.Router();

router.post("/signup", otpLimiter, authController.signup);
router.post("/login", otpLimiter, authController.login);
router.post("/send-otp", otpLimiter, authController.sendOTP);
router.post("/resend-otp", otpLimiter, authController.resendOTP);
router.post("/verify-otp", verifyOtpLimiter, authController.verifyOTP);
router.post("/refresh-token", refreshTokenLimiter, authController.refreshToken);
router.post("/setup-admin", authController.setupAdmin);
router.get("/profile", authMiddleware.authenticate, authController.getProfile);
router.post("/logout", authMiddleware.authenticate, authController.logout);

router.get("/sessions", authMiddleware.authenticate, authController.listSessions);
router.delete("/sessions", authMiddleware.authenticate, authController.revokeAllSessions);
router.delete("/sessions/:jti", authMiddleware.authenticate, authController.revokeSessionById);
router.post("/change-password", authMiddleware.authenticate, authController.changePassword);

router.get("/google", passport.authenticate("google", { session: false, scope: ["profile", "email"] }));
router.get(
  "/google/callback",
  passport.authenticate("google", { session: false, failureRedirect: "/api/auth/google/failure" }),
  oauthController.googleCallback
);
router.get("/google/failure", (req, res) => {
  res.status(401).json({ error: "Google authentication failed", code: "OAUTH_FAILED" });
});

export default router;
