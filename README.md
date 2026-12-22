# ElectroFix
**Smart Electrical Fault Management Platform — MERN Stack**

ElectroFix is an academic full-stack web application that connects electrical fault reporting, electrician service booking, and an electrical products store.

## IEEE Research Publication
**ElectroFix: A MERN Platform for Smart Electrical Fault Management**  
Co-authored by K. Sunil Kumar and colleagues. Published in the proceedings of ICIDCA 2025 (IEEE) and presented at the conference in Coimbatore, India, 6–8 October 2025.

[View the original presentation certificate (PDF)](docs/IEEE_ICIDCA_2025_Presentation_Certificate.pdf)

[<img src="docs/IEEE_ICIDCA_2025_Presentation_Certificate.png" alt="K. Sunil Kumar's ICIDCA 2025 Certificate of Presentation for ElectroFix" width="560">](docs/IEEE_ICIDCA_2025_Presentation_Certificate.pdf)

## Key Features
- Customer, electrician, and admin dashboards with role-based access.
- Electrical fault reporting and service booking.
- Admin review of fictional electrician credentials, live booking progress, ratings and reviews.
- Product catalog, shopping cart, order history, and Razorpay test-mode checkout.
- JWT authentication, optional Google Sign-In, and MongoDB persistence.

## Technology Stack
React · Node.js · Express.js · MongoDB · JWT · Server-Sent Events · Firebase (optional) · Razorpay (test mode)

## Run Locally
Requires Node.js 20+ and MongoDB running locally. From the project root, install dependencies and configure the server:

```powershell
npm.cmd install
Copy-Item server/.env.example server/.env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Paste the generated JWT secret into `server/.env`, then run:

```powershell
npm.cmd run dev
```

Open [localhost:5173](http://localhost:5173).

- [Detailed setup, admin account, and optional integrations](docs/SETUP_GUIDE.md)
- [Test results](TEST_RESULTS.md)

## Payment Demo
Configure Razorpay **test** keys privately in `server/.env`. A manual test checkout was reported successful in the local development environment. No real money is processed.

> Academic demonstration only. No emergency response, real credential verification, actual dispatch, shipment, or live payments. Use fictional data. Never commit secrets.
