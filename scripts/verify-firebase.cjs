const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const { initializeApp } = require("firebase/app");
const { getAuth, connectAuthEmulator, signInWithEmailAndPassword } = require("firebase/auth");
const { doc, getDoc, setDoc, getFirestore, connectFirestoreEmulator } = require("firebase/firestore");
const { connectStorageEmulator, getStorage, ref, uploadBytes } = require("firebase/storage");
const { getFunctions, connectFunctionsEmulator, httpsCallable } = require("firebase/functions");
const serverRequire = createRequire(resolve(__dirname, "../functions/package.json"));
const { initializeApp: initializeAdmin } = serverRequire("firebase-admin/app");
const { getAuth: adminAuth } = serverRequire("firebase-admin/auth");

const projectId = "studioapex-37735";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
const app = initializeApp({ projectId, apiKey: "emulator-only", storageBucket: "studioapex-37735.firebasestorage.app" });
const admin = initializeAdmin({ projectId });
const auth = getAuth(app);
const db = getFirestore(app);
const functions = getFunctions(app);
const storage = getStorage(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
connectFirestoreEmulator(db, "127.0.0.1", 8080);
connectFunctionsEmulator(functions, "127.0.0.1", 5001);
connectStorageEmulator(storage, "127.0.0.1", 9199);
const call = async (name, data) => (await httpsCallable(functions, name)(data)).data;

async function run() {
  const runId = randomUUID();
  const identity = { name: "Emulator test", phone: "0700000000", email: `${runId}@example.test` };
  const password = randomUUID();
  const user = await adminAuth(admin).createUser({ email: identity.email, password, emailVerified: true });
  const service = `service-${runId}`;
  const product = `product-${runId}`;
  const catalogue = { category: "Emulator", description: "", available: true, published: true };
  const serviceInput = { ...catalogue, collection: "services", id: service, name: "Test service", durationMinutes: 60 };
  const unsigned = { code: "functions/permission-denied" };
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
  await assert.rejects(call("createBooking", { ...request, time: "10:30" }), { code: "functions/already-exists" });
  await call("createEnquiry", { ...identity, message: "Local emulator enquiry" });

  await signInWithEmailAndPassword(auth, identity.email, password);
  await call("updateRequest", { collection: "bookings", id: guest.id, status: "Cancelled", notes: "" });
  await adminAuth(admin).setCustomUserClaims(user.uid, { role: "customer" });
  await auth.currentUser.getIdToken(true);
  await assert.rejects(call("saveContent", serviceInput), unsigned);
  const mine = await call("createBooking", { ...request, time: "10:30" });
  assert.equal((await getDoc(doc(db, "bookings", mine.id))).get("status"), "Pending");
  await assert.rejects(setDoc(doc(db, "bookings", mine.id), { status: "Confirmed" }), { code: "permission-denied" });

  const file = ref(storage, `customer-uploads/${user.uid}/${runId}`);
  const tinyPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS2sAAAAASUVORK5CYII=", "base64");
  await uploadBytes(file, tinyPng, { contentType: "image/png" });
  await assert.rejects(uploadBytes(ref(storage, `customer-uploads/other/${runId}`), tinyPng, { contentType: "image/png" }),
    { code: "storage/unauthorized" });
  const orderInput = { ...identity, address: "Emulator-only address", details: "", items: [{ id: product, quantity: 2 }] };
  const order = await call("createOrder", { ...orderInput, referenceFile: runId });
  assert.equal((await getDoc(doc(db, "orders", order.id))).get("totalMinor"), 24000);
  await assert.rejects(call("createOrder", orderInput), { code: "functions/failed-precondition" });
  console.log("Firebase emulator smoke checks passed.");
}

run().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
