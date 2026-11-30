'use client';

import React, { useState, useEffect } from 'react';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Firm } from '@/types/firm';
import { platformFirmsApi } from '@/lib/api/platformFirms';
import { ApiClientError } from '@/lib/api/errors';
import { Share2, AlertCircle, Shield, Search, CheckSquare, Square, Building2 } from 'lucide-react';

export interface FirmSharingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  firm: Firm | null;
  allFirms: Firm[];
  onSuccess: () => void;
}

export function FirmSharingModal({
  open,
  onOpenChange,
  firm,
  allFirms,
  onSuccess,
}: FirmSharingModalProps) {
  const [selectedFirmIds, setSelectedFirmIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize selected firm IDs when firm changes
  useEffect(() => {
    if (firm) {
      const existing = (firm.sharedFirmAccess || [])
        .map((f) => (typeof f === 'string' ? f : f.id))
        .filter(Boolean);
      setSelectedFirmIds(existing);
      setSearch('');
      setError(null);
    }
  }, [firm]);

  if (!firm) return null;

  // Filter out the current firm itself
  const candidateFirms = allFirms.filter((f) => f.id !== firm.id);

  // Apply search filter
  const filteredCandidates = candidateFirms.filter((f) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return f.name.toLowerCase().includes(q) || f.slug.toLowerCase().includes(q);
  });

  const toggleFirm = (targetId: string) => {
    setSelectedFirmIds((prev) =>
      prev.includes(targetId) ? prev.filter((id) => id !== targetId) : [...prev, targetId]
    );
  };

  const selectAll = () => {
    setSelectedFirmIds(candidateFirms.map((f) => f.id));
  };

  const clearAll = () => {
    setSelectedFirmIds([]);
  };

  const handleSave = async () => {
    setIsSubmitting(true);
    setError(null);

    try {
      await platformFirmsApi.updateFirmSharing(firm.id, selectedFirmIds);
      onSuccess();
      onOpenChange(false);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setError(err.message || 'Failed to update cross-firm sharing permissions.');
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('An unexpected error occurred while saving sharing permissions.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <div className="flex items-center gap-2 mb-1 text-indigo-700">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 border border-indigo-200">
            <Share2 className="h-4 w-4" />
          </div>
          <DialogTitle>Cross-Firm Inventory Sharing</DialogTitle>
        </div>
        <DialogDescription>
          Grant firm admin of <strong className="text-slate-900">{firm.name}</strong> ({firm.slug})
          permission to view partner firms&apos; property listings (Plots, Houses, Rentals, Agricultural land).
        </DialogDescription>
      </DialogHeader>

      <div className="my-2 space-y-3 text-xs">
        {/* Security Shield Callout */}
        <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-indigo-900">
          <Shield className="h-4 w-4 shrink-0 text-indigo-700 mt-0.5" />
          <div className="space-y-0.5 text-[11px] leading-relaxed">
            <p className="font-semibold text-indigo-950">Security &amp; Privacy Shield Enforced</p>
            <p className="text-indigo-800">
              Authorized partner admins receive <strong>Read-Only</strong> access to public property specifications and media.
              Confidential seller/owner contact numbers remain <strong>strictly exclusive</strong> to the originating firm.
              Advisors (staff) will never see external inventory.
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <span className="text-xs">{error}</span>
          </div>
        )}

        {/* Filter & Action Controls */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="relative flex-1">
            <Input
              placeholder="Search candidate partner firms..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-3.5 w-3.5" />}
              className="h-8 text-xs"
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={selectAll}
              disabled={isSubmitting || candidateFirms.length === 0}
              className="h-8 text-[11px]"
            >
              Select All
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearAll}
              disabled={isSubmitting || selectedFirmIds.length === 0}
              className="h-8 text-[11px]"
            >
              Clear
            </Button>
          </div>
        </div>

        {/* Candidate Firms Checklist */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2 max-h-60 overflow-y-auto space-y-1">
          {candidateFirms.length === 0 ? (
            <div className="p-4 text-center text-slate-400 text-xs">
              No other firms available in the platform to share inventory with.
            </div>
          ) : filteredCandidates.length === 0 ? (
            <div className="p-4 text-center text-slate-400 text-xs">
              No firms matching &quot;{search}&quot;.
            </div>
          ) : (
            filteredCandidates.map((cand) => {
              const isSelected = selectedFirmIds.includes(cand.id);
              return (
                <div
                  key={cand.id}
                  onClick={() => toggleFirm(cand.id)}
                  className={`flex items-center justify-between p-2 rounded-lg border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50/80 border-indigo-200 text-slate-900 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-indigo-600 shrink-0" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-300 shrink-0" />
                    )}
                    <div>
                      <span className="font-semibold text-slate-800 text-xs block leading-tight">
                        {cand.name}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        slug: {cand.slug}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                        cand.isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {cand.isActive ? 'Active' : 'Suspended'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
          <span>Selected partner firms: <strong className="text-slate-800">{selectedFirmIds.length}</strong></span>
          <span>Total available: {candidateFirms.length}</span>
        </div>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="button"
          onClick={handleSave}
          isLoading={isSubmitting}
          disabled={isSubmitting}
          className="bg-indigo-600 hover:bg-indigo-700 text-white"
        >
          {isSubmitting ? 'Saving Permissions...' : 'Save Sharing Permissions'}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

