# ElectroFix v2 — Interview preparation

This is a newly developed teaching implementation aligned with the supplied ICIDCA 2025 paper. The paper and certificate support the publication/presentation claim; this code is not the original conference artifact. Run and understand the revised application before discussing personal development contributions.

## 60-second explanation

"ElectroFix is a MERN platform for electrical fault reporting, electrician booking and e-commerce. The platform has customer, electrician and administrator roles. Electricians submit applications; administrators review fictional credentials and approve or reject profiles. Only approved profiles appear in the customer directory. Customers request a service, and the assigned electrician updates progress through a controlled state machine. Authenticated Server-Sent Events notify the relevant users, and the client retrieves the latest status history from MongoDB. After a booking is complete, its owner can leave one rating and review. The store calculates prices on the server and supports optional Razorpay test checkout. Authentication uses HttpOnly JWT cookies and optional Firebase Google Sign-In."

Adapt the explanation to the features you personally tested. Do not describe demo credential approval as external identity validation.

## Technical interview questions

### 1. Why MERN?
JavaScript is used across the presentation and backend layers. React handles UI components, Express exposes REST APIs, Node.js handles I/O-bound requests, and MongoDB stores document-oriented data.

### 2. Explain user login and role-based authorization.
The API validates credentials, compares bcrypt password hashes and issues an expiring signed JWT in an HttpOnly cookie. Authentication middleware verifies the token and loads the current user from MongoDB. Role middleware checks actual stored roles. Only customer/electrician registration is allowed; the admin is created through a private local seed command.

### 3. How does verification work?
The electrician's own application contains fictional qualification details, service area, specialty and fee. Its state is Pending. The admin-only endpoint updates the exact pending version to Verified or Rejected; stale updates fail. Rejected applications can be corrected and resubmitted. Public queries filter Verified profiles and exclude private references. Real-world identity verification and license validation are outside the demo's scope.

### 4. How does real-time service tracking work?
A browser EventSource opens an authenticated SSE connection. The server maintains active connections per user. When the assigned electrician advances a booking, the backend persists the new status and history, then emits a lightweight event only to the customer and assigned electrician. The browser re-fetches authorized API data, rather than receives personal addresses or entire booking records over events. Heartbeats keep the connection active. Reconnection triggers a refresh.

### 5. Why SSE instead of WebSockets?
Only server-to-browser notifications are needed; client commands already use REST. SSE provides a native browser API, event framing and reconnect behavior using ordinary HTTP. For bidirectional low-latency messaging, WebSockets might be appropriate. For multiple backend instances, add Redis or another shared pub/sub mechanism.

### 6. How do you prevent invalid transitions and race conditions?
The server defines allowed role-specific transitions. It checks the record owner or assigned provider, then updates MongoDB conditionally on the previous status in the same operation as appending a timestamped history entry. An update loses the race if another request has changed the original status. Terminal states cannot reopen.

### 7. How do you prevent false or duplicate reviews?
Only the authenticated customer who owns a Completed booking may review it. Validation requires a whole-number 1–5 rating and nonempty feedback. A unique index on bookingId enforces one review even under concurrent submissions. The directory aggregates the average and count of reviews on the provider's ID.

### 8. How do you prevent another user reading private data?
The backend derives identity from the verified session. Customer queries filter by userId; electrician booking queries filter by providerUserId; administrative review APIs require the admin role. Public profile/review responses whitelist public fields. Neither the reviewer's email nor private credential reference appears there.

### 9. What is the difference between Firebase and JWT?
Firebase handles Google identity sign-in. The browser submits a signed Firebase ID token, and Firebase Admin verifies it. The local backend issues its own JWT session, keeping the authorization model consistent for both password and Google login. The server retains role information in its own database.

### 10. How does payment security work?
Server-side catalog data determines the amount, ignoring prices supplied by the browser. The API creates a Razorpay order in paise, validates HMAC over the known order ID and payment ID, and fetches the provider payment to verify order, amount, currency and captured state. Only test credentials are accepted. Production would need webhooks, reconciliation, idempotency and real payment policies.

### 11. Describe MongoDB design and indexes.
Users, electrician profiles, fault reports, bookings, reviews and orders are distinct collections. Booking history is embedded to keep status and history updates atomic. Unique indexes prevent duplicate emails, one application per electrician and one review per booking. Compound indexes support customer/provider histories and public directory reviews.

### 12. How did you test it?
Unit tests cover pricing, validation, permitted states and event isolation. An integration test uses a temporary MongoDB database to exercise authentication, prevention of unauthorized role access, rejection/resubmission/approval, booking progress, targeted SSE notifications, review uniqueness and original store/fault flows. Optional external integrations need test credentials and their own live tests.

### 13. What would you improve for production?
Secure credential storage and real vetting, revocation and re-verification, scheduling, review moderation, payment webhooks, monitoring, distributed event fan-out, stronger session controls and end-to-end browser testing. These are future enhancements rather than completed features.

## Suggested resume wording after personal testing

**ElectroFix — Smart Electrical Fault Management Platform | IEEE ICIDCA 2025 (Co-author)**

- Developed a MERN application for fault reporting, role-based electrician onboarding, service booking and e-commerce.
- Implemented JWT authentication, protected REST APIs, MongoDB-backed service-state tracking and Server-Sent Events for live updates.
- Added a completed-booking review system with unique review constraints and aggregate ratings; integrated optional Firebase Google Sign-In and Razorpay test-mode checkout.

Only include features you actually understand and have personally tested. Clearly distinguish your individual implementation contribution from the co-authored publication.

## Practice

1. Run the three-account demo using the setup guide.
2. Explain the role checks in server/src/index.js and service-routes.js.
3. Demonstrate a rejected application, then resubmit and approve.
4. Keep two browser windows open and show the customer status updating live.
5. Complete the booking, submit a review and verify the directory rating.
6. Explain why skipping from Requested to Completed is blocked.
7. Explain why the review's unique booking index is needed even when the form disappears.
