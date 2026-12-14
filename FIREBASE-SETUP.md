# Studio APEX Firebase setup

The site uses Firebase Authentication and the default Firestore database in the existing project `studioapex-37735`. Verified customers can save their own profile directly through Firestore. Bookings, enquiries, orders and admin changes go through the site's Next.js API. Public catalogue images can use hosted HTTPS URLs.

## Local setup

1. Use Node.js 22 and run `npm ci`.
2. Copy `.env.example` to `.env.local` if needed. Get the existing web API key with `firebase apps:sdkconfig WEB 1:1083854573609:web:dd13d3227921b6d0de8c38 --project studioapex-37735`.
3. Run `npm run dev` and open `http://localhost:3000`.

## Vercel and Firestore

Add the Firebase web configuration as Production variables on Vercel. Set `FIREBASE_SERVICE_ACCOUNT_JSON` as a Vercel **Secret** for the server API, using a service account authorised to access Firestore in the existing project. Keep this variable server-side. Local development can instead use Application Default Credentials.

Deploy the repository rules with `firebase deploy --only firestore:rules --project studioapex-37735`. Redeploy Vercel after changing its environment variables.

## First admin

Register at `/account` using the email for the first admin and follow the Firebase verification link. An operator with Firebase Authentication administrator access can grant the role using `node scripts/set-admin.cjs admin@example.com` with authorised Application Default Credentials. Sign out and sign in at `/admin` to refresh the claim.

## App Check

To use App Check, register the existing web app with reCAPTCHA Enterprise and supply `NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY` before building. After confirming that valid tokens reach the site, set `STUDIO_APEX_ENFORCE_APP_CHECK=true` for the API. Firebase Console controls enforcement for Firestore.

## Emulator tests

Start the Authentication and Firestore emulators with `firebase emulators:start --only auth,firestore --project studioapex-37735`. In a second terminal set the following values and launch the local test site.

```powershell
$env:NEXT_PUBLIC_FIREBASE_EMULATORS = "true"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
npm run dev -- --hostname 127.0.0.1 --port 3015
```

Run `node scripts/verify-firebase.cjs` from a third terminal. Use an emulator-only development session for the test.
