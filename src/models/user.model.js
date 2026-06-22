import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [50, "Name must be at most 50 characters"],
      index: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please provide a valid email address",
      ],
      index: true,
    },
    password: {
      type: String,
      minlength: [8, "Password must be at least 8 characters"],
      select: false,
    },
    authMethod: {
      type: String,
      enum: ["otp", "password", "google", "facebook"],
      default: "otp",
    },
    oauth: {
      googleId: { type: String, sparse: true, index: true },
      facebookId: { type: String, sparse: true, index: true },
    },
    avatar: { type: String, default: null },
    phone: {
      type: String,
      default: null,
    },
    gender: {
      type: String,
      enum: ["male", "female", "other", null],
      default: null,
    },
    dateOfBirth: {
      type: Date,
      default: null,
    },
    role: {
      type: String,
      enum: {
        values: ["admin", "user"],
        message: "Role must be admin or user",
      },
      required: true,
      default: "user",
      index: true,
    },
    adminLevel: {
      type: String,
      enum: {
        values: ["superadmin", "manager", "support"],
        message: "Admin level must be superadmin, manager, or support",
      },
      default: "superadmin",
    },
    permissions: {
      type: [String],
      default: undefined,
    },
    verified: {
      type: Boolean,
      default: false,
      index: true,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    lastOTPAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: ["active", "inactive", "suspended", "pending"],
        message: "Status must be active, inactive, suspended, or pending",
      },
      default: "active",
      index: true,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: null,
    },
    routes: {
      type: [String],
      default: undefined,
    },
    otpAttempts: {
      type: Number,
      default: 0,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
    },
    lockoutUntil: {
      type: Date,
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    lastLoginIP: {
      type: String,
      default: null,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "users",
  }
);

UserSchema.index({ email: 1, status: 1 });
UserSchema.index({ createdAt: -1 });

UserSchema.pre("save", async function () {
  if (this.isModified("password") && this.password) {
    this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
  }
  if (this.isModified("verified") && this.verified) {
    this.verifiedAt = new Date();
    this.otpAttempts = 0;
  }
});

UserSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

UserSchema.methods.isLocked = function () {
  return this.lockoutUntil && this.lockoutUntil > new Date();
};

UserSchema.methods.incrementLoginAttempts = async function () {
  this.failedLoginAttempts += 1;
  if (this.failedLoginAttempts >= 5) {
    this.lockoutUntil = new Date(Date.now() + 15 * 60 * 1000);
  }
  await this.save();
};

UserSchema.methods.resetLoginAttempts = async function () {
  this.failedLoginAttempts = 0;
  this.lockoutUntil = null;
  await this.save();
};

UserSchema.post("save", function (error, doc, next) {
  if (error.name === "MongoServerError" && error.code === 11000) {
    next(new Error("Email already exists"));
  } else {
    next(error);
  }
});

const User = mongoose.model("User", UserSchema);

export default User;
