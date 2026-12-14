import "server-only";

import { applicationDefault, cert, getApp, getApps, initializeApp } from "firebase-admin/app";

export function getStudioAdminApp() {
  const appName = "studio-apex-server";
  if (getApps().some((app) => app.name === appName)) return getApp(appName);

  const projectId = "studioapex-37735";
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const account = raw ? JSON.parse(raw) : undefined;
  if (account && account.project_id !== projectId) {
    throw new Error("The server credential belongs to a different Firebase project.");
  }
  return initializeApp({
    projectId,
    credential: account ? cert(account) : applicationDefault(),
  }, appName);
}
