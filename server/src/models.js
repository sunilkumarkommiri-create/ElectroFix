import mongoose from 'mongoose';
import { BOOKING_STATES } from './booking-domain.js';
const { Schema, model } = mongoose;
const options = { timestamps: true, versionKey: false };
const userSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  role: { type: String, enum: ['customer', 'electrician', 'admin'], default: 'customer', required: true },
  passwordHash: { type: String, select: false },
  firebaseUid: { type: String, unique: true, sparse: true, select: false }
}, options);
const faultSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  category: { type: String, required: true, enum: ['Power outage', 'Lighting', 'Switches & sockets', 'Other'] },
  description: { type: String, required: true },
  address: { type: String, required: true },
  status: { type: String, enum: ['Reported', 'Cancelled'], default: 'Reported' }
}, options);
const electricianSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  name: { type: String, required: true },
  area: { type: String, required: true },
  specialty: { type: String, required: true },
  experienceYears: { type: Number, required: true },
  feePaise: { type: Number, required: true },
  credentialReference: { type: String, required: true },
  verificationStatus: { type: String, enum: ['Pending', 'Verified', 'Rejected'], default: 'Pending', required: true },
  decisionReason: { type: String, default: '' },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date
}, options);
electricianSchema.index({ verificationStatus: 1, name: 1 });

const bookingSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  electricianId: { type: String, required: true },
  electricianName: { type: String, required: true },
  providerUserId: { type: Schema.Types.ObjectId, ref: 'User' },
  feePaise: { type: Number, required: true },
  date: { type: String, required: true },
  address: { type: String, required: true },
  status: { type: String, enum: BOOKING_STATES, default: 'Requested' },
  history: [{ _id: false, status: { type: String, enum: BOOKING_STATES, required: true }, at: { type: Date, required: true }, actorRole: { type: String, enum: ['customer', 'electrician'], required: true } }]
}, options);
bookingSchema.index({ providerUserId: 1, createdAt: -1 });
const reviewSchema = new Schema({
  bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
  electricianId: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  reviewerName: { type: String, required: true },
  rating: { type: Number, min: 1, max: 5, required: true },
  comment: { type: String, required: true }
}, options);
reviewSchema.index({ electricianId: 1, createdAt: -1 });
const orderSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  items: [{ _id: false, productId: String, name: String, unitPricePaise: Number, quantity: Number }],
  amountPaise: { type: Number, required: true },
  address: { type: String, required: true },
  status: { type: String, enum: ['Demo (unpaid)', 'Pending payment', 'Paid', 'Failed'], required: true },
  providerOrderId: { type: String, unique: true, sparse: true },
  providerPaymentId: { type: String, unique: true, sparse: true }
}, options);
for (const schema of [faultSchema, bookingSchema, orderSchema]) schema.index({ userId: 1, createdAt: -1 });
export const User = model('User', userSchema);
export const Fault = model('Fault', faultSchema);
export const Booking = model('Booking', bookingSchema);
export const Order = model('Order', orderSchema);

export const Electrician = model('Electrician', electricianSchema);
export const Review = model('Review', reviewSchema);
