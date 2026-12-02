import pino from "pino";
import { env } from "../config/env";

export const logger = pino({
  level: env.NODE_ENV === "production" ? "info" : "debug",
  // Never write secrets to logs.
  // Top level and one level down (Day 17), e.g. { body: { password } } or { user: { token } }.
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "*.headers.authorization",
    "*.headers.cookie",
    "password",
    "refreshToken",
    "accessToken",
    "token",
    "totpCode",
    "resetUrl",
    "*.password",
    "*.refreshToken",
    "*.accessToken",
    "*.token",
    "*.totpCode",
    "*.resetUrl",
  ],
});
