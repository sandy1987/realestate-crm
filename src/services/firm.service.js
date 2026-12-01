/**
 * src/services/firm.service.js
 *
 * Firm tenant provisioning and platform administration service.
 */

import { Firm } from '../models/Firm.model.js';
import { User } from '../models/User.model.js';
import { ROLES } from '../constants/roles.js';
import { isValidObjectId } from '../utils/objectId.js';
import { parsePagination, buildPaginationMeta } from '../utils/paginate.js';
import { hashPassword } from '../utils/password.js';
import { recordAuditEvent } from './audit.service.js';
import { AUDIT_EVENTS } from '../constants/auditEvents.js';
import { testCloudinaryCredentials } from '../config/cloudinary.js';

/**
 * Provisions a new firm tenant organization.
 * Optionally provisions the first FIRM_ADMIN simultaneously.
 *
 * @param {object} params
 * @param {string} params.name
 * @param {string} params.slug
 * @param {string|null} [params.contactEmail]
 * @param {string|null} [params.contactPhone]
 * @param {object} [params.settings]
 * @param {string} [params.adminEmail]
 * @param {string} [params.adminPassword]
 * @param {string} [params.adminFirstName]
 * @param {string} [params.adminLastName]
 * @param {string|mongoose.Types.ObjectId} [params.creatorId]
 * @returns {Promise<{ firm: object, admin?: object }>}
 */
export async function provisionFirm({
  name,
  slug,
  contactEmail = null,
  contactPhone = null,
  settings,
  adminEmail,
  adminPassword,
  adminFirstName,
  adminLastName,
  creatorId = null,
}) {
  const normalizedSlug = slug.trim().toLowerCase();

  // 1. Verify slug uniqueness
  const existingFirm = await Firm.findOne({ slug: normalizedSlug });
  if (existingFirm) {
    const error = new Error(`Firm with slug '${normalizedSlug}' already exists`);
    error.statusCode = 409;
    error.code = 'CONFLICT';
    throw error;
  }

  // 2. If initial admin is requested, verify admin email uniqueness
  if (adminEmail) {
    const normalizedAdminEmail = adminEmail.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedAdminEmail });
    if (existingUser) {
      const error = new Error(`User with email '${normalizedAdminEmail}' already exists`);
      error.statusCode = 409;
      error.code = 'CONFLICT';
      throw error;
    }
  }

  // 3. Create firm document
  const firm = await Firm.create({
    name,
    slug: normalizedSlug,
    contactEmail,
    contactPhone,
    settings,
    createdBy: creatorId,
  });

  // 4. Optionally create initial FIRM_ADMIN
  let adminSafe = null;
  if (adminEmail && adminPassword) {
    const passwordHash = await hashPassword(adminPassword);
    const admin = await User.create({
      email: adminEmail.trim().toLowerCase(),
      passwordHash,
      role: ROLES.FIRM_ADMIN,
      firmId: firm._id,
      firstName: adminFirstName || null,
      lastName: adminLastName || null,
      createdBy: creatorId,
    });
    adminSafe = admin.toSafeObject();
  }

  const result = { firm: firm.toSafeObject() };
  if (adminSafe) {
    result.admin = adminSafe;
  }

  await recordAuditEvent({
    eventType: AUDIT_EVENTS.FIRM_PROVISIONED,
    actorUserId: creatorId,
    actorRole: ROLES.SUPER_ADMIN,
    firmId: firm._id,
    resourceType: 'firm',
    resourceId: firm._id.toString(),
    action: 'provision',
    metadata: { firmName: firm.name, slug: firm.slug },
  });

  return result;
}

/**
 * Lists all firms with pagination for platform administrators.
 *
 * @param {object} query - Express req.query
 * @returns {Promise<{ items: object[], meta: object }>}
 */
export async function listFirms(query = {}) {
  const allowedSortFields = ['createdAt', 'name', 'slug', 'isActive'];
  const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, allowedSortFields);

  const filter = {};
  if (query.search && typeof query.search === 'string') {
    const searchRegex = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ name: searchRegex }, { slug: searchRegex }];
  }

  const [total, firms] = await Promise.all([
    Firm.countDocuments(filter),
    Firm.find(filter)
      .populate('sharedFirmAccess', 'name slug isActive')
      .sort({ [sortBy]: sortOrder === 'asc' ? 1 : -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return {
    items: firms.map((f) => f.toSafeObject()),
    meta: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Retrieves a single firm by its ObjectId.
 *
 * @param {string} firmId
 * @returns {Promise<object>}
 */
export async function getFirmById(firmId) {
  if (!isValidObjectId(firmId)) {
    const error = new Error('Invalid firm identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const firm = await Firm.findById(firmId).populate('sharedFirmAccess', 'name slug isActive');
  if (!firm) {
    const error = new Error('Firm not found');
    error.statusCode = 404;
    error.code = 'FIRM_NOT_FOUND';
    throw error;
  }

  return firm.toSafeObject();
}

/**
 * Suspends a firm (disables access for all firm members).
 *
 * @param {string} firmId
 * @returns {Promise<object>}
 */
export async function suspendFirm(firmId) {
  if (!isValidObjectId(firmId)) {
    const error = new Error('Invalid firm identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const firm = await Firm.findById(firmId).populate('sharedFirmAccess', 'name slug isActive');
  if (!firm) {
    const error = new Error('Firm not found');
    error.statusCode = 404;
    error.code = 'FIRM_NOT_FOUND';
    throw error;
  }

  firm.isActive = false;
  await firm.save();

  await recordAuditEvent({
    eventType: AUDIT_EVENTS.FIRM_SUSPENDED,
    firmId: firm._id,
    resourceType: 'firm',
    resourceId: firm._id.toString(),
    action: 'suspend',
    metadata: { slug: firm.slug },
  });

  return firm.toSafeObject();
}

/**
 * Activates a suspended firm.
 *
 * @param {string} firmId
 * @returns {Promise<object>}
 */
export async function activateFirm(firmId) {
  if (!isValidObjectId(firmId)) {
    const error = new Error('Invalid firm identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const firm = await Firm.findById(firmId).populate('sharedFirmAccess', 'name slug isActive');
  if (!firm) {
    const error = new Error('Firm not found');
    error.statusCode = 404;
    error.code = 'FIRM_NOT_FOUND';
    throw error;
  }

  firm.isActive = true;
  await firm.save();

  await recordAuditEvent({
    eventType: AUDIT_EVENTS.FIRM_ACTIVATED,
    firmId: firm._id,
    resourceType: 'firm',
    resourceId: firm._id.toString(),
    action: 'activate',
    metadata: { slug: firm.slug },
  });

  return firm.toSafeObject();
}

/**
 * Updates dedicated Cloudinary configuration for a firm after validating credentials.
 *
 * @param {string} firmId
 * @param {object} params
 * @param {string} params.cloudName
 * @param {string} params.apiKey
 * @param {string} params.apiSecret
 * @returns {Promise<object>}
 */
export async function updateFirmCloudinary(firmId, { cloudName, apiKey, apiSecret }) {
  if (!isValidObjectId(firmId)) {
    const error = new Error('Invalid firm identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  // 1. Verify credentials with Cloudinary ping
  const testRes = await testCloudinaryCredentials({ cloudName, apiKey, apiSecret });
  if (!testRes.success) {
    const error = new Error(`Cloudinary connection test failed: ${testRes.error || 'Invalid credentials'}`);
    error.statusCode = 400;
    error.code = 'INVALID_CLOUDINARY_CREDENTIALS';
    throw error;
  }

  // 2. Persist to firm document
  const firm = await Firm.findById(firmId).populate('sharedFirmAccess', 'name slug isActive');
  if (!firm) {
    const error = new Error('Firm not found');
    error.statusCode = 404;
    error.code = 'FIRM_NOT_FOUND';
    throw error;
  }

  firm.cloudinary = {
    cloudName,
    apiKey,
    apiSecret,
    isConfigured: true,
    configuredAt: new Date(),
  };

  await firm.save();
  return firm.toSafeObject();
}

/**
 * Resets a firm's Cloudinary storage to fallback to platform default.
 *
 * @param {string} firmId
 * @returns {Promise<object>}
 */
export async function resetFirmCloudinary(firmId) {
  if (!isValidObjectId(firmId)) {
    const error = new Error('Invalid firm identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const firm = await Firm.findById(firmId).populate('sharedFirmAccess', 'name slug isActive');
  if (!firm) {
    const error = new Error('Firm not found');
    error.statusCode = 404;
    error.code = 'FIRM_NOT_FOUND';
    throw error;
  }

  firm.cloudinary = {
    cloudName: null,
    apiKey: null,
    apiSecret: null,
    isConfigured: false,
    configuredAt: null,
  };

  await firm.save();
  return firm.toSafeObject();
}

/**
 * Tests connection to Cloudinary for a specific firm (using passed credentials or stored).
 *
 * @param {string} firmId
 * @param {object|null} [inputCredentials]
 * @returns {Promise<{ success: boolean, status?: string, error?: string }>}
 */
export async function testFirmCloudinary(firmId, inputCredentials = null) {
  if (!isValidObjectId(firmId)) {
    const error = new Error('Invalid firm identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  if (inputCredentials?.cloudName && inputCredentials?.apiKey && inputCredentials?.apiSecret) {
    return testCloudinaryCredentials(inputCredentials);
  }

  const firm = await Firm.findById(firmId).select('+cloudinary.apiSecret');
  if (!firm) {
    const error = new Error('Firm not found');
    error.statusCode = 404;
    error.code = 'FIRM_NOT_FOUND';
    throw error;
  }

  if (!firm.cloudinary?.isConfigured || !firm.cloudinary?.apiSecret) {
    return {
      success: false,
      error: 'Firm does not have custom Cloudinary storage configured.',
    };
  }

  return testCloudinaryCredentials({
    cloudName: firm.cloudinary.cloudName,
    apiKey: firm.cloudinary.apiKey,
    apiSecret: firm.cloudinary.apiSecret,
  });
}

/**
 * Updates cross-firm inventory sharing permissions for a firm (SUPER_ADMIN only).
 *
 * @param {string} firmId
 * @param {object} params
 * @param {string[]} params.sharedFirmAccess
 * @param {string|null} [actorUserId]
 * @returns {Promise<object>}
 */
export async function updateFirmSharing(firmId, { sharedFirmAccess = [] }, actorUserId = null) {
  if (!isValidObjectId(firmId)) {
    const error = new Error('Invalid firm identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const firm = await Firm.findById(firmId);
  if (!firm) {
    const error = new Error('Firm not found');
    error.statusCode = 404;
    error.code = 'FIRM_NOT_FOUND';
    throw error;
  }

  // Sanitize IDs and prevent self-reference
  const sanitizedIds = (sharedFirmAccess || [])
    .map((id) => (typeof id === 'string' ? id.trim() : String(id || '')))
    .filter((id) => isValidObjectId(id) && id !== firmId.toString());

  // Verify all target partner firms exist
  if (sanitizedIds.length > 0) {
    const validCount = await Firm.countDocuments({ _id: { $in: sanitizedIds } });
    if (validCount !== sanitizedIds.length) {
      const error = new Error('One or more selected partner firms do not exist');
      error.statusCode = 400;
      error.code = 'INVALID_PARTNER_FIRM';
      throw error;
    }
  }

  firm.sharedFirmAccess = sanitizedIds;
  await firm.save();

  if (actorUserId) {
    await recordAuditEvent({
      eventType: AUDIT_EVENTS.FIRM_SHARING_UPDATED,
      actorUserId,
      firmId,
      resourceType: 'firm',
      resourceId: firm._id.toString(),
      action: 'update',
      metadata: { sharedFirmCount: sanitizedIds.length, sharedFirmAccess: sanitizedIds },
    });
  }

  await firm.populate('sharedFirmAccess', 'name slug isActive');
  return firm.toSafeObject();
}

/**
 * Updates core organization metadata & contact info for a firm (SUPER_ADMIN only).
 *
 * @param {string} firmId
 * @param {object} data
 * @param {string|null} [actorUserId]
 * @returns {Promise<object>}
 */
export async function updateFirm(firmId, data = {}, actorUserId = null) {
  if (!isValidObjectId(firmId)) {
    const error = new Error('Invalid firm identifier format');
    error.statusCode = 400;
    error.code = 'INVALID_IDENTIFIER';
    throw error;
  }

  const firm = await Firm.findById(firmId);
  if (!firm) {
    const error = new Error('Firm not found');
    error.statusCode = 404;
    error.code = 'FIRM_NOT_FOUND';
    throw error;
  }

  if (data.name !== undefined) firm.name = data.name.trim();
  if (data.contactEmail !== undefined) {
    firm.contactEmail = data.contactEmail ? data.contactEmail.trim().toLowerCase() : null;
  }
  if (data.contactPhone !== undefined) {
    firm.contactPhone = data.contactPhone ? data.contactPhone.trim() : null;
  }
  if (data.settings !== undefined) {
    firm.settings = {
      ...firm.settings,
      ...data.settings,
    };
  }

  await firm.save();

  if (actorUserId) {
    await recordAuditEvent({
      eventType: AUDIT_EVENTS.FIRM_UPDATED,
      actorUserId,
      actorRole: ROLES.SUPER_ADMIN,
      firmId,
      resourceType: 'firm',
      resourceId: firm._id.toString(),
      action: 'update',
      metadata: {
        firmName: firm.name,
        hasContactEmail: Boolean(firm.contactEmail),
        hasContactPhone: Boolean(firm.contactPhone),
      },
    });
  }

  await firm.populate('sharedFirmAccess', 'name slug isActive');
  return firm.toSafeObject();
}

export default {
  provisionFirm,
  listFirms,
  getFirmById,
  suspendFirm,
  activateFirm,
  updateFirmCloudinary,
  resetFirmCloudinary,
  testFirmCloudinary,
  updateFirmSharing,
  updateFirm,
};
