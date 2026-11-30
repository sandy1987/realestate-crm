/**
 * frontend/lib/api/visits.ts
 *
 * API client methods for Site Visit & Customer Lead Tracking.
 */

import { apiClient, ApiResponseResult } from './client';
import {
  Visit,
  CreateVisitInput,
  UpdateVisitInput,
  VisitQueryParams,
  VisitStats,
} from '@/types/visit';

export const visitsApi = {
  /**
   * Lists visits with optional filtering by plot, staff, status, date range, or customer search.
   */
  async listVisits(params?: VisitQueryParams): Promise<ApiResponseResult<Visit[]>> {
    return apiClient.get<Visit[]>('/visits', {
      params: params as Record<string, string | number | boolean | undefined | null>,
    });
  },

  /**
   * Retrieves visits specifically linked to a given plot.
   */
  async listPlotVisits(plotId: string, params?: VisitQueryParams): Promise<ApiResponseResult<Visit[]>> {
    return apiClient.get<Visit[]>(`/visits/plot/${plotId}`, {
      params: params as Record<string, string | number | boolean | undefined | null>,
    });
  },

  /**
   * Retrieves a single visit record by ID.
   */
  async getVisit(visitId: string): Promise<Visit> {
    const res = await apiClient.get<Visit>(`/visits/${visitId}`);
    return res.data;
  },

  /**
   * Creates a new site visit record.
   */
  async createVisit(data: CreateVisitInput): Promise<Visit> {
    const res = await apiClient.post<Visit>('/visits', data);
    return res.data;
  },

  /**
   * Updates an existing visit record.
   */
  async updateVisit(visitId: string, data: UpdateVisitInput): Promise<Visit> {
    const res = await apiClient.patch<Visit>(`/visits/${visitId}`, data);
    return res.data;
  },

  /**
   * Deletes a visit record (FIRM_ADMIN only).
   */
  async deleteVisit(visitId: string): Promise<{ success: boolean; message: string }> {
    const res = await apiClient.delete<{ success: boolean; message: string }>(`/visits/${visitId}`);
    return res.data;
  },

  /**
   * Fetches KPI summary metrics for dashboard cards.
   */
  async getStats(): Promise<VisitStats> {
    const res = await apiClient.get<VisitStats>('/visits/stats');
    return res.data;
  },
};

