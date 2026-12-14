"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  createUserWithEmailAndPassword, onIdTokenChanged, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type User,
} from "firebase/auth";
import { collection, doc, getCountFromServer, limit, onSnapshot, query, where, type QueryConstraint } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { getBlob, getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { auth, db, functions, storage } from "../lib/firebase/client";

type Item = {
  id: string; name?: string; category?: string; description?: string; image?: string; published?: boolean;
  available?: boolean; priceMinor?: number; stock?: number; status?: string; email?: string; phone?: string;
  serviceName?: string; date?: string; time?: string; details?: string; address?: string; message?: string;
  hero?: string; tagline?: string; about?: string; founder?: string; location?: string;
  totalMinor?: number; items?: { id: string; name: string; quantity: number }[];
  referenceFile?: string; uid?: string;
  durationMinutes?: number;
};
const business = {
  hero: "Turning Moments Into Memories.",
  tagline: "Creative Photography, Videography & Personalised Gifts.",
  about: "Studio APEX is a creative studio in Veeramunai, Sammanthurai. Its work brings together photography, film and gifts made personal.",
  founder: "Sanuskanth",
  phone: "075 362 9206",
  email: "sanuskanthsanu2000@gmail.com",
  location: "Veeramunai, Sammanthurai, Sri Lanka – 32200",
};
const money = (minor: number) => new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" }).format(minor / 100);
const call = (name: string, data: unknown) => httpsCallable<unknown, { id?: string }>(functions, name)(data);
const read = (fields: FormData, key: string) => String(fields.get(key) ?? "").trim();
const links = [["Home", "/"], ["About", "/about"], ["Services", "/services"], ["Portfolio", "/portfolio"],
  ["Gift Collection", "/gifts"], ["Contact", "/contact"], ["Book Now", "/booking"]];

function useRecords(name: string, access: "public" | "admin" | "owner", uid?: string) {
  const [result, setResult] = useState<{ records: Item[]; message: string }>({ records: [], message: "Loading…" });
  useEffect(() => {
    if (access === "owner" && !uid) return;
    const constraints: QueryConstraint[] = [limit(100)];
    if (access === "public") constraints.push(where("published", "==", true));
    if (access === "owner") constraints.push(where("uid", "==", uid));
    return onSnapshot(query(collection(db, name), ...constraints), (snapshot) => {
      setResult({ records: snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id })), message: snapshot.empty ? "No records yet." : "" });
    }, () => setResult({ records: [], message: "Could not load records from Firebase." }));
  }, [name, access, uid]);
  return result;
}

function Form({ children, submit, action }: {
  children?: ReactNode; submit: string; action: (fields: FormData) => Promise<string>;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try { setMessage(await action(new FormData(event.currentTarget))); }
    catch (error) { setMessage(error instanceof Error ? error.message : "The request could not be completed."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={handle}>{children}<button disabled={busy}>{busy ? "Working…" : submit}</button>
    {message && <p role="status">{message}</p>}</form>;
}

function Field({ label, name, type = "text", value }: { label: string; name: string; type?: string; value?: string | number }) {
  return <label>{label}<input type={type} name={name} defaultValue={value} required /></label>;
}

function ContactFields() {
  return <div className="fields"><Field label="Name" name="name" /><Field label="Email" type="email" name="email" />
    <Field label="Phone" type="tel" name="phone" /></div>;
}

function contactData(fields: FormData) {
  return { name: read(fields, "name"), email: read(fields, "email"), phone: read(fields, "phone") };
}

function imageFile(fields: FormData, key: string) {
  const file = fields.get(key);
  if (!(file instanceof File) || !file.size) return undefined;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error("Select a JPEG, PNG or WebP image up to 10 MB.");
  }
  return file;
}

function Catalog({ name, add, preview = false }: { name: string; add?: (id: string) => void; preview?: boolean }) {
  const { records, message } = useRecords(name, "public");
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState<Item>();
  const categories = [...new Set(records.flatMap((item) => item.category ? [item.category] : []))];
  const visible = preview ? records.slice(0, 3) : records.filter((item) => !filter || item.category === filter);
  return <>
    {!preview && categories.length > 0 && <label>Category<select value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="">All categories</option>{categories.map((category) => <option key={category}>{category}</option>)}
    </select></label>}
    {message && <p role="status">{message}</p>}
    <div className="grid">{visible.map((item) => <article key={item.id}>
      {item.image && <button type="button" className="media" onClick={() => setActive(item)} aria-label={`Preview ${item.name}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.image} alt={item.name ?? ""} loading="lazy" />
      </button>}
      <h3>{item.name}</h3><p>{item.description}</p>
      {item.priceMinor !== undefined && <p>{money(item.priceMinor)}</p>}
      {name === "services" && item.available && <Link href="/booking">Book Now ↗</Link>}
      {add && <button disabled={!item.available || !item.stock} onClick={() => add(item.id)}>
        {item.available && item.stock ? "Add to cart" : "Unavailable"}
      </button>}
    </article>)}</div>
    {active?.image && <dialog open onClick={() => setActive(undefined)} onKeyDown={(event) => {
      if (event.key === "Escape") setActive(undefined);
    }}>
      <button autoFocus onClick={() => setActive(undefined)}>Close</button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={active.image} alt={active.name ?? ""} />
    </dialog>}
  </>;
}

function Booking() {
  const { records, message } = useRecords("services", "public");
  const services = records.filter((item) => item.available);
  if (!services.length) return <p>{message || "No services are currently available to book."}</p>;
  return <Form submit="Request booking" action={async (fields) => {
    const result = await call("createBooking", { ...contactData(fields), serviceId: read(fields, "service"),
      date: read(fields, "date"), time: read(fields, "time"), details: read(fields, "details") });
    return `Booking requested. Reference ${result.data.id}.`;
  }}>
    <label>Service<select name="service">{services.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <div className="fields"><Field label="Preferred date" name="date" type="date" />
      <label>Time in Sri Lanka<input name="time" type="time" step={900} required /></label></div>
    <ContactFields /><label>Event details and instructions<textarea name="details" maxLength={2000} /></label>
  </Form>;
}

function SignIn({ admin }: { admin?: boolean }) {
  const [mode, setMode] = useState("login");
  return <>
    <Form key={mode} submit={mode === "reset" ? "Send reset link" : mode === "register" ? "Create account" : "Sign in"}
      action={async (fields) => {
        const email = read(fields, "email");
        const password = String(fields.get("password") ?? "");
        if (mode === "reset") {
          await sendPasswordResetEmail(auth, email);
          return "If an account exists for this address, a password reset email will arrive shortly.";
        }
        if (mode === "register") {
          const { user } = await createUserWithEmailAndPassword(auth, email, password);
          await sendEmailVerification(user);
          return "Check your inbox for a verification link.";
        }
        await signInWithEmailAndPassword(auth, email, password);
        return "Signed in.";
      }}>
      <Field label="Email" name="email" type="email" />
      {mode !== "reset" && <Field label="Password" name="password" type="password" />}
    </Form>
    <div className="actions">
      {mode !== "login" && <button onClick={() => setMode("login")}>Sign in</button>}
      {!admin && mode === "login" && <button onClick={() => setMode("register")}>Register</button>}
      {mode !== "reset" && <button onClick={() => setMode("reset")}>Forgot password</button>}
    </div>
  </>;
}

function History({ name, uid }: { name: string; uid: string }) {
  const { records, message } = useRecords(name, "owner", uid);
  return <section><h2>{name[0].toUpperCase() + name.slice(1)}</h2><p>{message}</p>
    {records.map((item) => <p key={item.id}>{item.serviceName ?? item.id} · {item.status}</p>)}
  </section>;
}

function Overview() {
  const [stats, setStats] = useState<[string, number][]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let mounted = true;
    const metrics = [
      ["Total bookings", "bookings"], ["Pending bookings", "bookings", "Pending"],
      ["Confirmed bookings", "bookings", "Confirmed"], ["Total orders", "orders"],
      ["Pending orders", "orders", "Pending"], ["Products", "products"], ["Customer profiles", "users"],
    ];
    void Promise.all(metrics.map(async ([label, name, status]): Promise<[string, number]> => {
      const filters = status ? [where("status", "==", status)] : [];
      const result = await getCountFromServer(query(collection(db, name), ...filters));
      return [label, result.data().count];
    })).then((result) => { if (mounted) setStats(result); })
      .catch(() => { if (mounted) setError(true); });
    return () => { mounted = false; };
  }, []);
  if (!stats) return <p role="status">{error ? "Could not load dashboard totals." : "Loading dashboard totals…"}</p>;
  return <div className="grid">{stats.map(([name, count]) => <article key={name}><h3>{name}</h3><p>{count}</p></article>)}</div>;
}

function Account({ user }: { user: User | null }) {
  if (!user) return <SignIn />;
  if (!user.emailVerified) return <><p>Verify your email to update your profile and place orders.</p>
    <Form submit="Send verification email" action={async () => { await sendEmailVerification(user); return "Email sent."; }} />
    <Form submit="Refresh verification" action={async () => {
      await user.reload(); await user.getIdToken(true); return user.emailVerified ? "Verified." : "Verification is pending.";
    }} />
  </>;
  return <Profile key={user.uid} user={user} />;
}

function Profile({ user }: { user: User }) {
  const [profile, setProfile] = useState<Item>();
  useEffect(() => onSnapshot(doc(db, "users", user.uid), (snapshot) => {
    setProfile({ ...snapshot.data(), id: snapshot.id });
  }, () => setProfile(undefined)), [user.uid]);
  return <>
    <p>{user.email}</p>
    <Form submit="Save profile" action={async (fields) => {
      await call("saveProfile", { name: read(fields, "name"), phone: read(fields, "phone") }); return "Profile saved.";
    }} key={profile?.id ?? "loading"}><Field label="Name" name="name" value={profile?.name} />
      <Field label="Phone" name="phone" type="tel" value={profile?.phone} /></Form>
    <History name="bookings" uid={user.uid} /><History name="orders" uid={user.uid} />
  </>;
}

function Admin({ name }: { name: string }) {
  const { records, message } = useRecords(name, "admin");
  const [selectedId, setSelectedId] = useState<string>();
  const selected = records.find((record) => record.id === selectedId);
  const [search, setSearch] = useState("");
  const [progress, setProgress] = useState<number>();
  const catalogue = ["products", "services", "gallery"].includes(name);
  const requests = name === "bookings" || name === "orders";
  const item = name === "website_settings" ? records.find((record) => record.id === "public") : selected;
  return <>
    <p role="status">{message}</p>
    {name !== "website_settings" && <>
      <label>Search<input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <div className="records">{records.filter((record) => JSON.stringify(record).toLowerCase().includes(search.toLowerCase()))
        .map((record) => <button key={record.id} onClick={() => setSelectedId(record.id)}>{record.name ?? record.email ?? record.id}
          {record.status && ` · ${record.status}`}</button>)}</div>
      {catalogue && <button onClick={() => setSelectedId(undefined)}>New item</button>}
    </>}
    {selected && !catalogue && <article>
      <h2>{selected.name ?? selected.id}</h2><p>{selected.email} · {selected.phone}</p>
      <p>{selected.serviceName} {selected.date} {selected.time}</p>
      <p>{selected.address} {selected.details} {selected.message}</p>
      {selected.items?.map((line) => <p key={line.id}>{line.name} × {line.quantity}</p>)}
      {selected.totalMinor !== undefined && <p>{money(selected.totalMinor)}</p>}
      {selected.referenceFile && <Form submit="Download reference image" action={async () => {
        const blob = await getBlob(ref(storage, `customer-uploads/${selected.uid}/${selected.referenceFile}`), 10 * 1024 * 1024);
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url; link.download = "customer-reference"; link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        return "Image downloaded.";
      }} />}
    </article>}
    {requests && selected && <Form key={selected.id} submit="Save status" action={async (fields) => {
      await call("updateRequest", { id: selected.id, collection: name, status: read(fields, "status"), notes: read(fields, "notes") });
      return "Request updated.";
    }}>
      <label>Status<select name="status" defaultValue={selected.status}>
        {["Pending", "Confirmed", "In Progress", "Completed", "Cancelled"].map((status) => <option key={status}>{status}</option>)}
      </select></label><label>Internal notes<textarea name="notes" maxLength={2000} /></label>
    </Form>}
    {catalogue && <Form key={item?.id ?? "new"} submit="Save content" action={async (fields) => {
      const file = imageFile(fields, "image");
      let image: string | undefined;
      if (file) {
        const upload = uploadBytesResumable(ref(storage, `${name}/${crypto.randomUUID()}`), file);
        upload.on("state_changed", (snapshot) => setProgress(Math.round(snapshot.bytesTransferred / snapshot.totalBytes * 100)));
        try { image = await getDownloadURL((await upload).ref); }
        finally { setProgress(undefined); }
      }
      await call("saveContent", {
        collection: name, ...(item ? { id: item.id } : {}), name: read(fields, "name"),
        description: read(fields, "description"), category: read(fields, "category"),
        published: fields.has("published"), available: fields.has("available"),
        ...(image ? { image } : {}),
        ...(name === "products" ? { priceMinor: Math.round(Number(fields.get("price")) * 100), stock: Number(fields.get("stock")) } : {}),
        ...(name === "services" ? { durationMinutes: Number(fields.get("duration")) } : {}),
      });
      return "Content saved.";
    }}>
      <Field label="Name" name="name" value={item?.name} /><label>Description<textarea name="description" defaultValue={item?.description} /></label>
      <Field label="Category" name="category" value={item?.category} />
      {name === "products" && <div className="fields">
        <label>Price in LKR<input required type="number" min="0" step="0.01" name="price" defaultValue={item?.priceMinor === undefined ? undefined : item.priceMinor / 100} /></label>
        <label>Stock<input required type="number" min="0" step="1" name="stock" defaultValue={item?.stock} /></label>
      </div>}
      {name === "services" && <label>Booking duration in minutes
        <input required type="number" name="duration" min="15" max="480" step="15" defaultValue={item?.durationMinutes} />
      </label>}
      <label>Image<input name="image" type="file" accept="image/jpeg,image/png,image/webp" /></label>
      {progress !== undefined && <progress max={100} value={progress} />}
      <label className="check"><input type="checkbox" name="published" defaultChecked={item?.published} /> Published</label>
      <label className="check"><input type="checkbox" name="available" defaultChecked={item?.available} /> Available</label>
    </Form>}
    {name === "website_settings" && <Form key={item?.id ?? "initial"} submit="Save website settings" action={async (fields) => {
      const values = Object.fromEntries(Object.keys(business).map((key) => [key, read(fields, key)]));
      await call("saveContent", { collection: name, ...values });
      return "Website settings saved.";
    }}>
      {Object.entries(business).map(([key, value]) => <Field key={key} name={key} label={key[0].toUpperCase() + key.slice(1)}
        value={item?.[key as keyof typeof business] ?? value} />)}
    </Form>}
  </>;
}

export function Studio({ route }: { route: string }) {
  const [user, setUser] = useState<User | null>();
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminTab, setAdminTab] = useState("overview");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const [cartMessage, setCartMessage] = useState("");
  const [orderMessage, setOrderMessage] = useState("");
  const { records } = useRecords("website_settings", "public");
  const settings = { ...business, ...records.find((record) => record.id === "public") };
  const products = useRecords("products", "public").records;
  useEffect(() => onIdTokenChanged(auth, (current) => {
    setIsAdmin(false);
    setUser(current);
    if (current) void current.getIdTokenResult().then((token) => {
      if (auth.currentUser?.uid === current.uid) setIsAdmin(token.claims.role === "admin" && token.claims.email_verified === true);
    }).catch(() => setIsAdmin(false));
  }), []);
  useEffect(() => {
    try { setCart(JSON.parse(localStorage.getItem("studio-apex-cart") ?? "{}")); }
    catch { setCart({}); }
    setReady(true);
  }, []);
  useEffect(() => { if (ready) localStorage.setItem("studio-apex-cart", JSON.stringify(cart)); }, [cart, ready]);
  const cartCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
  const titles: Record<string, string> = { about: "About the studio", services: "Services", portfolio: "Portfolio",
    gifts: "Gift Collection", contact: "Get in touch", booking: "Book your experience", checkout: "Your cart",
    account: "Your account", admin: "Studio management" };
  function add(id: string) {
    setCart((current) => ({ ...current, [id]: Math.min(99, (current[id] ?? 0) + 1) }));
    setCartMessage("Added to cart.");
  }
  return <>
    <header><Link className="brand" href="/">STUDIO <b>APEX</b></Link><nav aria-label="Main navigation">
      {links.map(([name, href]) => <Link key={href} href={href}>{name}</Link>)}
    </nav><div className="actions"><Link href="/account">Account</Link><Link href="/checkout">Cart ({cartCount})</Link></div></header>
    <main>
      {route === "home" ? <>
        <section className="hero"><h1>{settings.hero}</h1><p>{settings.tagline}</p><div className="actions">
          <Link className="button" href="/services">Explore Our Services</Link><Link href="/booking">Book Your Experience ↗</Link>
        </div></section>
        <section><h2>Services</h2><Catalog name="services" preview /></section>
        <section><h2>Portfolio</h2><Catalog name="gallery" preview /></section>
        <section><h2>Gift Collection</h2><Catalog name="products" preview /><Link href="/gifts">Browse gifts ↗</Link></section>
        <section><h2>The studio</h2><p>{settings.about}</p><Link href="/contact">Get in touch ↗</Link></section>
      </> : <section><h1>{titles[route]}</h1>
        {route === "about" && <><p>{settings.about}</p><h2>Founder</h2><p>{settings.founder}</p></>}
        {route === "services" && <Catalog name="services" />}
        {route === "portfolio" && <Catalog name="gallery" />}
        {route === "gifts" && <><p role="status">{cartMessage}</p><Catalog name="products" add={add} /></>}
        {route === "booking" && <Booking />}
        {route === "contact" && <>
          <p><a href={`tel:${settings.phone.replaceAll(" ", "")}`}>{settings.phone}</a> · <a href={`mailto:${settings.email}`}>{settings.email}</a></p>
          <p><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.location)}`}>{settings.location} ↗</a></p>
          <div className="actions"><a href="https://web.facebook.com/profile.php?id=61556627203335">Facebook</a>
            <a href="https://wa.me/94753629206">WhatsApp</a></div>
          <Form submit="Send enquiry" action={async (fields) => {
            await call("createEnquiry", { ...contactData(fields), message: read(fields, "message") }); return "Enquiry sent.";
          }}><ContactFields /><label>Message<textarea name="message" required minLength={5} maxLength={2000} /></label></Form>
        </>}
        {route === "checkout" && <>
          {orderMessage && <p role="status">{orderMessage}</p>}
          {!cartCount && !orderMessage && <p>Your cart is empty.</p>}
          {Object.entries(cart).map(([id, quantity]) => <div className="cart-row" key={id}>
            <span>{products.find((product) => product.id === id)?.name ?? "Catalogue item"} × {quantity}</span>
            <button aria-label="Decrease quantity" onClick={() => setCart((current) => {
              const next = { ...current }; if (next[id] > 1) next[id]--; else delete next[id]; return next;
            })}>−</button><button aria-label="Increase quantity" onClick={() => add(id)}>+</button>
          </div>)}
          {cartCount > 0 && (user?.emailVerified ? <Form submit="Request order" action={async (fields) => {
            const file = imageFile(fields, "reference");
            const referenceFile = file ? crypto.randomUUID() : undefined;
            if (file && referenceFile) {
              await uploadBytesResumable(ref(storage, `customer-uploads/${user.uid}/${referenceFile}`), file);
            }
            const result = await call("createOrder", {
              ...contactData(fields), address: read(fields, "address"), details: read(fields, "details"),
              items: Object.entries(cart).map(([id, quantity]) => ({ id, quantity })),
              ...(referenceFile ? { referenceFile } : {}),
            });
            setOrderMessage(`Order requested. Reference ${result.data.id}.`);
            setCart({}); return "";
          }}><ContactFields /><label>Delivery address<textarea name="address" required minLength={10} /></label>
            <label>Personalisation instructions<textarea name="details" /></label>
            <label>Reference image (optional)<input type="file" name="reference" accept="image/jpeg,image/png,image/webp" /></label>
          </Form> : <Link href="/account">Sign in with a verified email to order ↗</Link>)}
        </>}
        {route === "account" && (user === undefined ? <p>Checking session…</p> : <Account user={user} />)}
        {route === "admin" && (user === undefined ? <p>Checking session…</p> : !user ? <SignIn admin /> : isAdmin ? <>
          <div className="actions">{["overview", "bookings", "orders", "products", "services", "gallery", "users", "enquiries", "website_settings"].map((tab) =>
            <button key={tab} aria-pressed={tab === adminTab} onClick={() => setAdminTab(tab)}>{tab.replace("_", " ")}</button>)}</div>
          {adminTab === "overview" ? <Overview /> : <Admin key={adminTab} name={adminTab} />}
        </> : <p>This account requires a verified email and the Studio APEX admin role.</p>)}
        {user && ["account", "admin"].includes(route) && <button className="signout" onClick={() => void signOut(auth)}>Sign out</button>}
      </section>}
    </main>
    <footer><Link className="brand" href="/">STUDIO <b>APEX</b></Link><span>{settings.location}</span><Link href="/admin">Admin</Link></footer>
  </>;
}
