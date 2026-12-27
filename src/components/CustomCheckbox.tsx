import React from 'react';
import { Check } from 'lucide-react';

interface CustomCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  tone?: 'cyan' | 'emerald' | 'violet';
  disabled?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<'cyan' | 'emerald' | 'violet', string> = {
  cyan: 'bg-gradient-to-br from-cyan-400 to-blue-600 border-cyan-300/60 shadow-[0_0_8px_rgba(34,211,238,0.4)]',
  emerald: 'bg-gradient-to-br from-emerald-400 to-teal-600 border-emerald-300/60 shadow-[0_0_8px_rgba(52,211,153,0.4)]',
  violet: 'bg-gradient-to-br from-violet-400 to-indigo-600 border-violet-300/60 shadow-[0_0_8px_rgba(167,139,250,0.4)]',
};

export const CustomCheckbox: React.FC<CustomCheckboxProps> = ({
  checked,
  onChange,
  tone = 'cyan',
  disabled = false,
  className = '',
}) => {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      data-smp-checkbox=""
      data-checked={checked ? '1' : '0'}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={`w-[18px] h-[18px] min-w-[18px] min-h-[18px] flex-none rounded-[6px] border flex items-center justify-center shrink-0 transition-all duration-150 ${
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      } ${
        checked
          ? TONE_CLASSES[tone]
          : 'bg-white/[0.04] border-white/25 hover:border-white/45 dark:bg-white/[0.04] dark:border-white/20'
      } ${className}`}
    >
      {checked && <Check className="w-3 h-3 stroke-[3.2] text-white" />}
    </button>
  );
};
