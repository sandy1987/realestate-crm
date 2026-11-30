'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/lib/context/AuthContext';
import { visitsApi } from '@/lib/api/visits';
import { Visit, VisitStatus } from '@/types/visit';
import { Plot } from '@/types/plot';
import { Dialog, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Loading';
import { EmptyState } from '@/components/ui/EmptyState';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/Table';
import { VisitFormModal } from './VisitFormModal';
import {
  Calendar,
  Plus,
  Clock,
  Phone,
  Edit2,
  Trash2,
  RotateCw,
  AlertCircle,
  CalendarCheck,
} from 'lucide-react';

interface PlotVisitsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plot: Plot | null;
}

export function getVisitStatusBadge(status: VisitStatus) {
  switch (status) {
    case 'SCHEDULED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
          Scheduled
        </span>
      );
    case 'COMPLETED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-green-50 text-green-700 border border-green-200">
          Completed
        </span>
      );
    case 'INTERESTED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
          Interested
        </span>
      );
    case 'NEGOTIATION':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
          Negotiation
        </span>
      );
    case 'BOOKED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
          Deal Booked
        </span>
      );
    case 'CANCELLED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
          Cancelled
        </span>
      );
    case 'NOT_INTERESTED':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-red-50 text-red-700 border border-red-200">
          Not Interested
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
          {status}
        </span>
      );
  }
}

export function PlotVisitsModal({ open, onOpenChange, plot }: PlotVisitsModalProps) {
  const { user } = useAuth();
  const isFirmAdmin = user?.role === 'FIRM_ADMIN';

  const [visits, setVisits] = useState<Visit[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [selectedVisitForEdit, setSelectedVisitForEdit] = useState<Visit | null>(null);

  const fetchVisits = useCallback(async () => {
    if (!plot) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await visitsApi.listPlotVisits(plot.id, { limit: 100, sortBy: 'visitDate', sortOrder: 'desc' });
      setVisits(res.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load visits.');
    } finally {
      setIsLoading(false);
    }
  }, [plot]);

  useEffect(() => {
    let isMounted = true;
    async function sync() {
      await Promise.resolve();
      if (isMounted && open && plot) {
        void fetchVisits();
      }
    }
    void sync();
    return () => {
      isMounted = false;
    };
  }, [open, plot, fetchVisits]);

  const handleDelete = async (visitId: string) => {
    if (!confirm('Are you sure you want to delete this visit record?')) return;
    try {
      await visitsApi.deleteVisit(visitId);
      void fetchVisits();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to delete visit.');
    }
  };

  if (!plot) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <div className="max-w-3xl">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle className="flex items-center gap-2">
                  <CalendarCheck className="h-5 w-5 text-indigo-600" />
                  Site Visits &amp; Customer History
                </DialogTitle>
                <DialogDescription>
                  Property: <span className="font-semibold text-slate-800">{plot.plotRef || plot.plotId}</span>
                  <span className="capitalize ml-1.5 text-indigo-600">({plot.category})</span>
                </DialogDescription>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setSelectedVisitForEdit(null);
                  setFormModalOpen(true);
                }}
                className="flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Log Site Visit
              </Button>
            </div>
          </DialogHeader>

          {/* Error Message */}
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              <Button size="sm" variant="ghost" onClick={fetchVisits}>
                <RotateCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          {/* Visits Table or Loading */}
          {isLoading ? (
            <div className="space-y-2 py-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : visits.length === 0 ? (
            <div className="py-8">
              <EmptyState
                icon={<Calendar className="h-6 w-6 text-indigo-600" />}
                title="No visits logged for this property"
                description="Keep track of customer leads, site visits, and feedback for this property."
                actionLabel="Log First Visit"
                onAction={() => {
                  setSelectedVisitForEdit(null);
                  setFormModalOpen(true);
                }}
              />
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-white mt-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead>Attending Advisor</TableHead>
                    <TableHead>Date &amp; Time</TableHead>
                    <TableHead>Progress</TableHead>
                    <TableHead>Feedback &amp; Notes</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visits.map((v) => {
                    const canEdit = isFirmAdmin || v.staffId === user?.id;
                    const canDelete = isFirmAdmin;

                    return (
                      <TableRow key={v.id}>
                        <TableCell>
                          <div className="font-semibold text-slate-900 text-xs">{v.customerName}</div>
                          <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                            <Phone className="h-3 w-3 text-slate-400" />
                            <a href={`tel:${v.customerPhone}`} className="hover:text-indigo-600 hover:underline">
                              {v.customerPhone}
                            </a>
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="text-xs font-medium text-slate-800">
                            {v.staff ? v.staff.name : 'Advisor'}
                          </div>
                          {v.staff?.email && (
                            <div className="text-[10px] text-slate-400 truncate max-w-[130px]">{v.staff.email}</div>
                          )}
                        </TableCell>

                        <TableCell>
                          <div className="text-xs font-semibold text-slate-800">
                            {new Date(v.visitDate).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </div>
                          {v.visitTime && (
                            <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <Clock className="h-2.5 w-2.5" />
                              {v.visitTime}
                            </div>
                          )}
                        </TableCell>

                        <TableCell>{getVisitStatusBadge(v.status)}</TableCell>

                        <TableCell>
                          <div className="text-xs text-slate-600 max-w-xs truncate" title={v.feedback || undefined}>
                            {v.feedback || '—'}
                          </div>
                          {v.nextFollowUp && (
                            <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                              Follow-up: {new Date(v.nextFollowUp).toLocaleDateString('en-IN')}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {canEdit && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setSelectedVisitForEdit(v);
                                  setFormModalOpen(true);
                                }}
                                className="h-8 w-8 p-0 hover:text-indigo-600"
                                title="Edit visit"
                              >
                                <Edit2 className="h-3.5 w-3.5 text-slate-600" />
                              </Button>
                            )}

                            {canDelete && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDelete(v.id)}
                                className="h-8 w-8 p-0 hover:text-red-600"
                                title="Delete visit"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-slate-400" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </Dialog>

      {/* Log / Edit Visit Form Modal */}
      {formModalOpen && (
        <VisitFormModal
          open={formModalOpen}
          onOpenChange={setFormModalOpen}
          plot={plot}
          visit={selectedVisitForEdit}
          onSuccess={fetchVisits}
        />
      )}
    </>
  );
}

