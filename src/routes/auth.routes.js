import express from "express";
import passport from "passport";
import authController from "../controllers/auth.controller.js";
import * as adminController from "../controllers/admin.controller.js";
import * as profileController from "../controllers/profile.controller.js";
import oauthController from "../controllers/oauth.controller.js";
import authMiddleware from "../middleware/auth.middleware.js";
import uploadAvatar from "../middleware/upload.middleware.js";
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
router.put("/profile/avatar", authMiddleware.authenticate, uploadAvatar.single("avatar"), profileController.uploadAvatar);
router.delete("/profile/avatar", authMiddleware.authenticate, profileController.deleteAvatar);
router.post("/logout", authMiddleware.authenticate, authController.logout);

router.get("/sessions", authMiddleware.authenticate, authController.listSessions);
router.delete("/sessions", authMiddleware.authenticate, authController.revokeAllSessions);
router.delete("/sessions/:jti", authMiddleware.authenticate, authController.revokeSessionById);
router.post("/change-password", authMiddleware.authenticate, authController.changePassword);
router.post("/complete-profile", authMiddleware.authenticate, authController.completeProfile);

// Superadmin: admin management
const superadminOnly = (req, res, next) => {
  if (!req.user) return res.status(401).json({ success: false, message: "Authentication required" });
  if (req.user.adminLevel !== "superadmin") return res.status(403).json({ success: false, message: "Superadmin access required" });
  next();
};
router.get("/admin/list", authMiddleware.authenticate, superadminOnly, adminController.listAdmins);
router.get("/admin/:id", authMiddleware.authenticate, superadminOnly, adminController.getAdminById);
router.put("/admin/:id/permissions", authMiddleware.authenticate, superadminOnly, adminController.updateAdminPermissions);
router.put("/admin/:id/level", authMiddleware.authenticate, superadminOnly, adminController.updateAdminLevel);
router.get("/admin/pending/list", authMiddleware.authenticate, superadminOnly, adminController.listPendingAdmins);
router.post("/admin/:id/approve", authMiddleware.authenticate, superadminOnly, adminController.approveAdmin);
router.post("/admin/:id/reject", authMiddleware.authenticate, superadminOnly, adminController.rejectAdmin);
router.put("/admin/:id/routes", authMiddleware.authenticate, superadminOnly, adminController.assignRoutes);
router.get("/admin/:id/routes", authMiddleware.authenticate, superadminOnly, adminController.getAdminRoutes);
router.delete("/admin/:id", authMiddleware.authenticate, superadminOnly, adminController.deleteAdmin);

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
