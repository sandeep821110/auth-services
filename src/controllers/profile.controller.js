import User from "../models/user.model.js";
import logger from "../utils/logger.js";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const avatarsDir = path.resolve(__dirname, "../../uploads/avatars");

export const uploadAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No image file provided" });
    }

    const userId = req.user.id;
    const user = await User.findById(userId);
    if (!user) {
      removeFile(req.file.path);
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (user.avatar && user.avatar.startsWith("/uploads/avatars/")) {
      const oldPath = path.resolve(__dirname, "../..", user.avatar);
      removeFile(oldPath);
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    user.avatar = avatarUrl;
    await user.save();

    logger.info(`Avatar updated for user ${user.email}: ${avatarUrl}`);

    res.json({
      success: true,
      message: "Avatar updated successfully",
      data: { avatar: avatarUrl },
    });
  } catch (err) {
    if (req.file) removeFile(req.file.path);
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

    if (user.avatar && user.avatar.startsWith("/uploads/avatars/")) {
      const filePath = path.resolve(__dirname, "../..", user.avatar);
      removeFile(filePath);
    }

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

function removeFile(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    logger.warn(`Failed to remove old avatar file: ${filePath}`, err.message);
  }
}
