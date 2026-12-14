const { getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { z } = require("zod");
const { createHash } = require("node:crypto");

if (!getApps().length) initializeApp({
  projectId: "studioapex-37735",
  storageBucket: "studioapex-37735.firebasestorage.app",
});
const db = getFirestore();
const callableOptions = { enforceAppCheck: process.env.STUDIO_APEX_ENFORCE_APP_CHECK === "true" };
const stamp = () => FieldValue.serverTimestamp();
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const contact = {
  name: z.string().trim().min(2).max(100),
  email: z.email().max(254),
  phone: z.string().trim().min(7).max(30),
};
const description = z.string().trim().max(2000);
const status = z.enum(["Pending", "Confirmed", "In Progress", "Completed", "Cancelled"]);

function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpsError("invalid-argument", "Check the submitted fields.");
  return result.data;
}

function requireVerified(request) {
  if (!request.auth?.token.email_verified) {
    throw new HttpsError("permission-denied", "Sign in with a verified email address.");
  }
  return request.auth.uid;
}

function requireAdmin(request) {
  const uid = requireVerified(request);
  if (request.auth.token.role !== "admin") {
    throw new HttpsError("permission-denied", "Admin access required.");
  }
  return uid;
}

async function checkRate(transaction, request, action) {
  const source = request.rawRequest.ip || "unknown";
  const hour = Math.floor(Date.now() / 3_600_000);
  const hash = createHash("sha256").update(`${action}:${source}:${hour}`).digest("hex");
  const ref = db.collection("submission_limits").doc(hash);
  const snapshot = await transaction.get(ref);
  const count = snapshot.data()?.count ?? 0;
  if (count >= 15) throw new HttpsError("resource-exhausted", "Please try again later.");
  return () => transaction.set(ref, { count: count + 1, expiresAt: new Date((hour + 2) * 3_600_000) });
}

exports.createBooking = onCall(callableOptions, async (request) => {
  const form = validate(z.strictObject({
    ...contact,
    serviceId: id,
    date: z.iso.date(),
    time: z.iso.time({ precision: -1 }),
    details: description,
  }), request.data);
  const startsAt = new Date(`${form.date}T${form.time}:00+05:30`);
  if (!(startsAt.getTime() > Date.now())) {
    throw new HttpsError("invalid-argument", "Pick a future date and time in Sri Lanka.");
  }
  if (startsAt.getMinutes() % 15 !== 0) {
    throw new HttpsError("invalid-argument", "Choose a time on a 15-minute boundary.");
  }
  const service = db.collection("services").doc(form.serviceId);
  const booking = db.collection("bookings").doc();
  await db.runTransaction(async (transaction) => {
    const consume = await checkRate(transaction, request, "booking");
    const serviceData = await transaction.get(service);
    if (serviceData.data()?.published !== true || serviceData.data()?.available !== true) {
      throw new HttpsError("failed-precondition", "This service is currently unavailable.");
    }
    const duration = serviceData.get("durationMinutes");
    if (!Number.isInteger(duration) || duration < 15 || duration > 480 || duration % 15 !== 0) {
      throw new HttpsError("failed-precondition", "The studio has to configure the duration for this service.");
    }
    const slotLength = 15 * 60_000;
    const firstSlot = startsAt.getTime() / slotLength;
    const slots = Array.from({ length: duration / 15 }, (_, index) =>
      db.collection("booking_slots").doc(String(firstSlot + index)),
    );
    const occupied = await transaction.getAll(...slots);
    if (occupied.some((snapshot) => snapshot.exists)) {
      throw new HttpsError("already-exists", "The studio is already reserved during this time.");
    }
    consume();
    slots.forEach((slot) => transaction.create(slot, { bookingId: booking.id }));
    transaction.create(booking, {
      ...form, serviceName: serviceData.get("name"), startsAt,
      endsAt: new Date(startsAt.getTime() + duration * 60_000), slotIds: slots.map((slot) => slot.id),
      status: "Pending", uid: request.auth?.uid ?? null, createdAt: stamp(), updatedAt: stamp(),
    });
  });
  return { id: booking.id };
});

exports.createEnquiry = onCall(callableOptions, async (request) => {
  const form = validate(z.strictObject({ ...contact, message: description.min(5) }), request.data);
  const enquiry = db.collection("enquiries").doc();
  await db.runTransaction(async (transaction) => {
    const consume = await checkRate(transaction, request, "enquiry");
    consume();
    transaction.create(enquiry, { ...form, uid: request.auth?.uid ?? null, createdAt: stamp() });
  });
  return { id: enquiry.id };
});

exports.saveProfile = onCall(callableOptions, async (request) => {
  const uid = requireVerified(request);
  const profile = validate(z.strictObject({ name: contact.name, phone: contact.phone }), request.data);
  const ref = db.collection("users").doc(uid);
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(ref);
    transaction.set(ref, {
      ...profile, email: request.auth.token.email, updatedAt: stamp(),
      ...(existing.exists ? {} : { createdAt: stamp() }),
    }, { merge: true });
  });
});

exports.createOrder = onCall(callableOptions, async (request) => {
  const uid = requireVerified(request);
  const form = validate(z.strictObject({
    ...contact,
    address: description.min(10),
    details: description,
    referenceFile: id.optional(),
    items: z.array(z.strictObject({ id, quantity: z.number().int().min(1).max(99) })).min(1).max(30),
  }), request.data);
  if (new Set(form.items.map((item) => item.id)).size !== form.items.length) {
    throw new HttpsError("invalid-argument", "Combine quantities for each product.");
  }
  if (form.referenceFile) {
    const [exists] = await getStorage().bucket().file(`customer-uploads/${uid}/${form.referenceFile}`).exists();
    if (!exists) throw new HttpsError("invalid-argument", "The reference image could not be found.");
  }
  const refs = form.items.map((item) => db.collection("products").doc(item.id));
  const order = db.collection("orders").doc();
  await db.runTransaction(async (transaction) => {
    const consume = await checkRate(transaction, request, "order");
    const products = await transaction.getAll(...refs);
    const items = products.map((snapshot, index) => {
      const product = snapshot.data();
      const requested = form.items[index];
      if (!product?.published || !product?.available || !Number.isSafeInteger(product.stock) ||
          product.stock < requested.quantity || !Number.isSafeInteger(product.priceMinor) ||
          product.priceMinor < 0 || product.priceMinor > 1000000000) {
        throw new HttpsError("failed-precondition", "An item is unavailable at the requested quantity.");
      }
      return { ...requested, name: product.name, unitPriceMinor: product.priceMinor };
    });
    consume();
    items.forEach((item, index) => transaction.update(refs[index], {
      stock: FieldValue.increment(-item.quantity), updatedAt: stamp(),
    }));
    transaction.create(order, {
      ...form, items, uid, currency: "LKR", status: "Pending",
      totalMinor: items.reduce((total, item) => total + item.quantity * item.unitPriceMinor, 0),
      createdAt: stamp(), updatedAt: stamp(),
    });
  });
  return { id: order.id };
});

const transitions = {
  Pending: ["Confirmed", "Cancelled"],
  Confirmed: ["In Progress", "Cancelled"],
  "In Progress": ["Completed", "Cancelled"],
  Completed: [],
  Cancelled: [],
};

exports.saveContent = onCall(callableOptions, async (request) => {
  const adminId = requireAdmin(request);
  const media = z.url().max(1200).refine((value) => {
    const url = new URL(value);
    const validOrigin = url.origin === "https://firebasestorage.googleapis.com" ||
      (process.env.FUNCTIONS_EMULATOR === "true" && url.origin === "http://127.0.0.1:9199");
    return validOrigin && url.pathname.startsWith("/v0/b/studioapex-37735.firebasestorage.app/o/");
  });
  const input = validate(z.discriminatedUnion("collection", [
    ...["services", "products", "gallery"].map((collection) => z.strictObject({
      id: id.optional(), collection: z.literal(collection),
      name: contact.name, description, category: z.string().trim().max(80),
      published: z.boolean(), available: z.boolean(), image: media.optional(),
      ...(collection === "products" ? {
        priceMinor: z.number().int().min(0).max(1000000000),
        stock: z.number().int().min(0).max(1000000),
      } : {}),
      ...(collection === "services" ? {
        durationMinutes: z.number().int().min(15).max(480).multipleOf(15),
      } : {}),
    })),
    z.strictObject({
      collection: z.literal("website_settings"), hero: contact.name, tagline: description,
      about: description, founder: contact.name, phone: contact.phone, email: contact.email,
      location: contact.name,
    }),
  ]), request.data);
  const { collection, id: docId, ...data } = input;
  const docs = db.collection(collection);
  const ref = collection === "website_settings" ? docs.doc("public") : docId ? docs.doc(docId) : docs.doc();
  await db.runTransaction(async (transaction) => {
    const previous = await transaction.get(ref);
    transaction.set(ref, {
      ...data, ...(collection === "website_settings" ? { published: true } : {}),
      updatedAt: stamp(), ...(previous.exists ? {} : { createdAt: stamp() }),
    }, { merge: true });
    transaction.set(db.collection("activity_logs").doc(), {
      adminId, collection, contentId: ref.id, action: "Saved content", createdAt: stamp(),
    });
  });
  return { id: ref.id };
});

exports.updateRequest = onCall(callableOptions, async (request) => {
  const adminId = requireAdmin(request);
  const input = validate(z.strictObject({
    collection: z.enum(["bookings", "orders"]), id, status, notes: description,
  }), request.data);
  const ref = db.collection(input.collection).doc(input.id);
  await db.runTransaction(async (transaction) => {
    const previous = (await transaction.get(ref)).data();
    if (!previous) throw new HttpsError("not-found", "Request not found.");
    const changing = previous.status !== input.status;
    if (changing && !transitions[previous.status]?.includes(input.status)) {
      throw new HttpsError("failed-precondition", "That status change is unavailable.");
    }
    if (changing && input.status === "Cancelled") {
      if (input.collection === "bookings") {
        const slotIds = previous.slotIds ?? (previous.slotId ? [previous.slotId] : []);
        slotIds.forEach((slotId) => transaction.delete(db.collection("booking_slots").doc(slotId)));
      } else {
        const products = await transaction.getAll(...previous.items.map((item) => db.collection("products").doc(item.id)));
        products.forEach((product, index) => {
          if (product.exists) transaction.update(product.ref, {
            stock: FieldValue.increment(previous.items[index].quantity), updatedAt: stamp(),
          });
        });
      }
    }
    transaction.update(ref, { status: input.status, updatedAt: stamp() });
    transaction.set(db.collection("activity_logs").doc(), {
      adminId, requestId: ref.id, collection: input.collection, status: input.status,
      notes: input.notes, createdAt: stamp(),
    });
    if (changing && previous.uid) {
      transaction.set(db.collection("notifications").doc(), {
        uid: previous.uid, requestId: ref.id, collection: input.collection, status: input.status, createdAt: stamp(),
      });
    }
  });
});
