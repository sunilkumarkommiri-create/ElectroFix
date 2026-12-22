import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { buildOrder, normalizeEmail, validatePassword, verifyPaymentSignature } from '../src/domain.js';

test('server catalog determines price; client prices are ignored', () => {
  const order = buildOrder([{ productId: 'p-01', quantity: 2, pricePaise: 1 }, { productId: 'p-02', quantity: 1 }]);
  assert.equal(order.amountPaise, 39700);
});
test('merges repeated product IDs', () => {
  const order = buildOrder([{ productId: 'p-01', quantity: 2 }, { productId: 'p-01', quantity: 3 }]);
  assert.equal(order.items.length, 1);
  assert.equal(order.items[0].quantity, 5);
});
test('rejects invalid products, quantities and empty carts', () => {
  for (const items of [[], [{ productId: 'fake', quantity: 1 }], [{ productId: 'p-01', quantity: -1 }], [{ productId: 'p-01', quantity: 1.5 }], [{ productId: 'p-01', quantity: 7 }, { productId: 'p-01', quantity: 4 }]])
    assert.throws(() => buildOrder(items));
});
test('normalizes emails and validates passwords', () => {
  assert.equal(normalizeEmail(' Student@Example.com '), 'student@example.com');
  assert.throws(() => normalizeEmail('bad-address'));
  assert.throws(() => validatePassword('short'));
  assert.throws(() => validatePassword('🧪'.repeat(30)));
});
test('validates signature and rejects tampering', () => {
  const secret = 'example-secret', order = 'order_test', payment = 'pay_test';
  const signature = createHmac('sha256', secret).update(order + '|' + payment).digest('hex');
  assert.equal(verifyPaymentSignature(order, payment, signature, secret), true);
  assert.equal(verifyPaymentSignature(order, 'pay_changed', signature, secret), false);
  assert.equal(verifyPaymentSignature(order, payment, 'bad', secret), false);
});
