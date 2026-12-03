/**
 * src/services/plot.service.js
 *
 * Plot listing and management service.
 * Enforces firm scoping, colony ownership verification,
 * video URL / provider validation against firm settings,
 * whitelisted sorting, and pagination boundaries.
 */

import { Plot } from '../models/Plot.model.js';
import { Colony } from '../models/Colony.model.js';
import { Firm } from '../models/Firm.model.js';
import { isValidObjectId } from '../utils/objectId.js';
import { parsePagination, buildPaginationMeta } from '../utils/paginate.js';
import { validateVideoUrl } from '../utils/video.js';
import { recordAuditEvent } from './audit.service.js';
import { AUDIT_EVENTS } from '../constants/auditEvents.js';

function escapeRegex(str) {
  return typeof str === 'string' ? str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
}

let plotRefIndexMigrated = false;
async function ensurePlotRefPartialIndex() {
  if (plotRefIndexMigrated) return;
  plotRefIndexMigrated = true;
  try {
    const indexes = await Plot.collection.indexes();
    const legacy = indexes.find(
      (idx) => idx.name === 'firmId_1_plotRef_1' && !idx.partialFilterExpression
    );
    if (legacy) {
      await Plot.collection.dropIndex('firmId_1_plotRef_1');
      await Plot.syncIndexes();
    }
  } catch {
    // Safe fallback if collection does not exist yet
  }
}

/**
 * Creates a new plot within the authenticated firm.
 */
export async function createPlot({ firmId, data, userId, firmSettings }) {
  await ensurePlotRefPartialIndex();

  const rawRef = (data.plotRef || data.plotId || '').trim();
  const plotRef = rawRef || null;

  // Enforce firm-scoped uniqueness only when a plotRef is provided
  if (plotRef) {
    const existing = await Plot.findOne({ firmId, plotRef });
    if (existing) {
      const error = new Error(`Plot with reference '${plotRef}' already exists in your firm`);
      error.statusCode = 409;
      error.code = 'PLOT_REF_CONFLICT';
      throw error;
    }
  }

  // If colonyId is specified, verify it belongs to this exact firm and is active
  if (data.colonyId) {
    if (!isValidObjectId(data.colonyId)) {
      const error = new Error('Invalid colonyId format');
      error.statusCode = 400;
      error.code = 'INVALID_COLONY';
      throw error;
    }

    const colony = await Colony.findOne({
      _id: data.colonyId,
      firmId,
      isActive: true,
    });

    if (!colony) {
      const error = new Error('Colony does not exist or does not belong to your firm');
      error.statusCode = 400;
      error.code = 'INVALID_COLONY';
      throw error;
    }
  }

  // Handle video URL and provider validation if provided
  let videoData = null;
  const rawUrl = data.videoUrl || data.video?.url;
  const rawProvider = data.videoProvider || data.video?.provider || null;

  if (rawUrl) {
    const rawAllowed = firmSettings?.allowedVideoProviders || ['youtube', 'vimeo'];
    const allowed = Array.from(new Set([...rawAllowed, 'cloudinary']));
    const videoCheck = validateVideoUrl(rawUrl, rawProvider, allowed);

    if (!videoCheck.valid) {
      const error = new Error(videoCheck.error || 'Invalid video URL or provider');
      error.statusCode = 400;
      error.code = 'INVALID_VIDEO_URL';
      throw error;
    }

    videoData = {
      url: rawUrl.trim(),
      provider: videoCheck.provider,
      publicId: data.video?.publicId || null,
    };
  }

  // Format images array
  const images = Array.isArray(data.images)
    ? data.images.map((img, idx) => {
        if (typeof img === 'string') {
          return { url: img, publicId: null, caption: null, order: idx };
        }
        return {
          url: img.url,
          publicId: img.publicId || null,
          caption: img.caption || null,
          order: img.order !== undefined ? img.order : idx,
        };
      })
    : [];

  const plot = new Plot({
    firmId,
    plotRef,
    colonyId: data.colonyId || null,
    plotDate: data.plotDate ? new Date(data.plotDate) : null,
    size: data.size,
    sizeUnit: data.sizeUnit,
    dimensions: data.dimensions ? data.dimensions.trim() : null,
    rate: data.rate,
    rateType: data.rateType || 'total',
    currency: data.currency || firmSettings?.defaultCurrency || 'INR',
    description: data.description ?? null,
    status: data.status || 'available',
    category: data.category || 'plot',
    rentalType: data.rentalType || null,
    furnishing: data.furnishing || null,
    securityDeposit: data.securityDeposit !== undefined ? data.securityDeposit : null,
    availableFrom: data.availableFrom ? new Date(data.availableFrom) : null,
    preferredTenant: data.preferredTenant || null,
    listingType: data.listingType || 'sale',
    waterSource: data.waterSource || null,
    roadAccess: data.roadAccess || null,
    electricity: data.electricity || null,
    fencing: data.fencing || null,
    soilType: data.soilType || null,
    houseType: data.houseType || null,
    bhk: data.bhk || null,
    societyName: data.societyName || null,
    floorNo: data.floorNo || null,
    totalFloors: data.totalFloors !== undefined ? data.totalFloors : null,
    bathrooms: data.bathrooms !== undefined ? data.bathrooms : null,
    balconies: data.balconies !== undefined ? data.balconies : null,
    builtUpArea: data.builtUpArea !== undefined ? data.builtUpArea : null,
    plotArea: data.plotArea !== undefined ? data.plotArea : null,
    parking: data.parking || null,
    lift: data.lift !== undefined ? data.lift : null,
    constructionStatus: data.constructionStatus || null,
    facing: data.facing || null,
    images,
    videoUrl: videoData?.url || null,
    videoProvider: videoData?.provider || null,
    video: videoData || { url: null, provider: null, publicId: null },
    isActive: data.isActive !== undefined ? data.isActive : true,
    createdBy: userId,
    updatedBy: userId,
  });

  await plot.save();

  await recordAuditEvent({
    eventType: AUDIT_EVENTS.PLOT_CREATED,
    actorUserId: userId,
    firmId,
    resourceType: 'plot',
    resourceId: plot._id.toString(),
    action: 'create',
    metadata: { plotRef: plot.plotRef, colonyId: plot.colonyId ? plot.colonyId.toString() : null },
  });

  await plot.populate('createdBy', 'firstName lastName email phone role');
  return plot.toSafeObject();
}

/**
 * Lists plots within the authenticated firm with whitelisted sorting, pagination, and multi-field filters.
 * Staff members (FIRM_STAFF) are strictly scoped to only view plots they registered (createdBy === user.id).
 * Firm Administrators can see all plots and optionally filter by advisor.
 */
export async function listPlots({ firmId, query = {}, user = null }) {
  const allowedSortFields = [
    'createdAt',
    'plotDate',
    'rate',
    'size',
    'plotRef',
    'status',
    'updatedAt',
  ];

  const { page, limit, skip, sortBy, sortOrder } = parsePagination(query, allowedSortFields);

  const filter = {};

  // Cross-Firm Sharing Scoping:
  // If user is FIRM_ADMIN and SuperAdmin has granted sharedFirmAccess, allow viewing partner firm listings
  let accessibleFirmIds = [firmId];
  if (user && user.role === 'FIRM_ADMIN') {
    const currentFirm = await Firm.findById(firmId).select('sharedFirmAccess');
    if (currentFirm?.sharedFirmAccess && currentFirm.sharedFirmAccess.length > 0) {
      accessibleFirmIds = [firmId, ...currentFirm.sharedFirmAccess];
    }
  }

  // Determine firm filtering based on user role and optional sourceScope query ('all' | 'own' | 'partner')
  if (user && user.role === 'FIRM_STAFF') {
    // FIRM_STAFF is strictly locked to their own firm and their own records
    filter.firmId = firmId;
    filter.createdBy = user.id;
  } else {
    // FIRM_ADMIN logic
    if (query.sourceScope === 'own') {
      filter.firmId = firmId;
    } else if (query.sourceScope === 'partner' && accessibleFirmIds.length > 1) {
      const partnerIds = accessibleFirmIds.filter((id) => id.toString() !== firmId.toString());
      filter.firmId = { $in: partnerIds };
    } else if (accessibleFirmIds.length > 1) {
      filter.firmId = { $in: accessibleFirmIds };
    } else {
      filter.firmId = firmId;
    }

    if (query.advisorId || query.createdBy) {
      // Admin filtering by a specific advisor/creator
      const targetAdvisor = (query.advisorId || query.createdBy).trim();
      if (isValidObjectId(targetAdvisor)) {
        filter.createdBy = targetAdvisor;
      }
    }
  }

  // Category filter: 'plot' | 'rental' | 'agricultural' | 'all'
  // Note: For existing plots in the database that were created before the category field was added,
  // MongoDB { category: { $in: ['plot', null] } } ensures 100% backward compatibility.
  if (query.category && query.category !== 'all') {
    if (query.category === 'plot') {
      filter.category = { $in: ['plot', null] };
    } else {
      filter.category = query.category;
    }
  }

  // Specialized rentalType & listingType filters
  if (query.rentalType) {
    filter.rentalType = query.rentalType;
  }
  if (query.listingType) {
    filter.listingType = query.listingType;
  }
  if (query.houseType) {
    filter.houseType = query.houseType;
  }
  if (query.bhk) {
    filter.bhk = query.bhk;
  }

  // Text search (matches plotRef, description, societyName, houseType, and colony name/city)
  if (query.search) {
    const searchRegex = new RegExp(escapeRegex(query.search), 'i');

    // Find colonies within the firm matching the search query
    const matchingColonies = await Colony.find({
      firmId,
      $or: [
        { name: searchRegex },
        { city: searchRegex },
      ],
    }).select('_id');
    const matchingColonyIds = matchingColonies.map((c) => c._id);

    filter.$or = [
      { plotRef: searchRegex },
      { description: searchRegex },
      { societyName: searchRegex },
      { houseType: searchRegex },
    ];

    if (matchingColonyIds.length > 0) {
      filter.$or.push({ colonyId: { $in: matchingColonyIds } });
    }
  }

  // Exact or partial plotRef filter
  if (query.plotRef || query.plotId) {
    const ref = (query.plotRef || query.plotId).trim();
    filter.plotRef = new RegExp(`^${escapeRegex(ref)}$`, 'i');
  }

  // Colony filter
  if (query.colonyId) {
    if (isValidObjectId(query.colonyId)) {
      filter.colonyId = query.colonyId;
    }
  }

  // Status filter
  if (query.status) {
    filter.status = query.status;
  }

  // Active status filter
  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === 'true' || query.isActive === true;
  }

  // Rate type filter
  if (query.rateType) {
    filter.rateType = query.rateType;
  }

  // Size numeric range
  if (query.sizeMin !== undefined || query.sizeMax !== undefined) {
    filter.size = {};
    if (query.sizeMin !== undefined && !isNaN(Number(query.sizeMin))) {
      filter.size.$gte = Number(query.sizeMin);
    }
    if (query.sizeMax !== undefined && !isNaN(Number(query.sizeMax))) {
      filter.size.$lte = Number(query.sizeMax);
    }
  }

  // Rate numeric range (evaluates Total Property Value: calculates rate * size for per_unit, and rate for total)
  if (query.rateMin !== undefined || query.rateMax !== undefined) {
    const min = query.rateMin !== undefined && !isNaN(Number(query.rateMin)) ? Number(query.rateMin) : null;
    const max = query.rateMax !== undefined && !isNaN(Number(query.rateMax)) ? Number(query.rateMax) : null;

    // Expression to safely extract a numeric rate value from numbers or string rates like "500000(fixed)"
    const numericRateExpr = {
      $convert: {
        input: {
          $let: {
            vars: {
              match: {
                $regexFind: {
                  input: { $toString: { $ifNull: ['$rate', 0] } },
                  regex: '[0-9]+(?:\\.[0-9]+)?',
                },
              },
            },
            in: { $ifNull: ['$$match.match', '0'] },
          },
        },
        to: 'double',
        onError: 0,
        onNull: 0,
      },
    };

    // Calculate effective total price: (rate * size) if per_unit, else rate
    const effectiveTotalExpr = {
      $cond: {
        if: { $eq: ['$rateType', 'per_unit'] },
        then: {
          $multiply: [
            numericRateExpr,
            { $convert: { input: { $ifNull: ['$size', 1] }, to: 'double', onError: 1, onNull: 1 } },
          ],
        },
        else: numericRateExpr,
      },
    };

    const exprConditions = [];
    if (min !== null) {
      exprConditions.push({ $gte: [effectiveTotalExpr, min] });
    }
    if (max !== null) {
      exprConditions.push({ $lte: [effectiveTotalExpr, max] });
    }

    if (exprConditions.length > 0) {
      if (!filter.$and) {
        filter.$and = [];
      }
      filter.$and.push({ $expr: { $and: exprConditions } });
    }
  }

  // Date range filter
  if (query.plotDateFrom || query.plotDateTo) {
    filter.plotDate = {};
    if (query.plotDateFrom) {
      const fromDate = new Date(query.plotDateFrom);
      if (!isNaN(fromDate.getTime())) {
        filter.plotDate.$gte = fromDate;
      }
    }
    if (query.plotDateTo) {
      const toDate = new Date(query.plotDateTo);
      if (!isNaN(toDate.getTime())) {
        filter.plotDate.$lte = toDate;
      }
    }
  }

  const [total, items] = await Promise.all([
    Plot.countDocuments(filter),
    Plot.find(filter)
      .populate('createdBy', 'firstName lastName email phone role')
      .populate('firmId', 'name slug')
      .sort({ [sortBy]: sortOrder === 'asc' ? 1 : -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return {
    items: items.map((plot) => plot.toSafeObject()),
    meta: buildPaginationMeta(total, page, limit),
  };
}

/**
 * Retrieves a single plot by database resource ID, strictly scoped to the authenticated firm or SuperAdmin-shared partner firms.
 */
export async function getPlotById({ plotId, firmId, user = null }) {
  if (!isValidObjectId(plotId)) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  let allowedFirmIds = [firmId];
  if (user && user.role === 'FIRM_ADMIN') {
    const currentFirm = await Firm.findById(firmId).select('sharedFirmAccess');
    if (currentFirm?.sharedFirmAccess && currentFirm.sharedFirmAccess.length > 0) {
      allowedFirmIds = [firmId, ...currentFirm.sharedFirmAccess];
    }
  }

  const query = { _id: plotId, firmId: { $in: allowedFirmIds } };
  if (user && user.role === 'FIRM_STAFF') {
    query.createdBy = user.id;
    query.firmId = firmId;
  }

  const plot = await Plot.findOne(query)
    .populate('createdBy', 'firstName lastName email phone role')
    .populate('firmId', 'name slug');

  if (!plot) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  return plot.toSafeObject();
}

/**
 * Updates an existing plot within the authenticated firm.
 */
export async function updatePlot({ plotId, firmId, data, userId, firmSettings, user = null }) {
  if (!isValidObjectId(plotId)) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  const query = { _id: plotId, firmId };
  if (user && user.role === 'FIRM_STAFF') {
    query.createdBy = user.id;
  }

  const plot = await Plot.findOne(query);
  if (!plot) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  // If updating plotRef or plotId, ensure uniqueness within this firm when non-empty
  if (data.plotRef !== undefined || data.plotId !== undefined) {
    await ensurePlotRefPartialIndex();
    const targetRef = (data.plotRef || data.plotId || '').trim();
    if (!targetRef) {
      plot.plotRef = null;
    } else if (targetRef !== plot.plotRef) {
      const existing = await Plot.findOne({
        firmId,
        plotRef: targetRef,
        _id: { $ne: plotId },
      });

      if (existing) {
        const error = new Error(`Plot with reference '${targetRef}' already exists in your firm`);
        error.statusCode = 409;
        error.code = 'PLOT_REF_CONFLICT';
        throw error;
      }
      plot.plotRef = targetRef;
    }
  }

  // If colonyId is being updated, verify it belongs to this firm
  if (data.colonyId !== undefined) {
    if (data.colonyId === null) {
      plot.colonyId = null;
    } else {
      if (!isValidObjectId(data.colonyId)) {
        const error = new Error('Invalid colonyId format');
        error.statusCode = 400;
        error.code = 'INVALID_COLONY';
        throw error;
      }

      const colony = await Colony.findOne({
        _id: data.colonyId,
        firmId,
        isActive: true,
      });

      if (!colony) {
        const error = new Error('Colony does not exist or does not belong to your firm');
        error.statusCode = 400;
        error.code = 'INVALID_COLONY';
        throw error;
      }
      plot.colonyId = data.colonyId;
    }
  }

  // If video is being updated
  const newUrl = data.videoUrl !== undefined ? data.videoUrl : data.video?.url;
  const newProvider = data.videoProvider !== undefined ? data.videoProvider : data.video?.provider;

  if (newUrl !== undefined) {
    if (newUrl) {
      const rawAllowed = firmSettings?.allowedVideoProviders || ['youtube', 'vimeo'];
      const allowed = Array.from(new Set([...rawAllowed, 'cloudinary']));
      const videoCheck = validateVideoUrl(newUrl, newProvider, allowed);

      if (!videoCheck.valid) {
        const error = new Error(videoCheck.error || 'Invalid video URL or provider');
        error.statusCode = 400;
        error.code = 'INVALID_VIDEO_URL';
        throw error;
      }

      plot.videoUrl = newUrl.trim();
      plot.videoProvider = videoCheck.provider;
      plot.video = {
        url: newUrl.trim(),
        provider: videoCheck.provider,
        publicId: data.video?.publicId || plot.video?.publicId || null,
      };
    } else {
      plot.videoUrl = null;
      plot.videoProvider = null;
      plot.video = { url: null, provider: null, publicId: null };
    }
  }

  if (data.images !== undefined) {
    plot.images = Array.isArray(data.images)
      ? data.images.map((img, idx) => {
          if (typeof img === 'string') {
            return { url: img, publicId: null, caption: null, order: idx };
          }
          return {
            url: img.url,
            publicId: img.publicId || null,
            caption: img.caption || null,
            order: img.order !== undefined ? img.order : idx,
          };
        })
      : [];
  }

  if (data.plotDate !== undefined) {
    plot.plotDate = data.plotDate ? new Date(data.plotDate) : null;
  }
  if (data.size !== undefined) plot.size = data.size;
  if (data.sizeUnit !== undefined) plot.sizeUnit = data.sizeUnit;
  if (data.dimensions !== undefined) plot.dimensions = data.dimensions ? data.dimensions.trim() : null;
  if (data.rate !== undefined) plot.rate = data.rate;
  if (data.rateType !== undefined) plot.rateType = data.rateType;
  if (data.currency !== undefined) plot.currency = data.currency;
  if (data.description !== undefined) plot.description = data.description;
  if (data.status !== undefined) plot.status = data.status;
  if (data.category !== undefined) plot.category = data.category;
  if (data.rentalType !== undefined) plot.rentalType = data.rentalType;
  if (data.furnishing !== undefined) plot.furnishing = data.furnishing;
  if (data.securityDeposit !== undefined) plot.securityDeposit = data.securityDeposit;
  if (data.availableFrom !== undefined) plot.availableFrom = data.availableFrom ? new Date(data.availableFrom) : null;
  if (data.preferredTenant !== undefined) plot.preferredTenant = data.preferredTenant;
  if (data.listingType !== undefined) plot.listingType = data.listingType;
  if (data.waterSource !== undefined) plot.waterSource = data.waterSource;
  if (data.roadAccess !== undefined) plot.roadAccess = data.roadAccess;
  if (data.electricity !== undefined) plot.electricity = data.electricity;
  if (data.fencing !== undefined) plot.fencing = data.fencing;
  if (data.soilType !== undefined) plot.soilType = data.soilType;
  if (data.houseType !== undefined) plot.houseType = data.houseType;
  if (data.bhk !== undefined) plot.bhk = data.bhk;
  if (data.societyName !== undefined) plot.societyName = data.societyName;
  if (data.floorNo !== undefined) plot.floorNo = data.floorNo;
  if (data.totalFloors !== undefined) plot.totalFloors = data.totalFloors;
  if (data.bathrooms !== undefined) plot.bathrooms = data.bathrooms;
  if (data.balconies !== undefined) plot.balconies = data.balconies;
  if (data.builtUpArea !== undefined) plot.builtUpArea = data.builtUpArea;
  if (data.plotArea !== undefined) plot.plotArea = data.plotArea;
  if (data.parking !== undefined) plot.parking = data.parking;
  if (data.lift !== undefined) plot.lift = data.lift;
  if (data.constructionStatus !== undefined) plot.constructionStatus = data.constructionStatus;
  if (data.facing !== undefined) plot.facing = data.facing;
  if (data.isActive !== undefined) plot.isActive = data.isActive;

  plot.updatedBy = userId;
  await plot.save();

  await recordAuditEvent({
    eventType: AUDIT_EVENTS.PLOT_UPDATED,
    actorUserId: userId,
    firmId,
    resourceType: 'plot',
    resourceId: plot._id.toString(),
    action: 'update',
    metadata: { plotRef: plot.plotRef },
  });

  await plot.populate('createdBy', 'firstName lastName email phone role');
  return plot.toSafeObject();
}

/**
 * Deactivates a plot (soft deletion).
 */
export async function deactivatePlot({ plotId, firmId, userId, user = null }) {
  if (!isValidObjectId(plotId)) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  const query = { _id: plotId, firmId };
  if (user && user.role === 'FIRM_STAFF') {
    query.createdBy = user.id;
  }

  const plot = await Plot.findOne(query);
  if (!plot) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  plot.isActive = false;
  plot.updatedBy = userId;
  await plot.save();

  await recordAuditEvent({
    eventType: AUDIT_EVENTS.PLOT_DELETED,
    actorUserId: userId,
    firmId,
    resourceType: 'plot',
    resourceId: plot._id.toString(),
    action: 'deactivate',
    metadata: { plotRef: plot.plotRef },
  });

  await plot.populate('createdBy', 'firstName lastName email phone role');
  return plot.toSafeObject();
}

/**
 * Generates formatted marketing details and shareable WhatsApp URLs for a plot.
 * Strictly guarantees that private owner/source details are NEVER included.
 *
 * @param {object} params
 * @param {string} params.plotId - Database resource ID of the plot
 * @param {string|mongoose.Types.ObjectId} params.firmId - Authenticated firm tenant ID
 * @param {string|mongoose.Types.ObjectId} [params.userId] - Optional authenticated user ID for audit logging
 */
export async function getPlotWhatsAppShare({ plotId, firmId, userId, user = null }) {
  if (!isValidObjectId(plotId)) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  const query = { _id: plotId, firmId };
  if (user && user.role === 'FIRM_STAFF') {
    query.createdBy = user.id;
  }

  const plot = await Plot.findOne(query);
  if (!plot) {
    const error = new Error('Plot not found');
    error.statusCode = 404;
    error.code = 'PLOT_NOT_FOUND';
    throw error;
  }

  // Fetch optional colony and firm in parallel for complete public marketing presentation
  const [colony, firm] = await Promise.all([
    plot.colonyId ? Colony.findOne({ _id: plot.colonyId, firmId }) : null,
    Firm.findById(firmId),
  ]);

  const colonyName = colony
    ? `${colony.name}${colony.city ? `, ${colony.city}` : colony.location ? `, ${colony.location}` : ''}`
    : 'Direct / Independent';

  const sizeStr = plot.dimensions
    ? `${plot.size} ${(plot.sizeUnit || 'sqft').toUpperCase()} (Dimensions: ${plot.dimensions})`
    : `${plot.size} ${(plot.sizeUnit || 'sqft').toUpperCase()}`;

  let rateStr = 'Contact for Price';
  if (plot.rate !== undefined && plot.rate !== null && plot.rate !== '') {
    const isNum = !isNaN(Number(plot.rate));
    if (isNum) {
      const currency = plot.currency || 'INR';
      const formattedRate = Number(plot.rate).toLocaleString('en-IN');
      rateStr = plot.rateType === 'per_unit'
        ? `${currency} ${formattedRate} / ${plot.sizeUnit || 'sqft'}`
        : `${currency} ${formattedRate} (Total)`;
    } else {
      rateStr = String(plot.rate);
    }
  }

  const statusStr = (plot.status || 'available').toUpperCase();
  const videoUrl = plot.videoUrl || plot.video?.url;

  // Build clean, professional WhatsApp formatted message
  const lines = [
    '🏡 *PLOT SPECIFICATION & DETAILS* 🏡',
    '━━━━━━━━━━━━━━━━━━━━━━━━━',
    `📍 *Location / Colony:* ${colonyName}`,
    `🏷️ *Plot Reference:* ${plot.plotRef}`,
    `📐 *Area / Size:* ${sizeStr}`,
    `💰 *Price / Rate:* ${rateStr}`,
    `⚡ *Status:* ${statusStr}`,
  ];

  if (plot.description && plot.description.trim()) {
    lines.push(`📝 *Description:* ${plot.description.trim()}`);
  }

  if (videoUrl) {
    lines.push(`🎥 *Video Walkthrough:* ${videoUrl.trim()}`);
  }

  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━');

  if (firm) {
    lines.push(`🏢 *Offered By:* ${firm.name}`);
    if (firm.contactPhone) {
      lines.push(`📞 *Call / WhatsApp:* ${firm.contactPhone}`);
    } else if (firm.contactEmail) {
      lines.push(`✉️ *Email:* ${firm.contactEmail}`);
    }
  }

  const messageText = lines.join('\n');
  const encodedText = encodeURIComponent(messageText);

  // WhatsApp Web & universal API links (without hardcoded phone so user can choose any contact)
  const whatsappWebUrl = `https://web.whatsapp.com/send?text=${encodedText}`;
  const whatsappApiUrl = `https://api.whatsapp.com/send?text=${encodedText}`;

  // Emit audit log if userId is present
  if (userId) {
    try {
      await recordAuditEvent({
        eventType: AUDIT_EVENTS.PLOT_SHARED_WHATSAPP,
        actorUserId: userId,
        firmId,
        resourceType: 'plot',
        resourceId: plot._id.toString(),
        action: 'share_whatsapp',
        metadata: {
          plotRef: plot.plotRef,
          channel: 'whatsapp',
        },
      });
    } catch {
      // Non-blocking
    }
  }

  return {
    plotId: plot._id.toString(),
    plotRef: plot.plotRef,
    messageText,
    whatsappWebUrl,
    whatsappApiUrl,
  };
}

export default {
  createPlot,
  listPlots,
  getPlotById,
  updatePlot,
  deactivatePlot,
  getPlotWhatsAppShare,
};
