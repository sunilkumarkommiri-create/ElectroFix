import test from 'node:test';
import assert from 'node:assert/strict';
import { allowedTransitions, validateTransition, registrationRole, applicationData, validateReview } from '../src/booking-domain.js';
import { createEventHub } from '../src/events.js';

test('only public roles can register', () => {
  assert.equal(registrationRole(), 'customer');
  assert.equal(registrationRole('electrician'), 'electrician');
  assert.throws(() => registrationRole('admin'));
});
test('technician status flow must progress in order; customer can only cancel early', () => {
  const steps = ['Requested','Accepted','On the way','In progress','Completed'];
  steps.slice(0,-1).forEach((step, i) => assert.equal(validateTransition('electrician',step,steps[i+1]),steps[i+1]));
  assert.equal(validateTransition('electrician','Requested','Declined'),'Declined');
  assert.equal(validateTransition('customer','Accepted','Cancelled'),'Cancelled');
  for (const [role, from, to] of [['electrician','Requested','Completed'],['customer','Requested','Accepted'],['customer','In progress','Cancelled'],['electrician','Completed','Accepted'],['admin','Requested','Accepted']]) {
    assert.throws(() => validateTransition(role,from,to));
  }
  assert.deepEqual(allowedTransitions('electrician','Completed'),[]);
});
test('verification application validates integer experience and positive paise price', () => {
  const input = { name:'Demo Provider', area:'Demo area', specialty:'Wiring', experienceYears:5, feePaise:49900, credentialReference:'DEMO-1', verificationStatus:'Verified' };
  const result = applicationData(input);
  assert.equal(result.feePaise,49900);
  assert.equal(result.verificationStatus, undefined);
  assert.throws(() => applicationData({ ...input, feePaise:-100 }));
  assert.throws(() => applicationData({ ...input, experienceYears:1.5 }));
});
test('review validates score and text', () => {
  assert.deepEqual(validateReview({ rating:5, comment:'Great service' }), { rating:5, comment:'Great service' });
  for (const rating of [0,6,2.5,'5']) assert.throws(() => validateReview({ rating, comment:'Great service' }));
  assert.throws(() => validateReview({ rating:4, comment:' ' }));
});
test('events reach only intended users or explicit roles; unsubscribe removes streams', () => {
  const hub = createEventHub(), seen=[];
  const off = hub.subscribe({ userId:'customer-a', role:'customer', send:t=>seen.push('a:'+t) });
  hub.subscribe({ userId:'customer-b', role:'customer', send:t=>seen.push('b:'+t) });
  hub.subscribe({ userId:'pro', role:'electrician', send:t=>seen.push('p:'+t) });
  hub.subscribe({ userId:'admin', role:'admin', send:t=>seen.push('admin:'+t) });
  hub.publish({ userIds:['customer-a','pro'], type:'booking' });
  assert.deepEqual(seen,['a:booking','p:booking']);
  hub.publish({ roles:['admin'], type:'verification' });
  assert.equal(seen.at(-1),'admin:verification');
  off(); assert.equal(hub.count('customer-a'),0);
  hub.publish({ userIds:['customer-a'], type:'booking' }); assert.equal(seen.length,3);
});
