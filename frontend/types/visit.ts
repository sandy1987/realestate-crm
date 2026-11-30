/**
 * frontend/types/visit.ts
 *
 * Types for Site Visit & Customer Lead Tracking.
 */

export type VisitStatus =
  | 'SCHEDULED'
  | 'COMPLETED'
  | 'INTERESTED'
  | 'NEGOTIATION'
  | 'BOOKED'
  | 'CANCELLED'
  | 'NOT_INTERESTED';

export interface VisitPlotSummary {
  id: string;
  plotRef: string;
  colonyId?: string;
  category?: string;
  houseType?: string;
  bhk?: string;
  size?: number;
  sizeUnit?: string;
  rate?: number;
  currency?: string;
}

export interface VisitStaffSummary {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface Visit {
  id: string;
  firmId: string;
  plotId: string;
  plot?: VisitPlotSummary | null;
  staffId: string;
  staff?: VisitStaffSummary | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  visitDate: string;
  visitTime?: string | null;
  status: VisitStatus;
  feedback?: string | null;
  nextFollowUp?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVisitInput {
  plotId: string;
  staffId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  visitDate?: string;
  visitTime?: string | null;
  status?: VisitStatus;
  feedback?: string | null;
  nextFollowUp?: string | null;
}

export interface UpdateVisitInput {
  plotId?: string;
  staffId?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string | null;
  visitDate?: string;
  visitTime?: string | null;
  status?: VisitStatus;
  feedback?: string | null;
  nextFollowUp?: string | null;
}

export interface VisitQueryParams {
  page?: number;
  limit?: number;
  plotId?: string;
  staffId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  sortBy?: 'visitDate' | 'createdAt' | 'customerName' | 'status';
  sortOrder?: 'asc' | 'desc';
}

export interface VisitStats {
  total: number;
  scheduled: number;
  completed: number;
  interested: number;
  negotiation: number;
  booked: number;
  cancelled: number;
}

