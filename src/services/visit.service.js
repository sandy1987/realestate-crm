/**
 * src/services/visit.service.js
 *
 * Site Visit & Customer Lead Tracking service.
 * Enforces firm scoping, strict advisor privacy for FIRM_STAFF,
 * full oversight for FIRM_ADMIN, and audit trail emission.
 */

import { Visit } from '../models/Visit.model.js';
import { Plot } from '../models/Plot.model.js';
import { User } from '../models/User.model.js';
import { Firm } from '../models/Firm.model.js';
import { isValidObjectId } from '../utils/objectId.js';
import { buildPaginationMeta } from '../utils/paginate.js';
import { recordAuditEvent } from './audit.service.js';
import { AUDIT_EVENTS } from '../constants/auditEvents.js';
import { VISIT_STATUSES } from '../constants/visitStatus.js';

function escapeRegex(str) {
  return typeof str === 'string' ? str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
}

/**
 * Creates a new visit record.
 */
export async function createVisit({ firmId, data, user }) {
  if (!isValidObjectId(data.plotId)) {
    const error = new Error('Invalid plot identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  // 1. Verify Plot exists and belongs to firm (or accessible via shared partner firms)
  const plot = await Plot.findById(data.plotId);
  if (!plot) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  const isOwnPlot = plot.firmId.toString() === firmId.toString();
  if (!isOwnPlot) {
    // Check sharedFirmAccess
    const firm = await Firm.findById(firmId).select('sharedFirmAccess');
    const isPartner = firm?.sharedFirmAccess?.some((id) => id.toString() === plot.firmId.toString());
    if (!isPartner) {
      const error = new Error('Plot does not belong to your firm or accessible partner inventory');
      error.statusCode = 403;
      error.code = 'ACCESS_DENIED';
      throw error;
    }
  }

  // 2. Resolve Staff Member (Strict Advisor Privacy)
  let assignedStaffId;
  if (user.role === 'FIRM_STAFF') {
    // Staff can only log visits for themselves
    assignedStaffId = user.id;
  } else {
    // FIRM_ADMIN can assign any staff member in the firm, or defaults to themselves
    assignedStaffId = data.staffId || user.id;
  }

  // Validate that assigned staff belongs to the firm
  if (!isValidObjectId(assignedStaffId)) {
    const error = new Error('Invalid staff identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const staff = await User.findOne({ _id: assignedStaffId, firmId });
  if (!staff) {
    const error = new Error('Assigned staff member not found in your firm');
    error.statusCode = 404;
    error.code = 'STAFF_NOT_FOUND';
    throw error;
  }

  // 3. Create visit
  const visit = new Visit({
    firmId,
    plotId: data.plotId,
    staffId: assignedStaffId,
    customerName: data.customerName.trim(),
    customerPhone: data.customerPhone.trim(),
    customerEmail: data.customerEmail ? data.customerEmail.trim().toLowerCase() : null,
    visitDate: data.visitDate ? new Date(data.visitDate) : new Date(),
    visitTime: data.visitTime ? data.visitTime.trim() : null,
    status: data.status || VISIT_STATUSES.COMPLETED,
    feedback: data.feedback ? data.feedback.trim() : null,
    nextFollowUp: data.nextFollowUp ? new Date(data.nextFollowUp) : null,
    createdBy: user.id,
    updatedBy: user.id,
  });

  await visit.save();

  // 4. Audit Log
  await recordAuditEvent({
    eventType: AUDIT_EVENTS.VISIT_CREATED,
    actorUserId: user.id,
    firmId,
    resourceType: 'visit',
    resourceId: visit._id.toString(),
    action: 'create',
    metadata: {
      plotId: visit.plotId.toString(),
      staffId: visit.staffId.toString(),
      customerName: visit.customerName,
      status: visit.status,
    },
  });

  await visit.populate('plotId', 'plotRef plotId colonyId category houseType bhk size sizeUnit rate currency');
  await visit.populate('staffId', 'firstName lastName email role');

  return visit.toSafeObject();
}

/**
 * Lists visit records with strict multi-tenant and advisor privacy rules.
 */
export async function listVisits({ firmId, query, user }) {
  const filter = { firmId };

  // Strict Advisor Privacy Rule:
  // FIRM_STAFF sees ONLY their own visits
  if (user.role === 'FIRM_STAFF') {
    filter.staffId = user.id;
  } else if (query.staffId && isValidObjectId(query.staffId)) {
    filter.staffId = query.staffId;
  }

  // Filter by plot
  if (query.plotId && isValidObjectId(query.plotId)) {
    filter.plotId = query.plotId;
  }

  // Filter by status
  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  // Filter by date range
  if (query.startDate || query.endDate) {
    filter.visitDate = {};
    if (query.startDate) {
      filter.visitDate.$gte = new Date(query.startDate);
    }
    if (query.endDate) {
      filter.visitDate.$lte = new Date(query.endDate);
    }
  }

  // Search by customer name or phone
  if (query.search && query.search.trim()) {
    const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [{ customerName: regex }, { customerPhone: regex }];
  }

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const validSortFields = ['visitDate', 'createdAt', 'customerName', 'status'];
  const sortBy = validSortFields.includes(query.sortBy) ? query.sortBy : 'visitDate';
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;

  const [items, total] = await Promise.all([
    Visit.find(filter)
      .sort({ [sortBy]: sortOrder })
      .skip(skip)
      .limit(limit)
      .populate('plotId', 'plotRef plotId colonyId category houseType bhk size sizeUnit rate currency')
      .populate('staffId', 'firstName lastName email role'),
    Visit.countDocuments(filter),
  ]);

  return {
    items: items.map((v) => v.toSafeObject()),
    meta: buildPaginationMeta(page, limit, total),
  };
}

/**
 * Retrieves a single visit record with authorization checks.
 */
export async function getVisitById({ firmId, visitId, user }) {
  if (!isValidObjectId(visitId)) {
    const error = new Error('Invalid visit identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const visit = await Visit.findOne({ _id: visitId, firmId })
    .populate('plotId', 'plotRef plotId colonyId category houseType bhk size sizeUnit rate currency')
    .populate('staffId', 'firstName lastName email role');

  if (!visit) {
    const error = new Error('Visit record not found');
    error.statusCode = 404;
    error.code = 'VISIT_NOT_FOUND';
    throw error;
  }

  // Strict Advisor Privacy Rule:
  // FIRM_STAFF cannot view other advisors' visits
  if (user.role === 'FIRM_STAFF' && visit.staffId._id.toString() !== user.id.toString()) {
    const error = new Error('You are not authorized to view this visit record');
    error.statusCode = 403;
    error.code = 'ACCESS_DENIED';
    throw error;
  }

  return visit.toSafeObject();
}

/**
 * Updates an existing visit record.
 */
export async function updateVisit({ firmId, visitId, data, user }) {
  if (!isValidObjectId(visitId)) {
    const error = new Error('Invalid visit identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const visit = await Visit.findOne({ _id: visitId, firmId });
  if (!visit) {
    const error = new Error('Visit record not found');
    error.statusCode = 404;
    error.code = 'VISIT_NOT_FOUND';
    throw error;
  }

  // Strict Advisor Privacy Rule:
  // FIRM_STAFF can only modify their own visits
  if (user.role === 'FIRM_STAFF' && visit.staffId.toString() !== user.id.toString()) {
    const error = new Error('You are not authorized to update this visit record');
    error.statusCode = 403;
    error.code = 'ACCESS_DENIED';
    throw error;
  }

  // FIRM_ADMIN can reassign staff member
  if (data.staffId && user.role === 'FIRM_ADMIN') {
    if (!isValidObjectId(data.staffId)) {
      const error = new Error('Invalid staff identifier format');
      error.statusCode = 400;
      error.code = 'INVALID_IDENTIFIER';
      throw error;
    }
    const staff = await User.findOne({ _id: data.staffId, firmId });
    if (!staff) {
      const error = new Error('Assigned staff member not found in your firm');
      error.statusCode = 404;
      error.code = 'STAFF_NOT_FOUND';
      throw error;
    }
    visit.staffId = data.staffId;
  }

  // Update plot if provided
  if (data.plotId && isValidObjectId(data.plotId) && data.plotId !== visit.plotId.toString()) {
    const plot = await Plot.findById(data.plotId);
    if (!plot) {
      const error = new Error('Plot not found');
      error.statusCode = 404;
      error.code = 'PLOT_NOT_FOUND';
      throw error;
    }
    visit.plotId = data.plotId;
  }

  if (data.customerName !== undefined) visit.customerName = data.customerName.trim();
  if (data.customerPhone !== undefined) visit.customerPhone = data.customerPhone.trim();
  if (data.customerEmail !== undefined) visit.customerEmail = data.customerEmail ? data.customerEmail.trim().toLowerCase() : null;
  if (data.visitDate !== undefined) visit.visitDate = new Date(data.visitDate);
  if (data.visitTime !== undefined) visit.visitTime = data.visitTime ? data.visitTime.trim() : null;
  if (data.status !== undefined) visit.status = data.status;
  if (data.feedback !== undefined) visit.feedback = data.feedback ? data.feedback.trim() : null;
  if (data.nextFollowUp !== undefined) visit.nextFollowUp = data.nextFollowUp ? new Date(data.nextFollowUp) : null;

  visit.updatedBy = user.id;
  await visit.save();

  // Audit Log
  await recordAuditEvent({
    eventType: AUDIT_EVENTS.VISIT_UPDATED,
    actorUserId: user.id,
    firmId,
    resourceType: 'visit',
    resourceId: visit._id.toString(),
    action: 'update',
    metadata: {
      plotId: visit.plotId.toString(),
      staffId: visit.staffId.toString(),
      status: visit.status,
    },
  });

  await visit.populate('plotId', 'plotRef plotId colonyId category houseType bhk size sizeUnit rate currency');
  await visit.populate('staffId', 'firstName lastName email role');

  return visit.toSafeObject();
}

/**
 * Deletes a visit record. Strictly restricted to FIRM_ADMIN.
 */
export async function deleteVisit({ firmId, visitId, user }) {
  if (!isValidObjectId(visitId)) {
    const error = new Error('Invalid visit identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  if (user.role !== 'FIRM_ADMIN') {
    const error = new Error('Only firm administrators are authorized to delete visit records');
    error.statusCode = 403;
    error.code = 'ACCESS_DENIED';
    throw error;
  }

  const visit = await Visit.findOne({ _id: visitId, firmId });
  if (!visit) {
    const error = new Error('Visit record not found');
    error.statusCode = 404;
    error.code = 'VISIT_NOT_FOUND';
    throw error;
  }

  await Visit.deleteOne({ _id: visitId, firmId });

  // Audit Log
  await recordAuditEvent({
    eventType: AUDIT_EVENTS.VISIT_DELETED,
    actorUserId: user.id,
    firmId,
    resourceType: 'visit',
    resourceId: visitId,
    action: 'delete',
    metadata: {
      plotId: visit.plotId.toString(),
      staffId: visit.staffId.toString(),
      customerName: visit.customerName,
    },
  });

  return { success: true, message: 'Visit record deleted successfully' };
}

/**
 * Returns KPI metrics summary for dashboard widgets.
 */
export async function getVisitStats({ firmId, user }) {
  const match = { firmId: new (await import('mongoose')).default.Types.ObjectId(firmId) };
  if (user.role === 'FIRM_STAFF') {
    match.staffId = new (await import('mongoose')).default.Types.ObjectId(user.id);
  }

  const [counts] = await Visit.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        scheduled: { $sum: { $cond: [{ $eq: ['$status', 'SCHEDULED'] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } },
        interested: { $sum: { $cond: [{ $eq: ['$status', 'INTERESTED'] }, 1, 0] } },
        negotiation: { $sum: { $cond: [{ $eq: ['$status', 'NEGOTIATION'] }, 1, 0] } },
        booked: { $sum: { $cond: [{ $eq: ['$status', 'BOOKED'] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ['$status', 'CANCELLED'] }, 1, 0] } },
      },
    },
  ]);

  return {
    total: counts?.total || 0,
    scheduled: counts?.scheduled || 0,
    completed: counts?.completed || 0,
    interested: counts?.interested || 0,
    negotiation: counts?.negotiation || 0,
    booked: counts?.booked || 0,
    cancelled: counts?.cancelled || 0,
  };
}

