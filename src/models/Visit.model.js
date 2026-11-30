/**
 * src/models/Visit.model.js
 *
 * Site Visit & Customer Lead Tracking Model.
 *
 * Invariants:
 *  - firmId is mandatory as the primary multi-tenant fence.
 *  - plotId links the visit to the specific inventory unit (plot/house/rental/agricultural).
 *  - staffId records the specific advisor/staff member who accompanied the customer.
 *  - Strict Advisor Privacy:
 *      * FIRM_ADMIN can query/view all visits across the firm.
 *      * FIRM_STAFF can only query/view/edit their own visits (staffId === user._id).
 */

import mongoose from 'mongoose';
import { ALL_VISIT_STATUSES, VISIT_STATUSES } from '../constants/visitStatus.js';

const visitSchema = new mongoose.Schema(
  {
    firmId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Firm',
      required: [true, 'Owning firmId is required'],
      index: true,
    },

    plotId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Plot',
      required: [true, 'Associated plotId is required'],
      index: true,
    },

    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned staffId is required'],
      index: true,
    },

    customerName: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
      minlength: [2, 'Customer name must be at least 2 characters'],
      maxlength: [120, 'Customer name cannot exceed 120 characters'],
    },

    customerPhone: {
      type: String,
      required: [true, 'Customer phone number is required'],
      trim: true,
      minlength: [7, 'Customer phone must be at least 7 characters'],
      maxlength: [30, 'Customer phone cannot exceed 30 characters'],
    },

    customerEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [120, 'Customer email cannot exceed 120 characters'],
      default: null,
    },

    visitDate: {
      type: Date,
      required: [true, 'Visit date is required'],
      default: Date.now,
      index: true,
    },

    visitTime: {
      type: String,
      trim: true,
      maxlength: [30, 'Visit time cannot exceed 30 characters'],
      default: null,
    },

    status: {
      type: String,
      enum: {
        values: ALL_VISIT_STATUSES,
        message: 'Invalid visit status: {VALUE}',
      },
      default: VISIT_STATUSES.COMPLETED,
      index: true,
    },

    feedback: {
      type: String,
      trim: true,
      maxlength: [1000, 'Customer feedback notes cannot exceed 1000 characters'],
      default: null,
    },

    nextFollowUp: {
      type: Date,
      default: null,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Compound indexes for performant querying
visitSchema.index({ firmId: 1, plotId: 1, visitDate: -1 });
visitSchema.index({ firmId: 1, staffId: 1, visitDate: -1 });
visitSchema.index({ firmId: 1, status: 1 });

/**
 * Returns safe serializable representation of visit record.
 *
 * @returns {object}
 */
visitSchema.methods.toSafeObject = function () {
  const staffPopulated = this.staffId && typeof this.staffId === 'object' && this.staffId.email;
  const plotPopulated = this.plotId && typeof this.plotId === 'object' && this.plotId.plotRef;

  return {
    id: this._id.toString(),
    firmId: this.firmId.toString(),
    plotId: plotPopulated ? this.plotId._id.toString() : this.plotId?.toString(),
    plot: plotPopulated
      ? {
          id: this.plotId._id.toString(),
          plotRef: this.plotId.plotRef || this.plotId.plotId,
          colonyId: this.plotId.colonyId?.toString(),
          category: this.plotId.category,
          houseType: this.plotId.houseType,
          bhk: this.plotId.bhk,
          size: this.plotId.size,
          sizeUnit: this.plotId.sizeUnit,
          rate: this.plotId.rate,
          currency: this.plotId.currency,
        }
      : null,
    staffId: staffPopulated ? this.staffId._id.toString() : this.staffId?.toString(),
    staff: staffPopulated
      ? {
          id: this.staffId._id.toString(),
          name: [this.staffId.firstName, this.staffId.lastName].filter(Boolean).join(' ') || this.staffId.email,
          email: this.staffId.email,
          role: this.staffId.role,
        }
      : null,
    customerName: this.customerName,
    customerPhone: this.customerPhone,
    customerEmail: this.customerEmail || null,
    visitDate: this.visitDate,
    visitTime: this.visitTime || null,
    status: this.status,
    feedback: this.feedback || null,
    nextFollowUp: this.nextFollowUp || null,
    createdBy: this.createdBy ? this.createdBy.toString() : null,
    updatedBy: this.updatedBy ? this.updatedBy.toString() : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Visit = mongoose.model('Visit', visitSchema);
export default Visit;

