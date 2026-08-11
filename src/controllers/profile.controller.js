import User from "../models/user.model.js";
import logger from "../utils/logger.js";
import path from "path";
import fs from "fs";
import paths from "../utils/paths.js";
import cloudinary from "../config/cloudinary.js";

const projectRoot = paths.getProjectRoot();

const isCloudinaryUrl = (url) =>
  typeof url === "string" && url.includes("res.cloudinary.com");

function extractPublicId(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/");
    const idx = parts.indexOf("upload");
    if (idx === -1) return null;
    let rest = parts.slice(idx + 1).join("/");
    rest = rest.replace(/^v\d+\//, "");
    rest = rest.replace(/\.(jpg|jpeg|png|webp|gif|bmp|svg|tiff|heic)$/i, "");
    return rest || null;
  } catch {
    return null;
  }
}

function removeLocalFile(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    logger.warn(`Failed to remove old avatar file: ${filePath}`, err.message);
  }
}

async function removeCloudinaryFile(publicId) {
  try {
    if (!publicId) return;
    await cloudinary.uploader.destroy(publicId);
  } catch (err) {
    logger.warn(`Failed to delete cloudinary avatar: ${publicId}`, err.message);
  }
}

async function removeOldAvatar(user) {
  if (!user.avatar) return;
  if (user.avatar.startsWith("/uploads/avatars/")) {
    removeLocalFile(path.join(projectRoot, user.avatar));
  } else if (isCloudinaryUrl(user.avatar)) {
    await removeCloudinaryFile(extractPublicId(user.avatar));
  }
}

export const uploadAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No image file provided" });
    }

    const userId = req.user.id;
    const user = await User.findById(userId);
    if (!user) {
      await removeCloudinaryFile(req.file.filename);
      return res.status(404).json({ success: false, message: "User not found" });
    }

    await removeOldAvatar(user);

    const avatarUrl = req.file.path;
    user.avatar = avatarUrl;
    await user.save();

    logger.info(`Avatar updated for user ${user.email}: ${avatarUrl}`);

    res.json({
      success: true,
      message: "Avatar updated successfully",
      data: { avatar: avatarUrl },
    });
  } catch (err) {
    if (req.file) await removeCloudinaryFile(req.file.filename);
    logger.error("uploadAvatar error:", err.message);
    res.status(500).json({ success: false, message: "Failed to upload avatar" });
  }
};

export const deleteAvatar = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    await removeOldAvatar(user);

    user.avatar = null;
    await user.save();

    logger.info(`Avatar removed for user ${user.email}`);

    res.json({
      success: true,
      message: "Avatar removed successfully",
      data: { avatar: null },
    });
  } catch (err) {
    logger.error("deleteAvatar error:", err.message);
    res.status(500).json({ success: false, message: "Failed to remove avatar" });
  }
};
