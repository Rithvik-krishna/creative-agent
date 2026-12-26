import { NextResponse, type NextRequest } from "next/server";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function proxy(req: NextRequest) {
  const expectedUser = process.env.APP_USER?.trim();
  const expectedPass = process.env.APP_PASSWORD?.trim();

  if (!expectedUser || !expectedPass) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse(
        "Access denied: APP_USER and APP_PASSWORD must be configured in production.",
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Basic ")) {
    try {
      const decoded = atob(auth.slice(6).trim());
      const sep = decoded.indexOf(":");
      if (sep !== -1) {
        const user = decoded.slice(0, sep);
        const pass = decoded.slice(sep + 1);
        if (safeEqual(user, expectedUser) && safeEqual(pass, expectedPass)) {
          return NextResponse.next();
        }
      }
    } catch {
      // Malformed base64 falls through to 401.
    }
  }

  return new NextResponse("Authentication required.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Creative Agent Studio", charset="UTF-8"',
    },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
