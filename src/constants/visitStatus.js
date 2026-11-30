/**
 * src/constants/visitStatus.js
 *
 * Site visit progress and outcome status constants.
 */

export const VISIT_STATUSES = Object.freeze({
  SCHEDULED: 'SCHEDULED',
  COMPLETED: 'COMPLETED',
  INTERESTED: 'INTERESTED',
  NEGOTIATION: 'NEGOTIATION',
  BOOKED: 'BOOKED',
  CANCELLED: 'CANCELLED',
  NOT_INTERESTED: 'NOT_INTERESTED',
});

export const ALL_VISIT_STATUSES = Object.values(VISIT_STATUSES);

