import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { ConfirmationState } from '../types/sales';
import { TinyRoseMark } from './BotanicalFlourish';

interface ConfirmDialogProps {
  state: ConfirmationState;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ state, onClose }) => {
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!state.isOpen) return null;

  const handleConfirm = async () => {
    setIsSubmitting(true);
    try {
      await state.onConfirm();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDanger = state.variant === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2E1E19]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="paper-card relative w-full max-w-md overflow-hidden">
        <div className="sage-card-header flex items-center justify-between px-5 py-3">
          <div className="flex items-center gap-2">
            <TinyRoseMark className="h-4 w-4 shrink-0" />
            <span className="text-xs font-bold tracking-wider text-[#FCF8F0]">
              ยืนยันรายการ
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1 text-[#EBF2E4] transition-colors hover:bg-[#FCF8F0]/15 hover:text-[#FCF8F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCF8F0]"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                isDanger
                  ? 'border-[#DFB4B3] bg-[#F7E2E0] text-[#8E3B3E]'
                  : 'border-[#B5C6A2] bg-[#E9EFE2] text-[#3C5131]'
              }`}
            >
              {isDanger ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <h3
              id="confirm-dialog-title"
              className="text-base font-bold text-[#4D241E]"
            >
              {state.title}
            </h3>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-[#756353]">
            {state.description}
          </p>

          {state.details && state.details.length > 0 && (
            <div className="mt-4 space-y-1.5 rounded-xl border border-[#DDD0B8] bg-[#F6EFE1] p-3 text-xs text-[#5B4539]">
              {state.details.map((line, idx) => (
                <div key={idx} className="leading-relaxed">
                  {line}
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="tactile-btn-cream min-h-[40px] whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isSubmitting}
              className={`min-h-[40px] whitespace-nowrap rounded-full px-5 py-2 text-sm font-semibold transition-all disabled:opacity-60 ${
                isDanger
                  ? 'tactile-btn-pink'
                  : 'tactile-btn-blue'
              }`}
            >
              {isSubmitting ? 'กำลังดำเนินการ...' : state.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
