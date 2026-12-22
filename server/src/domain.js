import { createHmac, timingSafeEqual } from 'node:crypto';
import { products } from './catalog.js';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function requireText(value, name, min, max) {
  if (typeof value !== 'string') throw new ApiError(400, name + ' is required');
  const text = value.trim();
  if (text.length < min || text.length > max) throw new ApiError(400, name + ' must be ' + min + '–' + max + ' characters');
  return text;
}
export function normalizeEmail(value) {
  const email = requireText(value, 'Email', 5, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'Enter a valid email');
  return email;
}
export function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72)
    throw new ApiError(400, 'Password must be at least 8 characters and at most 72 UTF-8 bytes');
  return value;
}
export function buildOrder(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 20) throw new ApiError(400, 'Add 1–20 cart entries');
  const counts = new Map();
  for (const item of items) {
    const product = products.find(p => p.id === item?.productId);
    if (!product || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 10)
      throw new ApiError(400, 'Invalid product or quantity');
    const quantity = (counts.get(product.id) || 0) + item.quantity;
    if (quantity > 10) throw new ApiError(400, 'Maximum quantity is 10 per product');
    counts.set(product.id, quantity);
  }
  const lines = [...counts].map(([id, quantity]) => {
    const p = products.find(p => p.id === id);
    return { productId: id, name: p.name, unitPricePaise: p.pricePaise, quantity };
  });
  return { items: lines, amountPaise: lines.reduce((sum, line) => sum + line.unitPricePaise * line.quantity, 0) };
}
export function verifyPaymentSignature(orderId, paymentId, signature, secret) {
  if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(orderId + '|' + paymentId).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
