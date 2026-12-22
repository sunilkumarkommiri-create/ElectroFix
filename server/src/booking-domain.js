import { ApiError, requireText } from './domain.js';

export const BOOKING_STATES = ['Requested', 'Accepted', 'On the way', 'In progress', 'Completed', 'Declined', 'Cancelled'];
const transitions = {
  electrician: { Requested: ['Accepted', 'Declined'], Accepted: ['On the way'], 'On the way': ['In progress'], 'In progress': ['Completed'] },
  customer: { Requested: ['Cancelled'], Accepted: ['Cancelled'] }
};
export function allowedTransitions(role, current) {
  return transitions[role]?.[current] || [];
}
export function validateTransition(role, current, next) {
  if (!allowedTransitions(role, current).includes(next)) throw new ApiError(409, 'This status change is not allowed');
  return next;
}
export function registrationRole(role = 'customer') {
  if (!['customer', 'electrician'].includes(role)) throw new ApiError(400, 'Choose customer or electrician');
  return role;
}
export function applicationData(body) {
  const { experienceYears, feePaise } = body;
  if (!Number.isSafeInteger(experienceYears) || experienceYears < 0 || experienceYears > 60)
    throw new ApiError(400, 'Enter experience between 0 and 60 years');
  if (!Number.isSafeInteger(feePaise) || feePaise < 100 || feePaise > 10000000)
    throw new ApiError(400, 'Fee must be between ₹1 and ₹100,000');
  return {
    name: requireText(body.name, 'Display name', 2, 80),
    area: requireText(body.area, 'Service area', 2, 100),
    specialty: requireText(body.specialty, 'Specialty', 3, 160),
    experienceYears, feePaise,
    credentialReference: requireText(body.credentialReference, 'Demo credential reference', 4, 300)
  };
}
export function validateReview(body) {
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5)
    throw new ApiError(400, 'Rating must be a whole number from 1 to 5');
  return { rating: body.rating, comment: requireText(body.comment, 'Review', 3, 500) };
}
