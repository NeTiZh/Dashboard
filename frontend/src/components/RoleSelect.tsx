import { useState, useRef, useEffect } from 'react';
import PremiumBadge from './PremiumBadge';
import { getPremiumBadgeRoleFromRole, getRoleDisplayName } from '../utils/getPremiumBadgeRole';
import { Role } from '../services/rolesService';

interface MinimalRole {
  id: string;
  name: string;
  priority: number;
}

interface RoleSelectProps {
  value: string | null | undefined;
  roles: Role[];
  onChange: (roleId: string | null) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  currentUserRole?: MinimalRole | null;
}

export default function RoleSelect({
  value,
  roles,
  onChange,
  disabled = false,
  className = '',
  placeholder = 'Sélectionner un rôle...',
  currentUserRole,
}: RoleSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selectedRole = roles.find(r => r.id === value);

  // Filtrer les rôles que l'utilisateur peut attribuer et les trier par priorité (du plus élevé au plus bas)
  const availableRoles = roles
    .filter(role => {
      if (!currentUserRole) return false;
      // Le Fondateur peut tout attribuer
      if (currentUserRole.name === 'founder') return true;
      // Les autres peuvent attribuer les rôles de priorité inférieure ou égale
      return currentUserRole.priority >= role.priority;
    })
    .sort((a, b) => b.priority - a.priority); // Trier par priorité décroissante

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

  const handleSelect = (roleId: string | null) => {
    onChange(roleId);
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
          {selectedRole ? (
            <PremiumBadge
              role={getPremiumBadgeRoleFromRole(selectedRole)}
              label={getRoleDisplayName(selectedRole)}
              showIcon={true}
              className="scale-75"
              customColor={selectedRole.color}
              customIcon={selectedRole.icon || null}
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
          <div className="py-1 max-h-60 overflow-y-auto">
            {availableRoles.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => handleSelect(role.id)}
                className={`
                  w-full px-3 py-2 text-left flex items-center gap-2
                  transition-colors
                  ${value === role.id
                    ? 'bg-blue-50 bg-blue-900/20'
                    : 'hover:bg-card-bg hover:bg-holden-darker'
                  }
                `}
              >
                <PremiumBadge
                  role={getPremiumBadgeRoleFromRole(role)}
                  label={getRoleDisplayName(role)}
                  showIcon={true}
                  className="scale-75"
                  customColor={role.color}
                  customIcon={role.icon || null}
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

