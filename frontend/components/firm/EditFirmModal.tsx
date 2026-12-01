'use client';

import React, { useState } from 'react';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Firm } from '@/types/firm';
import { platformFirmsApi } from '@/lib/api/platformFirms';
import { ApiClientError } from '@/lib/api/errors';
import { AlertCircle, Building2 } from 'lucide-react';

export interface EditFirmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  firm: Firm | null;
  onSuccess: () => void;
}

export function EditFirmModal({ open, onOpenChange, firm, onSuccess }: EditFirmModalProps) {
  const [name, setName] = useState(firm?.name || '');
  const [contactEmail, setContactEmail] = useState(firm?.contactEmail || '');
  const [contactPhone, setContactPhone] = useState(firm?.contactPhone || '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!firm) return null;

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    const trimmedName = name.trim();
    const trimmedEmail = contactEmail.trim();
    const trimmedPhone = contactPhone.trim();

    if (!trimmedName) {
      errs.name = 'Organization name is required';
    } else if (trimmedName.length > 120) {
      errs.name = 'Organization name cannot exceed 120 characters';
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errs.contactEmail = 'Invalid contact email format';
    }

    if (!trimmedPhone) {
      errs.contactPhone = 'Contact phone is required';
    } else if (trimmedPhone.length > 30) {
      errs.contactPhone = 'Contact phone cannot exceed 30 characters';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || isSubmitting) return;

    setIsSubmitting(true);
    setGeneralError(null);

    try {
      await platformFirmsApi.updateFirm(firm.id, {
        name: name.trim(),
        contactEmail: contactEmail.trim() || null,
        contactPhone: contactPhone.trim() || null,
      });
      onSuccess();
      onOpenChange(false);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setGeneralError(err.message || 'Failed to update firm details.');
      } else if (err instanceof Error) {
        setGeneralError(err.message);
      } else {
        setGeneralError('An unexpected error occurred while updating firm details.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <div className="flex items-center gap-2 mb-1 text-slate-800">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 border border-slate-200">
            <Building2 className="h-4 w-4" />
          </div>
          <DialogTitle>Edit Firm Contact &amp; Details</DialogTitle>
        </div>
        <DialogDescription>
          Update organization name, contact email, or contact phone for <strong>{firm.name}</strong>.
        </DialogDescription>
      </DialogHeader>

      {generalError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 flex items-start gap-2.5 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>{generalError}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          id="edit-firm-name"
          label="Organization Name *"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          maxLength={120}
          required
          autoFocus
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id="edit-firm-email"
            type="email"
            label="Contact Email"
            placeholder="contact@firm.com"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            error={errors.contactEmail}
          />

          <Input
            id="edit-firm-phone"
            type="tel"
            label="Contact Phone *"
            placeholder="+91 98765 43210"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            error={errors.contactPhone}
            maxLength={30}
            required
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            Save Changes
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

