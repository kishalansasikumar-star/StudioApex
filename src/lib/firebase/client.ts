"use client";

import { getApp, getApps, initializeApp } from "firebase/app";
import type { Analytics } from "firebase/analytics";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from "firebase/app-check";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

if (!config.apiKey || config.projectId !== "studioapex-37735" ||
    config.appId !== "1:1083854573609:web:dd13d3227921b6d0de8c38") {
  throw new Error("Configure the registered Studio APEX web app in .env.local.");
}

const hasDefaultApp = getApps().some((candidate) => candidate.name === "[DEFAULT]");
if (!hasDefaultApp && getApps().length) {
  throw new Error("The Studio APEX Firebase app must be the default app.");
}

export const app = hasDefaultApp ? getApp() : initializeApp(config);

if (app.options.projectId !== config.projectId || app.options.appId !== config.appId ||
    app.options.apiKey !== config.apiKey ||
    app.options.authDomain !== config.authDomain) {
  throw new Error("The default Firebase app is configured for a different registration.");
}

const emulated = process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "true";
const connectedApps = globalThis as typeof globalThis & {
  studioApexEmulatorApps?: WeakSet<object>;
  studioApexAppCheckApps?: WeakMap<object, AppCheck>;
};
const siteKey = process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY;
if (typeof window !== "undefined" && !emulated && siteKey) {
  const connected = connectedApps.studioApexAppCheckApps ??= new WeakMap();
  if (!connected.has(app)) {
    connected.set(app, initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true,
    }));
  }
}

export const auth = getAuth(app);
export const db = getFirestore(app);
export const appCheck = connectedApps.studioApexAppCheckApps?.get(app);

if (emulated) {
  const connected = connectedApps.studioApexEmulatorApps ??= new WeakSet();
  if (!connected.has(app)) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099");
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    connected.add(app);
  }
}

async function initializeAnalytics(): Promise<Analytics | null> {
  if (typeof window === "undefined" || !config.measurementId || emulated) return null;

  try {
    const { getAnalytics, isSupported } = await import("firebase/analytics");
    return (await isSupported()) ? getAnalytics(app) : null;
  } catch {
    return null;
  }
}

export const analytics = initializeAnalytics();
