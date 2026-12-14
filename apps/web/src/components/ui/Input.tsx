import React from 'react';
import { cn } from '@/utils/cn';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-medium text-[#172033]">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(
            'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-[#172033] placeholder:text-[#64748B]/70 focus:border-[#635BFF] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/20 disabled:bg-slate-50',
            error && 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20',
            className,
          )}
          {...props}
        />
        {error && <span className="text-xs text-[#DC2626]">{error}</span>}
      </div>
    );
  },
);
Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-medium text-[#172033]">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={inputId}
          className={cn(
            'min-h-[84px] w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-[#172033] placeholder:text-[#64748B]/70 focus:border-[#635BFF] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/20',
            error && 'border-[#DC2626]',
            className,
          )}
          {...props}
        />
        {error && <span className="text-xs text-[#DC2626]">{error}</span>}
      </div>
    );
  },
);
Textarea.displayName = 'Textarea';
