/**
 * src/controllers/visit.controller.js
 *
 * Route handlers for Site Visit and Customer Lead Tracking.
 */

import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import * as visitService from '../services/visit.service.js';

export const createVisit = asyncHandler(async (req, res) => {
  const result = await visitService.createVisit({
    firmId: req.tenant.firmId,
    data: req.body,
    user: req.user,
  });

  return sendSuccess(res, result, 201);
});

export const listVisits = asyncHandler(async (req, res) => {
  const result = await visitService.listVisits({
    firmId: req.tenant.firmId,
    query: req.query,
    user: req.user,
  });

  return sendSuccess(res, result.items, 200, result.meta);
});

export const getVisit = asyncHandler(async (req, res) => {
  const result = await visitService.getVisitById({
    firmId: req.tenant.firmId,
    visitId: req.params.visitId,
    user: req.user,
  });

  return sendSuccess(res, result, 200);
});

export const updateVisit = asyncHandler(async (req, res) => {
  const result = await visitService.updateVisit({
    firmId: req.tenant.firmId,
    visitId: req.params.visitId,
    data: req.body,
    user: req.user,
  });

  return sendSuccess(res, result, 200);
});

export const deleteVisit = asyncHandler(async (req, res) => {
  const result = await visitService.deleteVisit({
    firmId: req.tenant.firmId,
    visitId: req.params.visitId,
    user: req.user,
  });

  return sendSuccess(res, result, 200);
});

export const getVisitStats = asyncHandler(async (req, res) => {
  const result = await visitService.getVisitStats({
    firmId: req.tenant.firmId,
    user: req.user,
  });

  return sendSuccess(res, result, 200);
});

export const getPlotVisits = asyncHandler(async (req, res) => {
  const result = await visitService.listVisits({
    firmId: req.tenant.firmId,
    query: { ...req.query, plotId: req.params.plotId },
    user: req.user,
  });

  return sendSuccess(res, result.items, 200, result.meta);
});

