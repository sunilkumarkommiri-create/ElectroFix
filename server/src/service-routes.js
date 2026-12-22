import mongoose from 'mongoose';
import { Booking, Electrician, Review } from './models.js';
import { ApiError, requireText } from './domain.js';
import { applicationData, validateTransition, validateReview, allowedTransitions } from './booking-domain.js';

const checkId = id => {
  if (!mongoose.isObjectIdOrHexString(id)) throw new ApiError(404, 'Record not found');
};
const publicReview = r => ({ id: String(r._id), reviewerName: r.reviewerName, rating: r.rating, comment: r.comment, createdAt: r.createdAt });
const publicElectrician = (e, stats) => ({
  id: String(e._id), name: e.name, area: e.area, specialty: e.specialty, experienceYears: e.experienceYears,
  feePaise: e.feePaise, verificationStatus: e.verificationStatus,
  rating: stats ? Math.round(stats.average * 10) / 10 : null, reviewCount: stats?.count || 0
});
function profileUpdateFields(data) {
  return { ...data, verificationStatus: 'Pending', decisionReason: '' };
}
function bookingView(b, role, reviewed = false) {
  return { ...b, reviewed, allowedActions: allowedTransitions(role, b.status) };
}
function dateValue(value) {
  const date = requireText(value, 'Date', 10, 10);
  const parsed = new Date(date + 'T00:00:00Z');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date || date < today)
    throw new ApiError(400, 'Choose a valid date today or later');
  return date;
}

export function registerServiceRoutes(app, { wrap, requireUser, requireRole, hub }) {
  const customer = requireRole('customer');
  const electrician = requireRole('electrician');
  const admin = requireRole('admin');

  app.get('/api/events', requireUser, (req, res, next) => {
    const uid = String(req.user._id);
    if (hub.count(uid) >= 5) return next(new ApiError(429, 'Too many live connections'));
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 5000\n\n');
    const remove = hub.subscribe({ userId: uid, role: req.user.role, send: type => res.write('event: update\ndata: ' + JSON.stringify({ type }) + '\n\n') });
    const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 20000);
    const expiry = setTimeout(() => res.end(), Math.max(0, req.sessionExpiresAt - Date.now()));
    res.on('close', () => { clearInterval(heartbeat); clearTimeout(expiry); remove(); });
    res.write('event: ready\ndata: {}\n\n');
  });

  // Directory only exposes verified profiles, never private credentials or user IDs.
  app.get('/api/electricians', wrap(async (req, res) => {
    const profiles = await Electrician.find({ verificationStatus: 'Verified' }).sort({ name: 1 }).limit(100).lean();
    const stats = await Review.aggregate([
      { $match: { electricianId: { $in: profiles.map(e => String(e._id)) } } },
      { $group: { _id: '$electricianId', average: { $avg: '$rating' }, count: { $sum: 1 } } }
    ]);
    const byId = new Map(stats.map(s => [s._id, s]));
    res.json(profiles.map(e => publicElectrician(e, byId.get(String(e._id)))));
  }));
  app.get('/api/electricians/:id/reviews', wrap(async (req, res) => {
    checkId(req.params.id);
    if (!await Electrician.exists({ _id: req.params.id, verificationStatus: 'Verified' })) throw new ApiError(404, 'Electrician not found');
    const reviews = await Review.find({ electricianId: req.params.id }).sort({ createdAt: -1 }).limit(50).lean();
    res.json(reviews.map(publicReview));
  }));
  app.get('/api/electrician/profile', requireUser, electrician, wrap(async (req, res) => {
    res.json(await Electrician.findOne({ userId: req.user._id }));
  }));
  app.put('/api/electrician/profile', requireUser, electrician, wrap(async (req, res) => {
    const fields = profileUpdateFields(applicationData(req.body));
    const existing = await Electrician.findOne({ userId: req.user._id });
    if (existing?.verificationStatus === 'Verified') throw new ApiError(409, 'Verified profiles cannot be edited in this demo');
    // The status condition protects against editing a concurrently approved profile.
    let saved;
    if (existing) {
      saved = await Electrician.findOneAndUpdate({ _id: existing._id, userId: req.user._id, verificationStatus: existing.verificationStatus, updatedAt: existing.updatedAt },
        { $set: fields, $unset: { reviewedAt: 1, reviewedBy: 1 } }, { new: true, runValidators: true });
      if (!saved) throw new ApiError(409, 'Profile was changed elsewhere; refresh and try again');
    } else saved = await Electrician.create({ ...fields, userId: req.user._id });
    hub.publish({ userIds: [req.user._id], roles: ['admin'], type: 'verification' });
    res.json(saved);
  }));
  app.get('/api/admin/electricians', requireUser, admin, wrap(async (req, res) => {
    res.json(await Electrician.find().sort({ updatedAt: -1 }).limit(100).lean());
  }));
  app.patch('/api/admin/electricians/:id/decision', requireUser, admin, wrap(async (req, res) => {
    checkId(req.params.id);
    const { decision, expectedUpdatedAt } = req.body;
    if (!['Verified','Rejected'].includes(decision)) throw new ApiError(400, 'Choose approve or reject');
    const version = new Date(expectedUpdatedAt);
    if (typeof expectedUpdatedAt !== 'string' || !Number.isFinite(version.getTime())) throw new ApiError(400, 'Refresh the application first');
    const reason = decision === 'Rejected' ? requireText(req.body.reason, 'Reason', 3, 300) : '';
    // Decisions are valid only against the exact pending application reviewed.
    const saved = await Electrician.findOneAndUpdate({ _id: req.params.id, verificationStatus: 'Pending', updatedAt: version },
      { $set: { verificationStatus: decision, decisionReason: reason, reviewedAt: new Date(), reviewedBy: req.user._id } },
      { new: true, runValidators: true });
    if (!saved) throw new ApiError(409, 'Application is no longer pending or has changed; refresh it');
    hub.publish({ userIds: [saved.userId], roles: ['admin', 'customer'], type: 'verification' });
    res.json(saved);
  }));

  app.get('/api/bookings', requireUser, requireRole('customer','electrician'), wrap(async (req, res) => {
    const role = req.user.role;
    const filter = role === 'electrician' ? { providerUserId: req.user._id } : { userId: req.user._id };
    const bookings = await Booking.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    const reviews = role === 'customer' ? await Review.find({ bookingId: { $in: bookings.map(b => b._id) }, userId: req.user._id }).select('bookingId').lean() : [];
    const reviewed = new Set(reviews.map(r => String(r.bookingId)));
    res.json(bookings.map(b => bookingView(b, role, reviewed.has(String(b._id)))));
  }));
  app.post('/api/bookings', requireUser, customer, wrap(async (req, res) => {
    checkId(req.body.electricianId);
    const provider = await Electrician.findOne({ _id: req.body.electricianId, verificationStatus: 'Verified' });
    if (!provider) throw new ApiError(400, 'Choose a verified electrician');
    const booking = await Booking.create({
      userId: req.user._id, providerUserId: provider.userId, electricianId: String(provider._id), electricianName: provider.name,
      date: dateValue(req.body.date), feePaise: provider.feePaise, address: requireText(req.body.address, 'Address', 8, 300),
      status: 'Requested', history: [{ status: 'Requested', at: new Date(), actorRole: 'customer' }]
    });
    hub.publish({ userIds: [req.user._id, provider.userId], type: 'booking' });
    res.status(201).json(bookingView(booking.toObject(), 'customer'));
  }));
  async function changeStatus(req, res, nextStatus) {
    checkId(req.params.id);
    const role = req.user.role;
    const owner = role === 'electrician' ? { providerUserId: req.user._id } : { userId: req.user._id };
    const existing = await Booking.findOne({ _id: req.params.id, ...owner });
    if (!existing) throw new ApiError(404, 'Booking not found');
    validateTransition(role, existing.status, nextStatus);
    const updated = await Booking.findOneAndUpdate({ _id: existing._id, ...owner, status: existing.status },
      { $set: { status: nextStatus }, $push: { history: { status: nextStatus, at: new Date(), actorRole: role } } },
      { new: true, runValidators: true });
    if (!updated) throw new ApiError(409, 'Booking changed; refresh and try again');
    hub.publish({ userIds: [updated.userId, updated.providerUserId], type: 'booking' });
    res.json(bookingView(updated.toObject(), role));
  }
  app.patch('/api/bookings/:id/status', requireUser, electrician, wrap((req, res) => changeStatus(req, res, req.body.status)));
  app.patch('/api/bookings/:id/cancel', requireUser, customer, wrap((req, res) => changeStatus(req, res, 'Cancelled')));
  app.post('/api/bookings/:id/review', requireUser, customer, wrap(async (req, res) => {
    checkId(req.params.id);
    const data = validateReview(req.body);
    const booking = await Booking.findOne({ _id: req.params.id, userId: req.user._id, status: 'Completed' });
    if (!booking) throw new ApiError(404, 'Completed booking not found');
    const review = await Review.create({
      ...data, bookingId: booking._id, electricianId: booking.electricianId, userId: req.user._id,
      reviewerName: req.user.name.trim().split(/\s+/)[0]
    });
    // An indexed unique booking ID prevents duplicate ratings under concurrent requests.
    hub.publish({ userIds: [req.user._id, booking.providerUserId], roles: ['customer'], type: 'review' });
    res.status(201).json(publicReview(review));
  }));
}
