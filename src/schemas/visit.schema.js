/**
 * src/schemas/visit.schema.js
 *
 * Zod validation schemas for Site Visit tracking.
 */

import { z } from 'zod';
import { ALL_VISIT_STATUSES } from '../constants/visitStatus.js';

export const createVisitSchema = z.object({
  plotId: z
    .string({ required_error: 'Plot ID is required' })
    .trim()
    .min(1, 'Plot ID cannot be empty'),

  staffId: z
    .string()
    .trim()
    .min(1)
    .optional(),

  customerName: z
    .string({ required_error: 'Customer name is required' })
    .trim()
    .min(2, 'Customer name must be at least 2 characters')
    .max(120, 'Customer name cannot exceed 120 characters'),

  customerPhone: z
    .string({ required_error: 'Customer phone is required' })
    .trim()
    .min(7, 'Customer phone must be at least 7 characters')
    .max(30, 'Customer phone cannot exceed 30 characters'),

  customerEmail: z
    .string()
    .trim()
    .email('Invalid email address format')
    .optional()
    .nullable(),

  visitDate: z
    .union([z.string().datetime(), z.string().date(), z.string()])
    .optional(),

  visitTime: z
    .string()
    .trim()
    .max(30, 'Visit time cannot exceed 30 characters')
    .optional()
    .nullable(),

  status: z
    .enum(ALL_VISIT_STATUSES)
    .optional(),

  feedback: z
    .string()
    .trim()
    .max(1000, 'Feedback cannot exceed 1000 characters')
    .optional()
    .nullable(),

  nextFollowUp: z
    .union([z.string().datetime(), z.string().date(), z.string()])
    .optional()
    .nullable(),
});

export const updateVisitSchema = z.object({
  plotId: z
    .string()
    .trim()
    .min(1)
    .optional(),

  staffId: z
    .string()
    .trim()
    .min(1)
    .optional(),

  customerName: z
    .string()
    .trim()
    .min(2, 'Customer name must be at least 2 characters')
    .max(120, 'Customer name cannot exceed 120 characters')
    .optional(),

  customerPhone: z
    .string()
    .trim()
    .min(7, 'Customer phone must be at least 7 characters')
    .max(30, 'Customer phone cannot exceed 30 characters')
    .optional(),

  customerEmail: z
    .string()
    .trim()
    .email('Invalid email address format')
    .optional()
    .nullable(),

  visitDate: z
    .union([z.string().datetime(), z.string().date(), z.string()])
    .optional(),

  visitTime: z
    .string()
    .trim()
    .max(30, 'Visit time cannot exceed 30 characters')
    .optional()
    .nullable(),

  status: z
    .enum(ALL_VISIT_STATUSES)
    .optional(),

  feedback: z
    .string()
    .trim()
    .max(1000, 'Feedback cannot exceed 1000 characters')
    .optional()
    .nullable(),

  nextFollowUp: z
    .union([z.string().datetime(), z.string().date(), z.string()])
    .optional()
    .nullable(),
});

export const queryVisitsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  plotId: z.string().trim().optional(),
  staffId: z.string().trim().optional(),
  status: z.string().trim().optional(),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
  search: z.string().trim().optional(),
  sortBy: z.enum(['visitDate', 'createdAt', 'customerName', 'status']).default('visitDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

