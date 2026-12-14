const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

async function setAdmin() {
  const email = process.argv[2];
  if (!email || process.argv.length !== 3) throw new Error("Supply one existing Firebase account email.");
  const projectId = "studioapex-37735";
  const options = process.env.FIREBASE_AUTH_EMULATOR_HOST
    ? { projectId }
    : { projectId, credential: applicationDefault() };
  const auth = getAuth(initializeApp(options));
  const user = await auth.getUserByEmail(email);
  if (!user.emailVerified || user.disabled) throw new Error("The account must be active and email-verified.");
  await auth.setCustomUserClaims(user.uid, { ...user.customClaims, role: "admin" });
  console.log("Admin access granted. Sign in again to refresh the token.");
}

setAdmin().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
