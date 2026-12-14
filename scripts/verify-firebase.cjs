const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { initializeApp } = require("firebase/app");
const { getAuth, connectAuthEmulator, signInWithEmailAndPassword } = require("firebase/auth");
const { doc, getDoc, setDoc, serverTimestamp, getFirestore, connectFirestoreEmulator } = require("firebase/firestore");
const { initializeApp: initializeAdmin } = require("firebase-admin/app");
const { getAuth: adminAuth } = require("firebase-admin/auth");

const projectId = "studioapex-37735";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
const app = initializeApp({ projectId, apiKey: "emulator-only" });
const admin = initializeAdmin({ projectId });
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
connectFirestoreEmulator(db, "127.0.0.1", 8080);
async function call(action, data) {
  const headers = { "Content-Type": "application/json" };
  if (auth.currentUser) headers.Authorization = "Bearer " + await auth.currentUser.getIdToken();
  const response = await fetch("http://127.0.0.1:3015/api/studio/" + action, {
    method: "POST", headers, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.message), { status: response.status });
  return result;
}

async function run() {
  const runId = randomUUID();
  const identity = { name: "Emulator test", phone: "0700000000", email: `${runId}@example.test` };
  const password = randomUUID();
  const user = await adminAuth(admin).createUser({ email: identity.email, password, emailVerified: true });
  const service = `service-${runId}`;
  const product = `product-${runId}`;
  const catalogue = { category: "Emulator", description: "", available: true, published: true };
  const serviceInput = { ...catalogue, collection: "services", id: service, name: "Test service", durationMinutes: 60 };
  const unsigned = { status: 403 };
  await assert.rejects(call("saveContent", serviceInput), unsigned);

  await adminAuth(admin).setCustomUserClaims(user.uid, { role: "admin" });
  await signInWithEmailAndPassword(auth, identity.email, password);
  await call("saveContent", serviceInput);
  await call("saveContent", { ...catalogue, collection: "products", id: product, name: "Test gift", stock: 2, priceMinor: 12000 });

  await auth.signOut();
  assert.equal((await getDoc(doc(db, "services", service))).get("name"), "Test service");
  const date = new Date(Date.now() + 86_400_000 * (10 + parseInt(runId.slice(0, 3), 16))).toISOString().slice(0, 10);
  const request = { ...identity, serviceId: service, date, time: "10:00", details: "" };
  const guest = await call("createBooking", request);
  await assert.rejects(getDoc(doc(db, "bookings", guest.id)), { code: "permission-denied" });
  await assert.rejects(call("createBooking", { ...request, time: "10:30" }), { status: 409 });
  await call("createEnquiry", { ...identity, message: "Local emulator enquiry" });

  await signInWithEmailAndPassword(auth, identity.email, password);
  await call("updateRequest", { collection: "bookings", id: guest.id, status: "Cancelled", notes: "" });
  await adminAuth(admin).setCustomUserClaims(user.uid, { role: "customer" });
  await auth.currentUser.getIdToken(true);
  await assert.rejects(call("saveContent", serviceInput), unsigned);
  const mine = await call("createBooking", { ...request, time: "10:30" });
  assert.equal((await getDoc(doc(db, "bookings", mine.id))).get("status"), "Pending");
  await assert.rejects(setDoc(doc(db, "bookings", mine.id), { status: "Confirmed" }), { code: "permission-denied" });

  const profile = doc(db, "users", user.uid);
  await setDoc(profile, { ...identity, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  assert.equal((await getDoc(profile)).get("email"), identity.email);
  await assert.rejects(setDoc(profile, { role: "admin", updatedAt: serverTimestamp() }, { merge: true }), { code: "permission-denied" });
  await assert.rejects(setDoc(doc(db, "users", "another-user"), {
    ...identity, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }), { code: "permission-denied" });
  const orderInput = { ...identity, address: "Emulator-only address", details: "", items: [{ id: product, quantity: 2 }] };
  const order = await call("createOrder", orderInput);
  assert.equal((await getDoc(doc(db, "orders", order.id))).get("totalMinor"), 24000);
  await assert.rejects(call("createOrder", orderInput), { status: 409 });
  console.log("Firebase emulator smoke checks passed.");
}

run().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
