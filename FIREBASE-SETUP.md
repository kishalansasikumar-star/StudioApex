# Studio APEX Firebase setup

The app uses Firebase project `studioapex-37735` and its existing web registration.

1. Use Node.js 22. Run `npm ci` and `npm --prefix functions ci`.
2. Use the supplied `.env.local`. For another checkout, copy `.env.example` to `.env.local` and retrieve the web API key with `firebase apps:sdkconfig WEB 1:1083854573609:web:dd13d3227921b6d0de8c38 --project studioapex-37735`.
3. Run `npm run dev` and open `http://localhost:3000`. The admin interface is at `/admin`.

## Current project status

| Service | Read-only check |
| --- | --- |
| Authentication | Email sign-in is enabled. |
| Firestore | The default Standard Native database exists. Repository rules were released to it. |
| Storage | The Firebase Storage API is enabled. Provisioning the default bucket requires Blaze. |
| Functions | The Cloud Functions API is enabled. Deploying the callables requires Blaze. |
| Analytics | The web registration contains the expected measurement ID. |

With Blaze active, provision `studioapex-37735.firebasestorage.app` as the default Firebase Storage bucket and deploy Storage rules and Functions.

```powershell
firebase deploy --only storage,functions --project studioapex-37735
```

Register at `/account` using the email address for the first admin, then open the Firebase verification email and follow its link. An operator with Firebase Authentication administrator access can grant the role. For self-service from a trusted terminal, run `node functions/set-admin.js admin@example.com` using Application Default Credentials that can manage Firebase Authentication users in this project. Sign out, then sign in at `/admin` to refresh the role claim. Keep Admin SDK credentials server-side and outside this repository.

Configure bucket CORS for the site origin to support browser downloads of private customer references. The catalogue stays empty until the studio publishes its real services, products and portfolio. The admin sets each service duration. The booking calendar reserves the studio in 15-minute increments in Sri Lanka time.

## App Check

For production App Check, register the existing web app with reCAPTCHA Enterprise and set `NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY` before building the site. Once valid tokens are observed, set `STUDIO_APEX_ENFORCE_APP_CHECK=true` in the Functions environment and deploy the callables. Firebase Console controls enforcement for Firestore and Storage.

## Local emulator verification

Start the Authentication, Firestore, Functions and Storage emulators with `firebase emulators:start --only auth,firestore,functions,storage --project studioapex-37735`. Add `NEXT_PUBLIC_FIREBASE_EMULATORS=true` to `.env.local` before starting the development server. The development flag routes all four clients to localhost and disables Analytics for that session.

With the emulators running, run `node scripts/verify-firebase.cjs` to exercise access rules, overlapping bookings, order totals, stock and reference uploads. The script uses temporary records on local emulator ports.
