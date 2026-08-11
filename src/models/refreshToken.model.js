import mongoose from "mongoose";

const RefreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    jti: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    sessionId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    lastUsedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revoked: { type: Boolean, default: false, index: true },
    userAgent: { type: String, default: "" },
    ip: { type: String, default: "" },
  },
  { timestamps: true }
);

RefreshTokenSchema.index({ user: 1, sessionId: 1 });

export default mongoose.model("RefreshToken", RefreshTokenSchema);
