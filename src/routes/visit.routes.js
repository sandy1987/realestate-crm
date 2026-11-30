/**
 * src/routes/visit.routes.js
 *
 * Site Visit & Customer Lead Tracking routes.
 * Accessible to tenant users (FIRM_ADMIN and FIRM_STAFF).
 * Enforces strict advisor privacy on staff endpoints.
 */

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireTenantContext } from '../middleware/tenant.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  createVisitSchema,
  updateVisitSchema,
  queryVisitsSchema,
} from '../schemas/visit.schema.js';
import * as visitController from '../controllers/visit.controller.js';

const router = Router();

// Enforce authentication and tenant context on all visit routes
router.use(requireAuth);
router.use(requireTenantContext);

// Stats & metrics
router.get('/stats', visitController.getVisitStats);

// Plot-specific visits list
router.get(
  '/plot/:plotId',
  validate(queryVisitsSchema, 'query'),
  visitController.getPlotVisits
);

// Standard CRUD
router.post(
  '/',
  validate(createVisitSchema),
  visitController.createVisit
);

router.get(
  '/',
  validate(queryVisitsSchema, 'query'),
  visitController.listVisits
);

router.get(
  '/:visitId',
  visitController.getVisit
);

router.patch(
  '/:visitId',
  validate(updateVisitSchema),
  visitController.updateVisit
);

router.delete(
  '/:visitId',
  visitController.deleteVisit
);

export default router;

