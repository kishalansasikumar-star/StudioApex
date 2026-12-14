import type { DecodedIdToken } from "firebase-admin/auth";

export const runtime = "nodejs";

const actions = ["createBooking", "createEnquiry", "createOrder", "saveContent", "updateRequest"] as const;
const statusCodes: Record<string, number> = {
  "invalid-argument": 400, "permission-denied": 403, "not-found": 404,
  "already-exists": 409, "failed-precondition": 409, "resource-exhausted": 429,
};

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const operationName = actions.find((name) => name === action);
  if (!operationName) return Response.json({ message: "Action not found." }, { status: 404 });

  let data: unknown;
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return Response.json({ message: "Send a JSON request." }, { status: 415 });
    }
    const body = await request.text();
    if (body.length > 32_768) return Response.json({ message: "Request is too large." }, { status: 413 });
    data = JSON.parse(body);
  } catch {
    return Response.json({ message: "Invalid request data." }, { status: 400 });
  }

  if (process.env.VERCEL && !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return Response.json({ message: "The studio server requires Firebase credentials." }, { status: 503 });
  }

  try {
    const [{ getStudioAdminApp }, { getAuth }, { getFirestore }, operations] = await Promise.all([
      import("../../../../lib/server/firebase-admin"),
      import("firebase-admin/auth"),
      import("firebase-admin/firestore"),
      import("../../../../lib/server/studio-operations"),
    ]);
    const app = getStudioAdminApp();
    if (process.env.STUDIO_APEX_ENFORCE_APP_CHECK === "true") {
      try {
        const { getAppCheck } = await import("firebase-admin/app-check");
        const appCheck = await getAppCheck(app).verifyToken(request.headers.get("x-firebase-appcheck") ?? "");
        if (appCheck.appId !== "1:1083854573609:web:dd13d3227921b6d0de8c38") throw new Error();
      } catch {
        return Response.json({ message: "Could not verify this site session." }, { status: 403 });
      }
    }
    let token: DecodedIdToken | undefined;
    const authorization = request.headers.get("authorization");
    if (authorization) {
      try {
        if (!authorization.startsWith("Bearer ")) throw new Error();
        token = await getAuth(app).verifyIdToken(authorization.slice(7));
      } catch {
        return Response.json({ message: "Sign in again and retry." }, { status: 401 });
      }
    }
    const ip = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : "local";
    try {
      const result = await operations[operationName](getFirestore(app), {
        data, ip, auth: token ? { uid: token.uid, token } : undefined,
      });
      return Response.json(result ?? {});
    } catch (error) {
      if (error instanceof operations.RequestError) {
        return Response.json({ message: error.message }, { status: statusCodes[error.code] ?? 400 });
      }
      throw error;
    }
  } catch (error) {
    console.error("Studio API operation failed", action, error instanceof Error ? error.name : "unknown");
    return Response.json({ message: "The studio service is unavailable. Please try again later." }, { status: 503 });
  }
}
