'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/lib/context/AuthContext';
import { visitsApi } from '@/lib/api/visits';
import { firmUsersApi } from '@/lib/api/firmUsers';
import { plotsApi } from '@/lib/api/plots';
import { Visit, VisitStatus, CreateVisitInput, UpdateVisitInput } from '@/types/visit';
import { Plot } from '@/types/plot';
import { UserSummary } from '@/types/user';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Calendar, Clock, User, Phone, Mail, AlertCircle } from 'lucide-react';

interface VisitFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plot?: Plot | null;
  visit?: Visit | null;
  onSuccess: () => void;
}

const STATUS_OPTIONS: { value: VisitStatus; label: string }[] = [
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'SCHEDULED', label: 'Scheduled / Upcoming' },
  { value: 'INTERESTED', label: 'Interested / Potential Buyer' },
  { value: 'NEGOTIATION', label: 'In Negotiation / Price Discussion' },
  { value: 'BOOKED', label: 'Deal Booked / Token Paid' },
  { value: 'CANCELLED', label: 'Cancelled / No Show' },
  { value: 'NOT_INTERESTED', label: 'Not Interested / Dropped' },
];

export function VisitFormModal({
  open,
  onOpenChange,
  plot,
  visit,
  onSuccess,
}: VisitFormModalProps) {
  const { user } = useAuth();
  const isFirmAdmin = user?.role === 'FIRM_ADMIN';

  // Form State
  const [selectedPlotId, setSelectedPlotId] = useState<string>(plot?.id || visit?.plotId || '');
  const [availablePlots, setAvailablePlots] = useState<Plot[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>(visit?.staffId || user?.id || '');
  const [advisors, setAdvisors] = useState<UserSummary[]>([]);
  const [customerName, setCustomerName] = useState(visit?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(visit?.customerPhone || '');
  const [customerEmail, setCustomerEmail] = useState(visit?.customerEmail || '');
  const [visitDate, setVisitDate] = useState<string>(
    visit?.visitDate ? new Date(visit.visitDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
  );
  const [visitTime, setVisitTime] = useState(visit?.visitTime || '');
  const [status, setStatus] = useState<VisitStatus>(visit?.status || 'COMPLETED');
  const [feedback, setFeedback] = useState(visit?.feedback || '');
  const [nextFollowUp, setNextFollowUp] = useState<string>(
    visit?.nextFollowUp ? new Date(visit.nextFollowUp).toISOString().split('T')[0] : ''
  );

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize form when opening/editing
  useEffect(() => {
    let isMounted = true;
    async function syncForm() {
      await Promise.resolve();
      if (!isMounted || !open) return;
      setError(null);
      if (visit) {
        setSelectedPlotId(visit.plotId);
        setSelectedStaffId(visit.staffId);
        setCustomerName(visit.customerName || '');
        setCustomerPhone(visit.customerPhone || '');
        setCustomerEmail(visit.customerEmail || '');
        setVisitDate(
          visit.visitDate ? new Date(visit.visitDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
        );
        setVisitTime(visit.visitTime || '');
        setStatus(visit.status || 'COMPLETED');
        setFeedback(visit.feedback || '');
        setNextFollowUp(
          visit.nextFollowUp ? new Date(visit.nextFollowUp).toISOString().split('T')[0] : ''
        );
      } else {
        setSelectedPlotId(plot?.id || '');
        setSelectedStaffId(user?.id || '');
        setCustomerName('');
        setCustomerPhone('');
        setCustomerEmail('');
        setVisitDate(new Date().toISOString().split('T')[0]);
        setVisitTime('');
        setStatus('COMPLETED');
        setFeedback('');
        setNextFollowUp('');
      }
    }
    void syncForm();
    return () => {
      isMounted = false;
    };
  }, [open, visit, plot, user]);

  // Load advisors if FIRM_ADMIN
  useEffect(() => {
    if (open && isFirmAdmin) {
      firmUsersApi
        .listStaff({ limit: 100 })
        .then((res) => setAdvisors(res.data))
        .catch(() => {});
    }
  }, [open, isFirmAdmin]);

  // If no plot pre-selected, load available plots
  useEffect(() => {
    if (open && !plot && !visit) {
      plotsApi
        .listPlots({ limit: 100, isActive: 'true' })
        .then((res) => setAvailablePlots(res.data))
        .catch(() => {});
    }
  }, [open, plot, visit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlotId) {
      setError('Please select a property for this visit');
      return;
    }
    if (!customerName.trim()) {
      setError('Customer name is required');
      return;
    }
    if (!customerPhone.trim()) {
      setError('Customer phone number is required');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      if (visit) {
        const updateData: UpdateVisitInput = {
          plotId: selectedPlotId,
          staffId: isFirmAdmin ? selectedStaffId : undefined,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim() || null,
          visitDate,
          visitTime: visitTime.trim() || null,
          status,
          feedback: feedback.trim() || null,
          nextFollowUp: nextFollowUp || null,
        };
        await visitsApi.updateVisit(visit.id, updateData);
      } else {
        const createData: CreateVisitInput = {
          plotId: selectedPlotId,
          staffId: isFirmAdmin ? selectedStaffId : undefined,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim() || null,
          visitDate,
          visitTime: visitTime.trim() || null,
          status,
          feedback: feedback.trim() || null,
          nextFollowUp: nextFollowUp || null,
        };
        await visitsApi.createVisit(createData);
      }

      onSuccess();
      onOpenChange(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save visit record.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-indigo-600" />
          {visit ? 'Edit Site Visit Record' : 'Log New Customer Site Visit'}
        </DialogTitle>
        <DialogDescription>
          Record visit details, customer feedback, and progress status to maintain an accurate property track record.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Property Selection */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Target Property / Plot <span className="text-red-500">*</span>
          </label>
          {plot ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800">
              <span className="font-semibold text-indigo-900">{plot.plotRef || plot.plotId}</span>
              <span className="text-slate-500 ml-2 capitalize">({plot.category})</span>
            </div>
          ) : (
            <select
              value={selectedPlotId}
              onChange={(e) => setSelectedPlotId(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">Select a property...</option>
              {availablePlots.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.plotRef || p.plotId} ({p.category}) - ₹{Number(p.rate).toLocaleString('en-IN')}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Attending Advisor */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Attending Advisor / Staff <span className="text-red-500">*</span>
          </label>
          {isFirmAdmin ? (
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value={user?.id || ''}>Myself ({user?.email})</option>
              {advisors.map((adv) => {
                const advName = [adv.firstName, adv.lastName].filter(Boolean).join(' ') || adv.email;
                return (
                  <option key={adv.id} value={adv.id}>
                    {advName} ({adv.email})
                  </option>
                );
              })}
            </select>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 flex items-center justify-between">
              <span>{user?.firstName ? `${user.firstName} ${user.lastName || ''}` : user?.email}</span>
              <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-mono">Assigned Advisor</span>
            </div>
          )}
        </div>

        {/* Customer Information */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Customer Name <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <User className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                type="text"
                placeholder="e.g. Ramesh Patel"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
                className="pl-8 text-xs h-9"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Customer Phone <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Phone className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                type="tel"
                placeholder="e.g. 9876543210"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                required
                className="pl-8 text-xs h-9"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Customer Email <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <div className="relative">
            <Mail className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <Input
              type="email"
              placeholder="e.g. client@example.com"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              className="pl-8 text-xs h-9"
            />
          </div>
        </div>

        {/* Visit Date & Time */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Visit Date <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Calendar className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                required
                className="pl-8 text-xs h-9"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Visit Time Slot <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <div className="relative">
              <Clock className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                type="text"
                placeholder="e.g. 11:30 AM"
                value={visitTime}
                onChange={(e) => setVisitTime(e.target.value)}
                className="pl-8 text-xs h-9"
              />
            </div>
          </div>
        </div>

        {/* Status & Next Follow-Up */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Progress / Outcome Status <span className="text-red-500">*</span>
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as VisitStatus)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Next Follow-Up Date <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <Input
              type="date"
              value={nextFollowUp}
              onChange={(e) => setNextFollowUp(e.target.value)}
              className="text-xs h-9"
            />
          </div>
        </div>

        {/* Customer Feedback / Discussion Notes */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Customer Feedback &amp; Discussion Notes <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <textarea
            rows={3}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="What did the customer say? (e.g. Liked east facing corner, asked for 5% discount, will revisit with family)..."
            className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={isLoading}
          >
            {isLoading ? 'Saving...' : visit ? 'Update Visit' : 'Log Site Visit'}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

