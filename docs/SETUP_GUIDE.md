# ElectroFix v2 — Smart Electrical Fault Management Platform

An original MERN learning-project implementation inspired by the features described in the resume: fault reporting, electrician booking, account authentication and an electrical products store. It is not the original code of any IEEE paper, and does not establish that the author of a resume previously built or published this implementation.

## Features

- Email/password authentication with bcrypt and HttpOnly JWT cookies; optional Firebase Google sign-in for customers.
- Customer, electrician and administrator roles; only customers/electricians can self-register. Admins are created via a local seed command.
- Create, view and cancel personal electrical fault reports.
- Electricians submit a demo verification application (profile, specialty, service fee, experience and fictional credential reference). Admins approve/reject pending applications with feedback; rejected applicants can reapply. The public directory only includes approved profiles and never exposes credential references.
- Service booking and live tracking: the assigned electrician accepts or declines a request, then advances it through On the way, In progress and Completed. Customers see the timestamped history via authenticated Server-Sent Events (SSE) and can cancel before work begins.
- Ratings and reviews: only the customer who owns a completed booking can submit one review per booking. Public directory shows average rating and review count; private owner identifiers are not displayed.
- Product catalog, cart, unpaid demo orders, purchase history and optional Razorpay test checkout with backend-derived prices and verified captured payments.
- MongoDB persistence, input validation, scoped queries, role checks, indexes and responsive dashboards.

**Demo only:** the verification feature records an admin's approval of fictional applications; it does not establish real professional credentials or verify identity with a third party. Status tracking is service-stage progress, not GPS tracking. No actual dispatch, delivery, emergency monitoring or live payment processing. Do not enter real addresses, license numbers, documents or personal details into this learning app.

## Stack

React · Vite · Node.js · Express · Mongoose · MongoDB · JWT · bcrypt · Server-Sent Events · Firebase (optional) · Razorpay (optional)

## 1. Prerequisites

- Node.js 20 or later (with npm).
- MongoDB Community Edition running locally, Docker Desktop, or a MongoDB Atlas database.
- VS Code (recommended) and a terminal.

If using Docker, start the included development MongoDB container from the extracted project folder:

```bash
docker compose up -d
```

If using Atlas, substitute your own connection string in `server/.env`. Never commit the URI or its credentials to Git.

## 2. Installation (Windows PowerShell)

Extract the ZIP, open the **ElectroFix** folder in VS Code, then open Terminal → New Terminal.

```powershell
npm.cmd install
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

On Linux/macOS use `npm` instead of `npm.cmd`, and `cp server/.env.example server/.env` and `cp client/.env.example client/.env` instead of Copy-Item.

Open `server/.env` and paste the generated random value after `JWT_SECRET=`.

```dotenv
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/electrofix_v2
JWT_SECRET=YOUR_GENERATED_RANDOM_SECRET
APP_ORIGIN=http://localhost:5173
COOKIE_SECURE=false
```

Keep the optional fields blank to start without Google or Razorpay credentials. The unpaid demo order flow will still work. For a new install or migration from v1, use a fresh `electrofix_v2` database. The older demo bookings used static electrician IDs; no migration is included.

### Create the local admin

In `server/.env` add your own private demo admin email and a strong password of at least 12 characters:

```dotenv
ADMIN_EMAIL=admin@example.test
ADMIN_PASSWORD=YOUR_OWN_STRONG_PASSWORD
```

With MongoDB running, run:

```powershell
npm.cmd run seed:admin
```

The script creates a bcrypt-hashed admin only if that email is unused; it will not promote or reset an existing account. Remove ADMIN_PASSWORD from the environment file after creation. Never commit this file. Use that email/password to sign into the Admin dashboard.

## 3. Start the project

From the ElectroFix root:

```powershell
npm.cmd run dev
```

Open **http://localhost:5173** (use localhost, not 127.0.0.1 for the browser). API health endpoint: http://localhost:5000/api/health

Both API and frontend start in the same terminal. Press Ctrl+C to stop them. The frontend proxies API requests to port 5000, so the browser uses one origin. If using custom ports, update `client/vite.config.js`, `server/.env` and APP_ORIGIN together.

## 4. Try the full workflow

Use three browser profiles (or a normal window and separate private/profile windows) so each account keeps its own cookie. Use fake information throughout.

1. **Electrician:** create an account selecting Electrician as the account type. Enter a demo business name, service area, specialty, experience, fee and a fictional credential reference such as `DEMO-CERT-001`. Submit the application.
2. **Admin:** sign in with the seeded administrator email/password. Review the demo application and approve it (or reject with feedback, then try resubmitting from the electrician dashboard).
3. **Customer:** register selecting Customer. Browse the verified directory and request a booking with a fictional address and a date. See Requested appear in the booking history.
4. **Electrician:** open Assigned bookings and click Accept booking, Mark on the way, Mark in progress, and Mark completed. In the customer's other browser window, verify that status and timestamped history change without a manual refresh. Try cancelling an early booking or declining another requested booking.
5. **Customer:** submit a 1–5 star rating and feedback after completion. The form disappears after one review. The directory displays the average rating and review count; click Read reviews.
6. Try reporting and cancelling a fault. Add products to the cart and place an unpaid demo order. Sign out/in and verify your data persists.
7. Register a second customer: confirm the first customer's bookings, addresses and orders are not visible.

**Status flow:** Requested → Accepted → On the way → In progress → Completed. An electrician can decline a Requested booking; the owner can cancel a Requested or Accepted booking. Terminal states cannot be reopened. An active service can't be cancelled through the demo UI.

## 5. Optional: Firebase Google Sign-In

1. Create a Firebase project. In Authentication, enable the Google sign-in provider and add localhost to authorized domains if necessary.
2. Register a web app and copy the browser configuration into `client/.env`:

```dotenv
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_APP_ID=...
```

3. In Firebase project settings, generate a service-account key for your development environment. Store it privately outside Git. Set `FIREBASE_PROJECT_ID=your-project` and `GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/private-service-account.json` in `server/.env` (on Windows use a quoted path with forward slashes). Do not put a service-account credential in the Vite environment.
4. Restart the app. The Google button appears when the server is configured. A local-password account using the same email is not automatically linked.

Firebase reference: https://firebase.google.com/docs/auth/web/google-signin
Firebase token verification: https://firebase.google.com/docs/auth/admin/verify-id-tokens

## 6. Optional: Razorpay test checkout

1. Obtain **test-mode** API credentials from your Razorpay dashboard.
2. Set the following only in `server/.env`:

```dotenv
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
```

3. Ensure your Razorpay test account uses automatic payment capture. Restart the project.
4. Add a product, enter a fictional address and choose **Pay with Razorpay test mode**. Follow the test-mode instructions provided by Razorpay. Do not use actual funds.
5. Order history shows Paid only after server-side signature and captured-payment verification. Cancelled/failed checkout may leave a pending order. This example has no webhook or background reconciliation: if a successful payment callback is lost, local order status may remain pending.

Reference: https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/

## Project structure

```text
ElectroFix/
  package.json              # npm workspaces; dev, build and test scripts
  docker-compose.yml       # optional local MongoDB
  server/
    .env.example
    package.json
    src/
      index.js              # routes, authentication, payment integration
      models.js             # Mongoose schemas and indexes
      catalog.js            # fictional catalog and electrician profiles
      domain.js             # validation, pricing and signature checks
      booking-domain.js     # account roles, transitions, application/review rules
      service-routes.js     # verification, booking, reviews and SSE endpoints
      events.js             # targeted live event hub
    scripts/seed-admin.js   # local administrator provisioning
    test/
      domain.test.js        # pricing and auth utility tests
      booking.test.js       # service-domain and live event tests
      service.integration.js # actual API + MongoDB integration test
  client/
    .env.example
    package.json
    vite.config.js
    index.html
    src/
      main.jsx
      App.jsx               # auth, role-specific dashboard and store/fault screens
      ServiceViews.jsx      # verification, tracking and review screens
      ui.jsx                # common UI components
      api.js                # API helper, Firebase and checkout loader
      styles.css
```

## Architecture and database

```text
Customer / Electrician / Admin React dashboards
                  | cookie-authenticated REST + SSE
                  v
Express routes -> authorization + domain rules -> MongoDB
                  |
                  +-- role/user-targeted SSE invalidations
                  +-- optional Firebase and Razorpay test integration
```

SSE pushes a generic update event to eligible connected clients when a booking changes. The UI re-fetches its own authorized records; no booking address or credential reference is transmitted in events. On reconnect the UI fetches current state so missed messages are recovered from MongoDB. Booking transitions use a conditional atomic update of the previous status plus a history append to guard against competing updates. This implementation uses an in-process event registry designed for one Node.js server instance.

| Collection | Main fields | Purpose |
|---|---|---|
| users | name, email, role, passwordHash or firebaseUid | Account identity and authorization |
| electricians | userId, name, service area, fee, private demo reference, verification status, reviewedAt | Provider application and decision |
| faults | userId, category, description, address, status | Personal fault reports |
| bookings | userId, providerUserId, electricianId, date, feePaise, status, history | Service requests and timestamped tracking |
| reviews | unique bookingId, electricianId, userId, first-name alias, rating, comment | Completed-service feedback |
| orders | userId, item snapshot, amountPaise, status, provider IDs | Orders and payment state |

Important indexes: unique email and Firebase UID, unique electrician application per user, verified-profile listing, customer and assigned-provider booking indexes, unique review per booking, electrician review index, user/history indexes, unique payment provider IDs.

## API routes

| Method | URL | Required role / auth |
|---|---|---|
| GET | /api/health, /api/config, /api/products | Public |
| GET | /api/electricians | Public; approved profiles only |
| GET | /api/electricians/:id/reviews | Public; approved profile reviews |
| POST | /api/auth/register, /api/auth/login | Public; no self-registration as admin |
| POST | /api/auth/google | Firebase token, customer login |
| GET | /api/auth/me | Signed-in user |
| POST | /api/auth/logout | Clear session |
| GET, PUT | /api/electrician/profile | Electrician; own profile |
| GET | /api/admin/electricians | Admin |
| PATCH | /api/admin/electricians/:id/decision | Admin; pending version |
| GET | /api/events | Signed-in user, SSE |
| GET, POST | /api/faults | Customer; own reports |
| PATCH | /api/faults/:id/cancel | Customer; own active report |
| GET | /api/bookings | Customer (own) or electrician (assigned) |
| POST | /api/bookings | Customer; approved provider only |
| PATCH | /api/bookings/:id/status | Assigned electrician; valid transition |
| PATCH | /api/bookings/:id/cancel | Booking owner; early states |
| POST | /api/bookings/:id/review | Booking owner; completed and not yet reviewed |
| GET, POST | /api/orders | Customer; own orders |
| POST | /api/orders/:id/verify | Customer; own test payment |

The API requires the configured Origin header and JSON content type on state-changing requests. For curl or Postman testing, include `Origin: http://localhost:5173` and `Content-Type: application/json`; retain the authentication cookie.

## Test and build

```bash
npm test
npm run build
```

Unit tests cover pricing, validation, JWT-related inputs, transition rules, application/review validation and targeted event delivery, without MongoDB.

To run the API integration test against a running local MongoDB server, use an isolated development instance. The test makes a uniquely named temporary database and drops only that database when it completes. On Windows PowerShell:

```powershell
$env:TEST_MONGO_URI = "mongodb://127.0.0.1:27017"
npm run test:integration
```

On Linux/macOS: `TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm run test:integration`.

It creates test accounts, exercises the real HTTP API and MongoDB, checks authorization and private SSE events, tests review uniqueness and validates fault and store regression flows. Without TEST_MONGO_URI the integration test is skipped. The build produces the client in `client/dist`; this is a local development starter, not a production deployment.

## Important next steps for a portfolio-quality project

- Connect professional onboarding to actual vetted verification processes and secure document handling. **Do not collect real credentials in this demo.**
- Add admin revocation/reverification of profiles, moderation of reviews, availability scheduling, report resolution and support processes.
- Connect SSE to a shared pub/sub service such as Redis for multi-instance deployment; add session revocation and robust load testing.
- Move products into the database and implement inventory and fulfillment.
- Add authenticated payment webhooks, idempotency, reconciliation, cancellation/refund processes and retries before live payment use.
- Add production HTTPS, secure cookies, a same-origin reverse proxy, persistent/shared rate limiting, password reset, email verification, monitoring and a secret manager before deploying.
- Only list features on your resume after personally running and understanding them. This is a new implementation aligned to the paper, not the original published code.

See INTERVIEW_GUIDE.md for practice questions and project explanation.
