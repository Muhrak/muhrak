import { Router, type Response } from "express";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  googleCallbackQuerySchema,
  googleStartQuerySchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  sessionSideSchema,
  signOutEverywhereSchema,
  updateProfileSchema,
  verifyEmailCodeSchema,
  type AuthResponse,
  type ChangePasswordInput,
  type UpdateProfileInput,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResendVerificationInput,
  type ResetPasswordInput,
  type SessionSideInput,
  type VerifyEmailCodeInput,
  addressInputSchema,
  addressParamsSchema,
  phoneCheckCodeSchema,
  phoneSendCodeSchema,
  type PhoneCheckCodeInput,
  type PhoneCheckCodeResponse,
  type PhoneSendCodeInput,
  type PhoneSendCodeResponse,
  type AddressInput,
  type AddressListResponse,
  type AddressResponse,
} from "../../schemas";
import { forbidden, unauthorized } from "../../shared/errors";
import { validateBody, validateParams } from "../../shared/http";
import { logger } from "../../shared/logger";
import { clientIp, limitByIp, limitByUser, type Limit } from "../../shared/rate-limit";
import { env } from "../../config/env";
import { clearRefreshCookie, readCookie, readRefreshCookie, requireSideOrigin, requireTrustedOrigin, setRefreshCookie } from "./auth.cookies";
import { requireAuth, requireRole } from "./auth.middleware";
import * as authService from "./auth.service";
import { checkPhoneCode, sendPhoneCode } from "./phone-verification.service";
import { finishGoogleSignIn, GOOGLE_FLOW_TTL_MS, GoogleSignInError, startGoogleSignIn } from "./google.service";

/**
 * Routes layer: HTTP only. Read the request, call the service, send the
 * response. No business rules and no database access here.
 *
 * Express 5 forwards errors thrown in async handlers to the error handler,
 * so there is no try/catch in these handlers.
 *
 * Security: every endpoint is rate limited per IP; endpoints that set or use
 * the session cookie require one of our own origins (CSRF); the refresh
 * token is only ever in an httpOnly cookie, never in a body.
 */
export const authRouter = Router();

const MINUTE = 60_000;
const LIMITS = {
  login: { name: "login:ip", max: 20, windowMs: 15 * MINUTE },
  register: { name: "register:ip", max: 10, windowMs: 60 * MINUTE },
  refresh: { name: "refresh:ip", max: 120, windowMs: 15 * MINUTE },
  logout: { name: "logout:ip", max: 60, windowMs: 15 * MINUTE },
  forgotPassword: { name: "forgot:ip", max: 5, windowMs: 15 * MINUTE },
  resetPassword: { name: "reset:ip", max: 10, windowMs: 15 * MINUTE },
  verifyEmail: { name: "verify:ip", max: 20, windowMs: 15 * MINUTE },
  resendVerification: { name: "resend-verify:ip", max: 5, windowMs: 15 * MINUTE },
  me: { name: "me:ip", max: 300, windowMs: 15 * MINUTE },
  account: { name: "account:ip", max: 60, windowMs: 15 * MINUTE },
  accountUser: { name: "account:user", max: 30, windowMs: 15 * MINUTE },
  google: { name: "google:ip", max: 30, windowMs: 15 * MINUTE },
} satisfies Record<string, Limit>;

/** Put the refresh token in its cookie and send the rest. */
function sendSession(res: Response, session: authService.IssuedSession, status = 200) {
  setRefreshCookie(res, session.user.role, session.refreshToken, session.refreshExpiresAt);
  const body: AuthResponse = { user: session.user, accessToken: session.accessToken };
  res.status(status).json(body);
}

authRouter.post(
  "/register",
  limitByIp(LIMITS.register),
  requireTrustedOrigin,
  validateBody(registerSchema),
  requireSideOrigin,
  async (req, res) => {
    // 202 with no body, the same for a new or an existing email; answered
    // before the work so the response time reveals nothing either. The new
    // account cannot sign in until its email is verified.
    res.status(202).end();
    authService.register(req.body as RegisterInput).catch((err: unknown) => logger.error({ err }, "Sign-up failed"));
  },
);

/**
 * Enter the 6-digit code from the verification email. A right code verifies
 * the email and signs in (sets the session cookie, so: our origins only).
 */
authRouter.post(
  "/verify-email",
  limitByIp(LIMITS.verifyEmail),
  requireTrustedOrigin,
  validateBody(verifyEmailCodeSchema),
  requireSideOrigin,
  async (req, res) => {
    sendSession(res, await authService.verifyEmailCode(req.body as VerifyEmailCodeInput));
  },
);

/** Always 202 with no body: the response must not reveal whether the email has an account. */
authRouter.post(
  "/resend-verification",
  limitByIp(LIMITS.resendVerification),
  validateBody(resendVerificationSchema),
  async (req, res) => {
    res.status(202).end();
    authService
      .resendVerificationEmail((req.body as ResendVerificationInput).email)
      .catch((err: unknown) => logger.error({ err }, "Resend verification failed"));
  },
);

authRouter.post("/login", limitByIp(LIMITS.login), requireTrustedOrigin, validateBody(loginSchema), requireSideOrigin, async (req, res) => {
  try {
    sendSession(res, await authService.login(req.body as LoginInput, clientIp(req)));
  } catch (error) {
    // Security log: who failed, from where (the full proxy chain, to spot spoofed IPs).
    logger.info(
      { ip: clientIp(req), forwardedFor: req.headers["x-forwarded-for"], status: (error as { status?: number }).status },
      "Login refused",
    );
    throw error;
  }
});

authRouter.post(
  "/refresh",
  limitByIp(LIMITS.refresh),
  requireTrustedOrigin,
  validateBody(sessionSideSchema),
  requireSideOrigin,
  async (req, res) => {
    const { role } = req.body as SessionSideInput;
    const token = readRefreshCookie(req, role);
    if (!token) throw unauthorized("Not signed in");
    try {
      sendSession(res, await authService.refresh(token, role));
    } catch (error) {
      clearRefreshCookie(res, role);
      throw error;
    }
  },
);

authRouter.post(
  "/logout",
  limitByIp(LIMITS.logout),
  requireTrustedOrigin,
  validateBody(sessionSideSchema),
  requireSideOrigin,
  async (req, res) => {
    const { role } = req.body as SessionSideInput;
    const token = readRefreshCookie(req, role);
    if (token) await authService.logout(token);
    clearRefreshCookie(res, role);
    res.status(204).end();
  },
);

/** Always 202 with no body: the response must not reveal whether the email has an account. */
authRouter.post(
  "/forgot-password",
  limitByIp(LIMITS.forgotPassword),
  validateBody(forgotPasswordSchema),
  async (req, res) => {
    const { email } = req.body as ForgotPasswordInput;
    // Answer first, then do the work: the response time must not reveal
    // whether the email has an account.
    res.status(202).end();
    authService.requestPasswordReset(email).catch((err: unknown) => logger.error({ err }, "Password reset request failed"));
  },
);

authRouter.post(
  "/reset-password",
  limitByIp(LIMITS.resetPassword),
  validateBody(resetPasswordSchema),
  async (req, res) => {
    await authService.resetPassword(req.body as ResetPasswordInput);
    res.status(204).end();
  },
);

authRouter.get("/me", limitByIp(LIMITS.me), requireAuth, async (req, res) => {
  if (!req.auth) {
    throw unauthorized();
  }
  const user = await authService.getCurrentUser(req.auth.userId);
  res.json({ user });
});

// ---------------------------------------------------------------- account settings (buyer and seller)

/** Change the name. The email cannot be changed here. */
authRouter.patch(
  "/account/profile",
  limitByIp(LIMITS.account),
  requireTrustedOrigin,
  requireAuth,
  requireRole("buyer", "seller"),
  limitByUser(LIMITS.accountUser),
  validateBody(updateProfileSchema),
  async (req, res) => {
    const user = await authService.updateProfile(req.auth!.userId, req.auth!.role, req.body as UpdateProfileInput);
    res.json({ user });
  },
);

/**
 * Change the password (current one required). Every session is signed out
 * and this device gets a new one, so it answers like login and sets the
 * side's cookie (our origins only). `role` must be the token's side.
 */
authRouter.post(
  "/account/password",
  limitByIp(LIMITS.account),
  requireTrustedOrigin,
  requireAuth,
  requireRole("buyer", "seller"),
  limitByUser(LIMITS.accountUser),
  validateBody(changePasswordSchema),
  requireSideOrigin,
  async (req, res) => {
    sendSession(res, await authService.changePassword(req.auth!.userId, req.auth!.role, req.body as ChangePasswordInput));
  },
);

/** Sign out of every device, this one too: all refresh tokens revoked, this side's cookie cleared. */
authRouter.post(
  "/account/sign-out-everywhere",
  limitByIp(LIMITS.account),
  requireTrustedOrigin,
  requireAuth,
  requireRole("buyer", "seller"),
  limitByUser(LIMITS.accountUser),
  validateBody(signOutEverywhereSchema),
  requireSideOrigin,
  async (req, res) => {
    const { role } = req.body as SessionSideInput;
    if (role !== req.auth!.role) throw forbidden();
    await authService.signOutEverywhere(req.auth!.userId, req.auth!.role);
    clearRefreshCookie(res, role);
    res.status(204).end();
  },
);

/**
 * The buyer's delivery addresses (Account page, 10 Dec 2026): up to 3, Oman.
 * Buyers only, their own rows; writes need our origin and are rate-limited.
 */
const addressWrite = [limitByIp(LIMITS.account), requireTrustedOrigin, requireAuth, requireRole("buyer"), limitByUser(LIMITS.accountUser)];

authRouter.get("/account/addresses", limitByIp(LIMITS.me), requireAuth, requireRole("buyer"), async (req, res) => {
  const body: AddressListResponse = await authService.listAddresses(req.auth!.userId, req.auth!.role);
  res.json(body);
});

authRouter.post("/account/addresses", ...addressWrite, validateBody(addressInputSchema), async (req, res) => {
  const body: AddressResponse = { address: await authService.createAddress(req.auth!.userId, req.auth!.role, req.body as AddressInput) };
  res.status(201).json(body);
});

authRouter.put("/account/addresses/:id", ...addressWrite, validateParams(addressParamsSchema), validateBody(addressInputSchema), async (req, res) => {
  const { id } = req.params as { id: string };
  const body: AddressResponse = { address: await authService.updateAddress(req.auth!.userId, req.auth!.role, id, req.body as AddressInput) };
  res.json(body);
});

authRouter.post("/account/addresses/:id/default", ...addressWrite, validateParams(addressParamsSchema), async (req, res) => {
  const { id } = req.params as { id: string };
  const body: AddressResponse = { address: await authService.setDefaultAddress(req.auth!.userId, req.auth!.role, id) };
  res.json(body);
});

authRouter.delete("/account/addresses/:id", ...addressWrite, validateParams(addressParamsSchema), async (req, res) => {
  const { id } = req.params as { id: string };
  await authService.deleteAddress(req.auth!.userId, req.auth!.role, id);
  res.status(204).end();
});

/**
 * Mobile verification by SMS code (10 Dec 2026): send a code to a number,
 * then check it. Buyers only; our origin only; limited per IP and per buyer
 * here, and per number, per buyer per day and per month in the service.
 */
authRouter.post(
  "/account/phone/send-code",
  limitByIp({ name: "phone-send:ip", max: 20, windowMs: 60 * MINUTE }),
  requireTrustedOrigin,
  requireAuth,
  requireRole("buyer"),
  limitByUser({ name: "phone-send:user", max: 8, windowMs: 15 * MINUTE }),
  validateBody(phoneSendCodeSchema),
  async (req, res) => {
    const { phone } = req.body as PhoneSendCodeInput;
    const body: PhoneSendCodeResponse = await sendPhoneCode(req.auth!.userId, req.auth!.role, phone);
    res.json(body);
  },
);

authRouter.post(
  "/account/phone/check-code",
  limitByIp({ name: "phone-check:ip", max: 60, windowMs: 15 * MINUTE }),
  requireTrustedOrigin,
  requireAuth,
  requireRole("buyer"),
  limitByUser({ name: "phone-check:user", max: 20, windowMs: 15 * MINUTE }),
  validateBody(phoneCheckCodeSchema),
  async (req, res) => {
    const { phone, code } = req.body as PhoneCheckCodeInput;
    await checkPhoneCode(req.auth!.userId, req.auth!.role, phone, code);
    const body: PhoneCheckCodeResponse = { phone, verified: true };
    res.json(body);
  },
);

// ---------------------------------------------------------------- Continue with Google (buyers, 3 Dec 2026)

/**
 * Browser navigations, not fetches: both answer with a redirect. The flow
 * cookie is SameSite=Lax because Google sends the browser back with a
 * top-level GET from its own site (Strict would not be sent). It holds
 * nothing that grants access by itself, lives 10 minutes, and is cleared
 * on the way back. See google.service.ts.
 */
const GOOGLE_FLOW_COOKIE = "muhrak_google_flow";
const googleCookieOptions = { httpOnly: true, secure: true, sameSite: "lax" as const, path: `${env.AUTH_COOKIE_PATH}/google` };
const BUYER_LOGIN_URL = `${env.WEB_APP_URL}/buyer/login`;

function noStore(res: Response) {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
}

authRouter.get("/google/start", limitByIp(LIMITS.google), (req, res) => {
  noStore(res);
  const query = googleStartQuerySchema.safeParse(req.query);
  try {
    const { url, flowCookie } = startGoogleSignIn(query.success ? query.data.next : undefined);
    res.cookie(GOOGLE_FLOW_COOKIE, flowCookie, { ...googleCookieOptions, maxAge: GOOGLE_FLOW_TTL_MS });
    res.redirect(302, url);
  } catch (error) {
    if (!(error instanceof GoogleSignInError)) throw error;
    res.redirect(302, `${BUYER_LOGIN_URL}?google_error=${error.code}`);
  }
});

authRouter.get("/google/callback", limitByIp(LIMITS.google), async (req, res) => {
  noStore(res);
  const flowCookie = readCookie(req, GOOGLE_FLOW_COOKIE);
  res.clearCookie(GOOGLE_FLOW_COOKIE, googleCookieOptions);
  const query = googleCallbackQuerySchema.safeParse(req.query);
  try {
    if (!query.success) throw new GoogleSignInError("expired", "Google callback query is not valid");
    const { session, next } = await finishGoogleSignIn({ ...query.data, flowCookie });
    setRefreshCookie(res, "buyer", session.refreshToken, session.refreshExpiresAt);
    res.redirect(302, `${BUYER_LOGIN_URL}?google=done${next ? `&next=${encodeURIComponent(next)}` : ""}`);
  } catch (error) {
    const code = error instanceof GoogleSignInError ? error.code : "failed";
    if (error instanceof GoogleSignInError) {
      logger.info({ ip: clientIp(req), code, reason: error.message }, "Google sign-in refused");
    } else {
      logger.error({ err: error }, "Google sign-in failed");
    }
    res.redirect(302, `${BUYER_LOGIN_URL}?google_error=${code}`);
  }
});
