'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/lib/context/AuthContext';
import { isSuperAdmin } from '@/lib/utils/permissions';
import { visitsApi } from '@/lib/api/visits';
import { firmUsersApi } from '@/lib/api/firmUsers';
import { Visit, VisitStats } from '@/types/visit';
import { UserSummary } from '@/types/user';
import { PaginationMeta } from '@/types/api';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/Table';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Loading';
import { VisitFormModal } from '@/components/visits/VisitFormModal';
import { getVisitStatusBadge } from '@/components/visits/PlotVisitsModal';
import {
  CalendarCheck,
  Plus,
  Search,
  RotateCw,
  Edit2,
  Trash2,
  Phone,
  Clock,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  CheckCircle,
  Calendar,
  Sparkles,
} from 'lucide-react';

export default function VisitsPage() {
  const { user } = useAuth();
  const isPlatformAdmin = isSuperAdmin(user);
  const isFirmAdmin = user?.role === 'FIRM_ADMIN';

  const [visits, setVisits] = useState<Visit[]>([]);
  const [stats, setStats] = useState<VisitStats | null>(null);
  const [advisors, setAdvisors] = useState<UserSummary[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [advisorFilter, setAdvisorFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const limit = 15;

  // Modal State
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [selectedVisitForEdit, setSelectedVisitForEdit] = useState<Visit | null>(null);

  const activeRequestIdRef = useRef(0);

  // Load advisors if FIRM_ADMIN
  useEffect(() => {
    let isMounted = true;
    if (isFirmAdmin) {
      firmUsersApi
        .listStaff({ limit: 100 })
        .then((res) => {
          if (isMounted) setAdvisors(res.data);
        })
        .catch(() => { });
    }
    return () => {
      isMounted = false;
    };
  }, [isFirmAdmin]);

  // Load stats
  const fetchStats = useCallback(async () => {
    if (isPlatformAdmin) return;
    try {
      const data = await visitsApi.getStats();
      setStats(data);
    } catch {
      // Non-critical, ignore
    }
  }, [isPlatformAdmin]);

  // Fetch visits
  const executeFetch = useCallback(
    async (targetPage: number, targetSearch: string, targetStatus: string, targetAdvisor: string) => {
      if (isPlatformAdmin) {
        setIsLoading(false);
        return;
      }

      const currentRequestId = ++activeRequestIdRef.current;
      setIsLoading(true);
      setError(null);

      try {
        const res = await visitsApi.listVisits({
          page: targetPage,
          limit,
          search: targetSearch.trim() || undefined,
          status: targetStatus === 'all' ? undefined : targetStatus,
          staffId: isFirmAdmin && targetAdvisor ? targetAdvisor : undefined,
          sortBy: 'visitDate',
          sortOrder: 'desc',
        });

        if (currentRequestId === activeRequestIdRef.current) {
          setVisits(res.data);
          setMeta(res.meta || null);
        }
      } catch (err: unknown) {
        if (currentRequestId === activeRequestIdRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to fetch visit records.');
        }
      } finally {
        if (currentRequestId === activeRequestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [isPlatformAdmin, isFirmAdmin, limit]
  );

  useEffect(() => {
    let isMounted = true;
    async function sync() {
      await Promise.resolve();
      if (isMounted) {
        void executeFetch(page, search, statusFilter, advisorFilter);
        void fetchStats();
      }
    }
    void sync();
    return () => {
      isMounted = false;
    };
  }, [page, search, statusFilter, advisorFilter, executeFetch, fetchStats]);

  const handleRefresh = () => {
    void executeFetch(page, search, statusFilter, advisorFilter);
    void fetchStats();
  };

  const handleDelete = async (visitId: string) => {
    if (!confirm('Are you sure you want to delete this visit record?')) return;
    try {
      await visitsApi.deleteVisit(visitId);
      handleRefresh();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to delete visit.');
    }
  };

  if (isPlatformAdmin) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Site Visits</h1>
          <p className="text-xs text-slate-500 mt-1">Tenant property visit logs and customer lead tracking.</p>
        </div>
        <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-6 text-center max-w-2xl mx-auto my-12">
          <ShieldAlert className="h-6 w-6 text-purple-700 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-purple-900">Platform Administrator Restricted</h3>
          <p className="text-xs text-purple-700 mt-2">
            Super Administrators manage global platform operations. Site visits and customer leads are isolated exclusively to firm members.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <CalendarCheck className="h-6 w-6 text-indigo-600" />
            Site Visits &amp; Customer History
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isFirmAdmin
              ? 'Company-wide record of customer visits, attending advisors, feedback, and deal conversion progress.'
              : 'Your assigned customer site visits, feedback, and deal conversion progress.'}
          </p>
        </div>

        <Button
          onClick={() => {
            setSelectedVisitForEdit(null);
            setFormModalOpen(true);
          }}
          className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          Log Site Visit
        </Button>
      </div>

      {/* KPI Stats Cards */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Total Visits</span>
              <Calendar className="h-4 w-4 text-slate-400" />
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1">{stats.total}</div>
            <span className="text-[10px] text-slate-400">All recorded visits</span>
          </div>

          <div className="rounded-xl border border-sky-100 bg-sky-50/40 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-sky-700 font-medium">
              <span>Scheduled</span>
              <Clock className="h-4 w-4 text-sky-500" />
            </div>
            <div className="text-xl font-bold text-sky-900 mt-1">{stats.scheduled}</div>
            <span className="text-[10px] text-sky-600">Upcoming site visits</span>
          </div>

          <div className="rounded-xl border border-purple-100 bg-purple-50/40 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-purple-700 font-medium">
              <span>In Negotiation</span>
              <TrendingUp className="h-4 w-4 text-purple-500" />
            </div>
            <div className="text-xl font-bold text-purple-900 mt-1">{stats.interested + stats.negotiation}</div>
            <span className="text-[10px] text-purple-600">Interested &amp; negotiating</span>
          </div>

          <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-emerald-700 font-medium">
              <span>Deals Booked</span>
              <Sparkles className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="text-xl font-bold text-emerald-900 mt-1">{stats.booked}</div>
            <span className="text-[10px] text-emerald-600">Token paid / Closed</span>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between bg-white p-3 rounded-xl border border-slate-200">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <Input
              placeholder="Search by customer name or phone..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8 text-xs h-8"
            />
          </div>

          <Button size="sm" variant="outline" onClick={handleRefresh} className="h-8 w-8 p-0" title="Refresh">
            <RotateCw className="h-3.5 w-3.5 text-slate-600" />
          </Button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="INTERESTED">Interested</option>
            <option value="NEGOTIATION">In Negotiation</option>
            <option value="BOOKED">Booked</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="NOT_INTERESTED">Not Interested</option>
          </select>

          {/* Advisor Filter (Firm Admin Only) */}
          {isFirmAdmin && (
            <select
              value={advisorFilter}
              onChange={(e) => {
                setAdvisorFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 focus:outline-none"
            >
              <option value="">All Advisors</option>
              {advisors.map((adv) => {
                const advName = [adv.firstName, adv.lastName].filter(Boolean).join(' ') || adv.email;
                return (
                  <option key={adv.id} value={adv.id}>
                    {advName}
                  </option>
                );
              })}
            </select>
          )}

          {/* Clear Filters */}
          {(search || statusFilter !== 'all' || advisorFilter) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setAdvisorFilter('');
                setPage(1);
              }}
              className="h-8 text-xs text-slate-500 hover:text-slate-800"
            >
              Clear Filters
            </Button>
          )}
        </div>
      </div>

      {/* Error state with retry */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 flex items-center justify-between">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={handleRefresh}>
            Retry
          </Button>
        </div>
      )}

      {/* Main Table */}
      {isLoading ? (
        <div className="space-y-3 bg-white p-4 rounded-xl border border-slate-200">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : visits.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-6 w-6 text-indigo-600" />}
          title={search ? 'No visits match your search' : 'No site visits logged yet'}
          description={
            search
              ? 'Try modifying your search or clearing the status filters.'
              : 'Start tracking which staff takes which customer to which plot.'
          }
          actionLabel="Log New Visit"
          onAction={() => {
            setSelectedVisitForEdit(null);
            setFormModalOpen(true);
          }}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Property / Plot</TableHead>
                {isFirmAdmin && <TableHead>Attending Advisor</TableHead>}
                <TableHead>Visit Date &amp; Time</TableHead>
                <TableHead>Progress Status</TableHead>
                <TableHead>Discussion Notes</TableHead>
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
                      {v.customerEmail && (
                        <span className="text-[10px] text-slate-400 block truncate max-w-xs">{v.customerEmail}</span>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="font-semibold text-slate-800 text-xs">
                        {v.plot?.plotRef || 'Property Ref'}
                      </div>
                      <span className="text-[10px] text-slate-500 capitalize block">
                        {v.plot?.category || 'Plot'}
                        {v.plot?.bhk ? ` • ${v.plot.bhk}` : ''}
                      </span>
                    </TableCell>

                    {isFirmAdmin && (
                      <TableCell>
                        <span className="text-xs font-medium text-slate-800 block">
                          {v.staff ? v.staff.name : 'Advisor'}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono block truncate max-w-[140px]">
                          {v.staff?.email}
                        </span>
                      </TableCell>
                    )}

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
                            title="Edit visit record"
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

          {/* Pagination */}
          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 bg-slate-50/50">
              <span className="text-xs text-slate-500">
                Page {meta.page} of {meta.totalPages} ({meta.total} visits)
              </span>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="h-7 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Prev
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  disabled={page >= meta.totalPages}
                  className="h-7 text-xs"
                >
                  Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Form Modal */}
      {formModalOpen && (
        <VisitFormModal
          open={formModalOpen}
          onOpenChange={setFormModalOpen}
          visit={selectedVisitForEdit}
          onSuccess={handleRefresh}
        />
      )}
    </div>
  );
}
