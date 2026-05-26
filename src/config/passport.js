import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import User from "../models/user.model.js";
import logger from "../utils/logger.js";

export function configurePassport() {
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    passport.use(
      new GoogleStrategy(
        {
          clientID: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          callbackURL: process.env.GOOGLE_CALLBACK_URL || "/api/auth/google/callback",
          scope: ["profile", "email"],
        },
        async (accessToken, refreshToken, profile, done) => {
          try {
            const email = profile.emails?.[0]?.value;
            if (!email) {
              return done(new Error("No email returned from Google"), null);
            }

            let user = await User.findOne({ email });

            if (user) {
              if (!user.oauth?.googleId) {
                user.oauth = { ...user.oauth, googleId: profile.id };
                user.authMethod = "google";
                user.verified = true;
                user.avatar = user.avatar || profile.photos?.[0]?.value;
                await user.save();
              }
            } else {
              user = await User.create({
                name: profile.displayName,
                email,
                authMethod: "google",
                oauth: { googleId: profile.id },
                verified: true,
                verifiedAt: new Date(),
                status: "active",
                role: "user",
                avatar: profile.photos?.[0]?.value,
              });
            }

            return done(null, user);
          } catch (error) {
            logger.error("Google OAuth error:", error);
            return done(error, null);
          }
        }
      )
    );

    logger.info("Google OAuth2 strategy configured");
  } else {
    logger.warn("Google OAuth not configured — set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET");
  }

  passport.serializeUser((user, done) => {
    done(null, user.id);
  });

  passport.deserializeUser(async (id, done) => {
    try {
      const user = await User.findById(id);
      done(null, user);
    } catch (error) {
      done(error, null);
    }
  });

  return passport;
}

export default configurePassport;
