import 'dotenv/config';
import express from 'express';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import Razorpay from 'razorpay';
import { User, Fault, Booking, Order, Electrician, Review } from './models.js';
import { products } from './catalog.js';
import { ApiError, requireText, normalizeEmail, validatePassword, buildOrder, verifyPaymentSignature } from './domain.js';

import { registrationRole } from './booking-domain.js';
import { registerServiceRoutes } from './service-routes.js';
import { createEventHub } from './events.js';

const { JWT_SECRET, MONGO_URI, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, FIREBASE_PROJECT_ID } = process.env;
if (!JWT_SECRET || JWT_SECRET.length < 32 || !MONGO_URI) {
  console.error('Set MONGO_URI and JWT_SECRET (at least 32 characters) in server/.env');
  process.exit(1);
}
// Render provides a public HTTPS URL and port. Keep the original local defaults.
const isRender = process.env.RENDER === 'true';
const origin = process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173';
const port = Number(process.env.PORT || 5000);
const cookie = { httpOnly: true, secure: isRender || process.env.COOKIE_SECURE === 'true', sameSite: 'strict', path: '/' };
const firebase = FIREBASE_PROJECT_ID ? initializeApp({ credential: applicationDefault(), projectId: FIREBASE_PROJECT_ID }) : null;
// Only test credentials are accepted by this learning project.
const razorpay = RAZORPAY_KEY_ID?.startsWith('rzp_test_') && RAZORPAY_KEY_SECRET
  ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET }) : null;
const app = express();
app.disable('x-powered-by');
if (isRender) {
  app.set('trust proxy', 1);
  // Serve the React application with an explicit CSP that allows the Razorpay
  // test checkout's HTTPS scripts, frames and network requests.
  const rz = 'https://*.razorpay.com';
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'", rz],
        frameSrc: ["'self'", rz],
        connectSrc: ["'self'", rz],
        imgSrc: ["'self'", 'data:', rz],
        styleSrc: ["'self'", "'unsafe-inline'", rz],
        fontSrc: ["'self'", 'data:', rz]
      }
    },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
  }));
} else {
  app.use(helmet());
}
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));
// Same-origin client via Vite proxy. Reject cross-origin mutation requests.
app.use('/api', (req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (req.get('origin') !== origin) return next(new ApiError(403, 'Request origin not allowed'));
    if (!req.is('application/json')) return next(new ApiError(415, 'Use application/json'));
  }
  next();
});
const authLimit = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const profile = user => ({ id: String(user._id), name: user.name, email: user.email, role: user.role || 'customer' });
function setSession(res, user) {
  const token = jwt.sign({}, JWT_SECRET, { algorithm: 'HS256', subject: String(user._id), expiresIn: '2h', issuer: 'electrofix' });
  res.cookie('ef_session', token, { ...cookie, maxAge: 2 * 60 * 60 * 1000 });
  return res.json(profile(user));
}
const requireUser = wrap(async (req, res, next) => {
  let payload;
  try { payload = jwt.verify(req.cookies.ef_session, JWT_SECRET, { algorithms: ['HS256'], issuer: 'electrofix' }); }
  catch { throw new ApiError(401, 'Please sign in'); }
  const user = await User.findById(payload.sub);
  if (!user) throw new ApiError(401, 'Please sign in');
  req.user = user;
  req.sessionExpiresAt = payload.exp * 1000;
  next();
});
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/api/config', (req, res) => res.json({ googleEnabled: Boolean(firebase), razorpayEnabled: Boolean(razorpay) }));
const requireRole = (...roles) => (req, res, next) => roles.includes(req.user.role || 'customer')
  ? next() : next(new ApiError(403, 'This account does not have permission'));
const customer = requireRole('customer');
registerServiceRoutes(app, { wrap, requireUser, requireRole, hub: createEventHub() });
app.get('/api/products', (req, res) => res.json(products));

app.post('/api/auth/register', authLimit, wrap(async (req, res) => {
  const name = requireText(req.body.name, 'Name', 2, 80);
  const email = normalizeEmail(req.body.email);
  const password = validatePassword(req.body.password);
  const user = await User.create({ name, email, role: registrationRole(req.body.role), passwordHash: await bcrypt.hash(password, 12) });
  return setSession(res, user);
}));
app.post('/api/auth/login', authLimit, wrap(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = validatePassword(req.body.password);
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) throw new ApiError(401, 'Invalid email or password');
  return setSession(res, user);
}));
app.post('/api/auth/google', authLimit, wrap(async (req, res) => {
  if (!firebase) throw new ApiError(503, 'Google sign-in is not configured');
  const token = requireText(req.body.idToken, 'ID token', 20, 12000);
  let decoded;
  try { decoded = await getAuth(firebase).verifyIdToken(token, true); }
  catch { throw new ApiError(401, 'Google sign-in token could not be verified'); }
  if (!decoded.email_verified || decoded.firebase?.sign_in_provider !== 'google.com') throw new ApiError(401, 'Use a verified Google account');
  const email = normalizeEmail(decoded.email);
  let user = await User.findOne({ firebaseUid: decoded.uid });
  if (!user) {
    if (await User.exists({ email })) throw new ApiError(409, 'This email uses another sign-in method');
    user = await User.create({ name: String(decoded.name || email.split('@')[0]).slice(0, 80), email, firebaseUid: decoded.uid, role: 'customer' });
  }
  return setSession(res, user);
}));
app.get('/api/auth/me', requireUser, (req, res) => res.json(profile(req.user)));
app.post('/api/auth/logout', (req, res) => { res.clearCookie('ef_session', cookie); res.json({ ok: true }); });

app.get('/api/faults', requireUser, customer, wrap(async (req, res) => {
  res.json(await Fault.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(100));
}));
app.post('/api/faults', requireUser, customer, wrap(async (req, res) => {
  const category = requireText(req.body.category, 'Category', 2, 40);
  if (!['Power outage','Lighting','Switches & sockets','Other'].includes(category)) throw new ApiError(400, 'Choose a valid category');
  const fault = await Fault.create({
    userId: req.user._id, category,
    description: requireText(req.body.description, 'Description', 10, 1000),
    address: requireText(req.body.address, 'Address', 8, 300)
  });
  res.status(201).json(fault);
}));
app.patch('/api/faults/:id/cancel', requireUser, customer, wrap(async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw new ApiError(404, 'Not found');
  const result = await Fault.findOneAndUpdate({ _id: req.params.id, userId: req.user._id, status: 'Reported' }, { status: 'Cancelled' }, { new: true });
  if (!result) throw new ApiError(404, 'Active report not found');
  res.json(result);
}));
app.get('/api/orders', requireUser, customer, wrap(async (req, res) => {
  res.json(await Order.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(100));
}));
app.post('/api/orders', requireUser, customer, wrap(async (req, res) => {
  const priced = buildOrder(req.body.items);
  const address = requireText(req.body.address, 'Delivery address', 8, 300);
  if (!['demo', 'razorpay'].includes(req.body.mode)) throw new ApiError(400, 'Invalid checkout mode');
  const real = req.body.mode === 'razorpay';
  if (real && !razorpay) throw new ApiError(503, 'Razorpay test mode is not configured');
  const order = await Order.create({ userId: req.user._id, ...priced, address, status: real ? 'Pending payment' : 'Demo (unpaid)' });
  if (!real) return res.status(201).json({ order });
  try {
    const provider = await razorpay.orders.create({ amount: order.amountPaise, currency: 'INR', receipt: String(order._id) });
    order.providerOrderId = provider.id;
    await order.save();
    res.status(201).json({ order, checkout: { key: RAZORPAY_KEY_ID, order_id: provider.id, amount: order.amountPaise, currency: 'INR' } });
  } catch (error) {
    order.status = 'Failed';
    await order.save();
    throw new ApiError(502, 'Could not create test payment order');
  }
}));
app.post('/api/orders/:id/verify', requireUser, customer, wrap(async (req, res) => {
  if (!razorpay || !mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Payment order not found');
  const order = await Order.findOne({ _id: req.params.id, userId: req.user._id, providerOrderId: { $exists: true } });
  if (!order) throw new ApiError(404, 'Payment order not found');
  const paymentId = requireText(req.body.razorpay_payment_id, 'Payment ID', 5, 100);
  if (req.body.razorpay_order_id !== order.providerOrderId ||
      !verifyPaymentSignature(order.providerOrderId, paymentId, req.body.razorpay_signature, RAZORPAY_KEY_SECRET))
    throw new ApiError(400, 'Invalid payment signature');
  const payment = await razorpay.payments.fetch(paymentId);
  if (payment.order_id !== order.providerOrderId || Number(payment.amount) !== order.amountPaise ||
      payment.currency !== 'INR' || payment.status !== 'captured') throw new ApiError(409, 'Payment has not been captured');
  if (order.status === 'Paid' && order.providerPaymentId === paymentId) return res.json(order);
  const saved = await Order.findOneAndUpdate({ _id: order._id, status: 'Pending payment' },
    { status: 'Paid', providerPaymentId: paymentId }, { new: true });
  if (!saved) throw new ApiError(409, 'Order has already changed');
  res.json(saved);
}));
app.use('/api', (req, res) => res.status(404).json({ message: 'API route not found' }));
if (isRender) {
  // The production Vite build lives in client/dist. API requests remain
  // same-origin so cookie authentication and SSE need no cross-site proxy.
  const frontend = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  app.use(express.static(frontend));
  app.get('*', (req, res) => res.sendFile('index.html', { root: frontend }));
}
app.use((error, req, res, next) => {
  if (error.code === 11000) return res.status(409).json({ message: 'This record already exists' });
  if (error instanceof mongoose.Error.ValidationError) return res.status(400).json({ message: 'Invalid record data' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON' });
  if (error.type === 'entity.too.large') return res.status(413).json({ message: 'Request too large' });
  const status = error instanceof ApiError ? error.status : 500;
  if (status === 500) console.error(error.name, error.message);
  res.status(status).json({ message: status === 500 ? 'Something went wrong. Try again.' : error.message });
});
await mongoose.connect(MONGO_URI);
await Promise.all([User.init(), Fault.init(), Booking.init(), Order.init(), Electrician.init(), Review.init()]);
app.listen(port, isRender ? '0.0.0.0' : '127.0.0.1', () => console.log('ElectroFix API listening on http://localhost:' + port));
