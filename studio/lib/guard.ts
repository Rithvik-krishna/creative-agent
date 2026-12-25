const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_MAX_REQUESTS = 30;

const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkPasscode(req: Request): Response | null {
  const requiredPasscode = process.env.APP_PASSCODE?.trim();
  if (!requiredPasscode) return null;
  const provided = req.headers.get("x-app-passcode")?.trim();
  if (provided !== requiredPasscode) {
    return Response.json(
      { error: "Invalid or missing passcode." },
      { status: 401 }
    );
  }
  return null;
}

export function checkRequestGuard(
  req: Request,
  options: { rateLimit?: boolean } = { rateLimit: true }
): Response | null {
  const passcodeErr = checkPasscode(req);
  if (passcodeErr) return passcodeErr;

  if (options.rateLimit === false) return null;

  const maxRequests = Number(process.env.RATE_LIMIT_MAX || DEFAULT_MAX_REQUESTS);
  if (Number.isFinite(maxRequests) && maxRequests > 0) {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "local";
    const now = Date.now();
    const entry = buckets.get(ip);
    if (!entry || now >= entry.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    } else if (entry.count >= maxRequests) {
      return Response.json(
        { error: "Rate limit exceeded. Please wait a few minutes and try again." },
        { status: 429 }
      );
    } else {
      entry.count += 1;
    }
  }

  return null;
}
