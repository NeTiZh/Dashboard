import { useState, useRef, useEffect } from 'react';
import PremiumBadge from './PremiumBadge';
import { RoleType } from './premiumBadgeConfig';

interface PermissionOption {
  value: number;
  label: string;
  role: RoleType;
}

const permissionOptions: PermissionOption[] = [
  { value: 1, label: 'Invité', role: 'INVITE' },
  { value: 2, label: 'Utilisateur', role: 'UTILISATEUR' },
  { value: 3, label: 'Utilisateur avancé', role: 'UTILISATEUR_AVANCE' },
  { value: 4, label: 'Modérateur', role: 'MODERATEUR' },
  { value: 5, label: 'Administrateur', role: 'ADMIN' },
];

interface PermissionSelectProps {
  value: number | string;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  allowEmpty?: boolean;
}

export default function PermissionSelect({
  value,
  onChange,
  disabled = false,
  className = '',
  placeholder = 'Sélectionner une permission...',
  allowEmpty = false,
}: PermissionSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selectedOption = permissionOptions.find(opt => opt.value === Number(value));
  const isEmpty = !value || value === '' || value === '0';

  // Fermer le dropdown si on clique en dehors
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

  const handleSelect = (optionValue: number | null) => {
    if (optionValue === null) {
      onChange(0);
    } else {
      onChange(optionValue);
    }
    setIsOpen(false);
  };

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {/* Bouton de sélection */}
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={`
          w-full px-3 py-1.5 border border-border-default rounded-lg 
          bg-holden-darker/50 text-white
          focus:ring-2 focus:ring-blue-500 focus:border-blue-500
          transition-all
          flex items-center justify-between
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-card-bg hover:bg-holden-darker'}
        `}
      >
        <div className="flex items-center gap-2">
          {selectedOption ? (
            <PremiumBadge
              role={selectedOption.role}
              label={selectedOption.label}
              showIcon={true}
              className="scale-75"
            />
          ) : (
            <span className="text-text-muted text-sm">{placeholder}</span>
          )}
        </div>
        <svg
          className={`w-4 h-4 text-text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Menu déroulant */}
      {isOpen && !disabled && (
        <div className="absolute z-50 w-full mt-1 bg-card-bg rounded-lg shadow-xl border border-border-default overflow-hidden">
          <div className="py-1">
            {allowEmpty && (
              <button
                type="button"
                onClick={() => handleSelect(null)}
                className={`
                  w-full px-3 py-2 text-left flex items-center gap-2
                  transition-colors
                  ${isEmpty
                    ? 'bg-blue-50 bg-blue-900/20'
                    : 'hover:bg-card-bg hover:bg-holden-darker'
                  }
                `}
              >
                <span className="text-text-muted text-sm">{placeholder}</span>
              </button>
            )}
            {permissionOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => handleSelect(option.value)}
                className={`
                  w-full px-3 py-2 text-left flex items-center gap-2
                  transition-colors
                  ${Number(value) === option.value
                    ? 'bg-blue-50 bg-blue-900/20'
                    : 'hover:bg-card-bg hover:bg-holden-darker'
                  }
                `}
              >
                <PremiumBadge
                  role={option.role}
                  label={option.label}
                  showIcon={true}
                  className="scale-75"
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
