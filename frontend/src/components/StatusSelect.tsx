import { useState, useRef, useEffect } from 'react';

type TicketStatus = 'open' | 'in_progress' | 'closed';

interface StatusSelectProps {
  value: TicketStatus;
  onChange: (status: TicketStatus) => void;
  disabled?: boolean;
  className?: string;
}

const statusConfig: Record<TicketStatus, { label: string; color: string }> = {
  open: {
    label: 'Ouvert',
    color: 'bg-yellow-500',
  },
  in_progress: {
    label: 'En cours',
    color: 'bg-blue-500',
  },
  closed: {
    label: 'Fermé',
    color: 'bg-gray-500',
  },
};

export default function StatusSelect({
  value,
  onChange,
  disabled = false,
  className = '',
}: StatusSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const currentStatus = statusConfig[value];

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={`
          flex items-center gap-2
          px-3 py-1.5
          rounded-full
          text-white text-sm font-semibold
          transition-all duration-200
          ${currentStatus.color}
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'hover:opacity-90 cursor-pointer'}
          ${isOpen ? 'ring-2 ring-offset-2 ring-offset-white ring-offset-holden-dark ring-blue-500' : ''}
        `}
      >
        <span className="whitespace-nowrap">{currentStatus.label}</span>
        <svg
          className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-2 w-48 bg-card-bg rounded-lg shadow-xl border border-border-default overflow-hidden">
          {Object.entries(statusConfig).map(([status, config]) => {
            const statusValue = status as TicketStatus;
            const isSelected = value === statusValue;
            
            return (
              <button
                key={status}
                type="button"
                onClick={() => {
                  onChange(statusValue);
                  setIsOpen(false);
                }}
                className={`
                  w-full flex items-center gap-3 px-4 py-3
                  text-left transition-all duration-150
                  ${isSelected ? 'bg-blue-50 bg-blue-900/20' : 'hover:bg-card-bg'}
                `}
              >
                <span className={`
                  px-2.5 py-1 rounded-full text-xs font-semibold text-white
                  ${config.color}
                `}>
                  {config.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

