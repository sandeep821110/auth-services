import User from "../models/user.model.js";
import jwtService from "../services/jwt.service.js";
import logger from "../utils/logger.js";

const ALL_PERMISSIONS = [
  "orders:read", "orders:update", "orders:cancel", "orders:delete",
  "products:create", "products:update", "products:delete",
  "tracking:read", "tracking:update", "tracking:delete",
  "riders:read", "riders:manage",
  "coupons:create", "coupons:read", "coupons:delete",
  "queries:read", "queries:update", "queries:delete",
  "slides:create", "slides:update", "slides:delete",
  "search:manage",
];

export const listAdmins = async (req, res) => {
  try {
    const admins = await User.find({ role: "admin" }).select("-password -__v").sort({ createdAt: -1 });
    res.json({ success: true, data: admins });
  } catch (err) {
    logger.error("listAdmins error:", err.message);
    res.status(500).json({ success: false, message: "Failed to list admins" });
  }
};

export const getAdminById = async (req, res) => {
  try {
    const admin = await User.findOne({ _id: req.params.id, role: "admin" }).select("-password -__v");
    if (!admin) return res.status(404).json({ success: false, message: "Admin not found" });
    res.json({ success: true, data: admin });
  } catch (err) {
    logger.error("getAdminById error:", err.message);
    res.status(500).json({ success: false, message: "Failed to get admin" });
  }
};

export const updateAdminPermissions = async (req, res) => {
  try {
    const { permissions } = req.body;

    if (!Array.isArray(permissions)) {
      return res.status(400).json({ success: false, message: "permissions must be an array" });
    }

    const invalid = permissions.filter(p => !ALL_PERMISSIONS.includes(p));
    if (invalid.length > 0) {
      return res.status(400).json({ success: false, message: `Invalid permissions: ${invalid.join(", ")}`, validPermissions: ALL_PERMISSIONS });
    }

    const admin = await User.findOne({ _id: req.params.id, role: "admin" });
    if (!admin) return res.status(404).json({ success: false, message: "Admin not found" });

    if (admin.adminLevel === "superadmin" && req.user.id !== admin._id.toString()) {
      return res.status(400).json({ success: false, message: "Cannot modify superadmin permissions. Change their adminLevel first." });
    }

    admin.permissions = permissions;
    admin.tokenVersion = (admin.tokenVersion || 0) + 1;
    await admin.save({ validateModifiedOnly: true });

    logger.info(`Permissions updated for ${admin.email}: ${permissions.join(", ")}`);

    res.json({ success: true, message: "Permissions updated", data: { id: admin._id, email: admin.email, permissions: admin.permissions } });
  } catch (err) {
    logger.error("updateAdminPermissions error:", err.message);
    res.status(500).json({ success: false, message: "Failed to update permissions" });
  }
};

export const updateAdminLevel = async (req, res) => {
  try {
    const { adminLevel } = req.body;
    const validLevels = ["superadmin", "manager", "support"];

    if (!validLevels.includes(adminLevel)) {
      return res.status(400).json({ success: false, message: `Invalid level. Must be one of: ${validLevels.join(", ")}` });
    }

    const admin = await User.findOne({ _id: req.params.id, role: "admin" });
    if (!admin) return res.status(404).json({ success: false, message: "Admin not found" });

    const wasSuperadmin = admin.adminLevel === "superadmin";
    admin.adminLevel = adminLevel;
    if (adminLevel !== "superadmin") {
      admin.permissions = admin.permissions || [];
      if (wasSuperadmin) {
        admin.routes = undefined;
      }
    }
    admin.tokenVersion = (admin.tokenVersion || 0) + 1;
    await admin.save({ validateModifiedOnly: true });

    logger.info(`Admin level updated for ${admin.email}: ${adminLevel}`);

    res.json({ success: true, message: "Admin level updated", data: { id: admin._id, email: admin.email, adminLevel: admin.adminLevel } });
  } catch (err) {
    logger.error("updateAdminLevel error:", err.message);
    res.status(500).json({ success: false, message: "Failed to update admin level" });
  }
};

const ALL_ROUTES = [
  "dashboard",
  "orders",
  "products",
  "carousel",
  "pincodes",
  "queries",
  "tracking",
  "riders",
  "rider-tracking",
  "rider-assign",
  "coupons",
  "payments",
  "refunds",
  "admin-management",
];

export const listPendingAdmins = async (req, res) => {
  try {
    const admins = await User.find({ role: "admin", status: "pending" })
      .select("-password -__v")
      .sort({ createdAt: -1 });
    res.json({ success: true, data: admins });
  } catch (err) {
    logger.error("listPendingAdmins error:", err.message);
    res.status(500).json({ success: false, message: "Failed to list pending admins" });
  }
};

export const approveAdmin = async (req, res) => {
  try {
    const admin = await User.findOne({ _id: req.params.id, role: "admin" });
    if (!admin) return res.status(404).json({ success: false, message: "Admin not found" });

    if (admin.status !== "pending") {
      return res.status(400).json({ success: false, message: `Admin is already ${admin.status}` });
    }

    admin.status = "active";
    admin.approvedBy = req.user.id;
    admin.approvedAt = new Date();
    admin.tokenVersion = (admin.tokenVersion || 0) + 1;
    await admin.save({ validateModifiedOnly: true });

    logger.info(`Admin approved: ${admin.email} by ${req.user.id}`);

    res.json({
      success: true,
      message: "Admin approved successfully",
      data: { id: admin._id, email: admin.email, status: admin.status },
    });
  } catch (err) {
    logger.error("approveAdmin error:", err.message);
    res.status(500).json({ success: false, message: "Failed to approve admin" });
  }
};

export const rejectAdmin = async (req, res) => {
  try {
    const { reason } = req.body;

    const admin = await User.findOne({ _id: req.params.id, role: "admin" });
    if (!admin) return res.status(404).json({ success: false, message: "Admin not found" });

    if (admin.status !== "pending") {
      return res.status(400).json({ success: false, message: `Admin is already ${admin.status}` });
    }

    admin.status = "inactive";
    admin.rejectionReason = reason || "No reason provided";
    admin.tokenVersion = (admin.tokenVersion || 0) + 1;
    await admin.save({ validateModifiedOnly: true });

    logger.info(`Admin rejected: ${admin.email} reason: ${admin.rejectionReason}`);

    res.json({
      success: true,
      message: "Admin rejected",
      data: { id: admin._id, email: admin.email, status: admin.status },
    });
  } catch (err) {
    logger.error("rejectAdmin error:", err.message);
    res.status(500).json({ success: false, message: "Failed to reject admin" });
  }
};

export const assignRoutes = async (req, res) => {
  try {
    const { routes } = req.body;

    if (!Array.isArray(routes)) {
      return res.status(400).json({ success: false, message: "routes must be an array" });
    }

    const invalid = routes.filter((r) => !ALL_ROUTES.includes(r));
    if (invalid.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid routes: ${invalid.join(", ")}`,
        validRoutes: ALL_ROUTES,
      });
    }

    const admin = await User.findOne({ _id: req.params.id, role: "admin" });
    if (!admin) return res.status(404).json({ success: false, message: "Admin not found" });

    if (admin.adminLevel === "superadmin") {
      return res.status(400).json({ success: false, message: "Superadmins have access to all routes. Change their adminLevel first." });
    }

    admin.routes = routes;
    admin.tokenVersion = (admin.tokenVersion || 0) + 1;
    await admin.save({ validateModifiedOnly: true });

    logger.info(`Routes assigned to ${admin.email}: ${routes.join(", ")}`);

    res.json({
      success: true,
      message: "Routes assigned",
      data: { id: admin._id, email: admin.email, routes: admin.routes },
    });
  } catch (err) {
    logger.error("assignRoutes error:", err.message);
    res.status(500).json({ success: false, message: "Failed to assign routes" });
  }
};

export const getAdminRoutes = async (req, res) => {
  try {
    const admin = await User.findOne({ _id: req.params.id, role: "admin" }).select("routes adminLevel");
    if (!admin) return res.status(404).json({ success: false, message: "Admin not found" });

    res.json({
      success: true,
      data: {
        id: admin._id,
        adminLevel: admin.adminLevel,
        routes: admin.adminLevel === "superadmin" ? ALL_ROUTES : admin.routes || [],
      },
    });
  } catch (err) {
    logger.error("getAdminRoutes error:", err.message);
    res.status(500).json({ success: false, message: "Failed to get admin routes" });
  }
};

export const deleteAdmin = async (req, res) => {
  try {
    const admin = await User.findOne({ _id: req.params.id, role: "admin" });
    if (!admin) return res.status(404).json({ success: false, message: "Admin not found" });

    if (req.user.id === admin._id.toString()) {
      return res.status(400).json({ success: false, message: "Cannot delete yourself" });
    }

    await User.deleteOne({ _id: admin._id });

    logger.info(`Admin deleted: ${admin.email} (${admin._id}) by ${req.user.id}`);

    res.json({ success: true, message: "Admin deleted permanently" });
  } catch (err) {
    logger.error("deleteAdmin error:", err.message);
    res.status(500).json({ success: false, message: "Failed to delete admin" });
  }
};

export { ALL_PERMISSIONS, ALL_ROUTES };
