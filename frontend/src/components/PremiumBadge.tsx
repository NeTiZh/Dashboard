import React from 'react';
import { RoleType, roleConfigs, DEFAULT_BADGE_STYLE } from './premiumBadgeConfig';

/** Assombrit une couleur hex pour créer un dégradé (même rendu que Fondateur/Admin) */
function darkenHex(hex: string, factor: number): string {
  const match = hex.replace(/^#/, '').match(/.{2}/g);
  if (!match) return hex;
  const [r, g, b] = match.map((x) => Math.max(0, Math.min(255, Math.round(parseInt(x, 16) * factor))));
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

interface PremiumBadgeProps {
  role: RoleType;
  label?: string;
  showIcon?: boolean;
  className?: string;
  customColor?: string; // Couleur personnalisée pour les rôles custom
  customIcon?: string | null; // Icône personnalisée pour les rôles custom
}

export default function PremiumBadge({
  role,
  label,
  showIcon = true,
  className = '',
  customColor,
  customIcon,
}: PremiumBadgeProps) {
  const displayLabel = label || role;
  const hasPredefinedStyle = role === 'FONDATEUR' || role === 'ADMIN';
  const config = hasPredefinedStyle ? roleConfigs[role] : null;

  // 1) Fondateur / Admin : style fixe (on ne touche pas)
  // 2) Autres rôles : uniquement couleur/icône définies dans Admin > Permissions, sinon fallback neutre
  const useCustomColor = !hasPredefinedStyle && customColor && customColor.trim() !== '';
  const isHex = useCustomColor && /^#[0-9A-Fa-f]{6}$/.test(customColor!.trim());
  const customBg = useCustomColor
    ? (isHex ? `linear-gradient(90deg, ${customColor} 0%, ${darkenHex(customColor!, 0.85)} 50%, ${darkenHex(customColor!, 0.6)} 100%)` : customColor)
    : '';
  const customGlow = useCustomColor ? (isHex ? `${customColor}66` : 'rgba(128,128,128,0.4)') : '';

  const defaultConfig = config ?? DEFAULT_BADGE_STYLE;
  const gradientBg = defaultConfig.gradientVia
    ? `linear-gradient(90deg, ${defaultConfig.gradientFrom} 0%, ${defaultConfig.gradientVia} 50%, ${defaultConfig.gradientTo} 100%)`
    : `linear-gradient(90deg, ${defaultConfig.gradientFrom} 0%, ${defaultConfig.gradientTo} 100%)`;

  const badgeStyle: React.CSSProperties = useCustomColor
    ? {
        background: customBg,
        boxShadow: `
      0 0 20px ${customGlow},
      0 4px 14px rgba(0, 0, 0, 0.3),
      inset 0 1px 0 rgba(255, 255, 255, 0.2),
      inset 0 -1px 0 rgba(0, 0, 0, 0.2)
    `,
        textShadow: '0 1px 2px rgba(0, 0, 0, 0.3)',
      }
    : {
        background: gradientBg,
        boxShadow: `
      0 0 20px ${defaultConfig.glowColor},
      0 4px 14px rgba(0, 0, 0, 0.3),
      inset 0 1px 0 rgba(255, 255, 255, 0.2),
      inset 0 -1px 0 rgba(0, 0, 0, 0.2)
    `,
        textShadow: '0 1px 2px rgba(0, 0, 0, 0.3)',
      };

  return (
    <div
      className={`
        inline-flex items-center gap-2
        px-4 py-1.5
        rounded-full
        text-white
        font-semibold
        text-xs
        tracking-wide
        transition-all duration-300
        hover:scale-105
        hover:shadow-lg
        ${className}
      `}
      style={badgeStyle}
    >
      {showIcon && (
        <span className="flex-shrink-0 opacity-90">
          {hasPredefinedStyle && config?.icon
            ? config.icon
            : (useCustomColor && customIcon) ? (
                <span>{customIcon}</span>
              ) : null}
        </span>
      )}
      <span className="whitespace-nowrap">
        {displayLabel}
      </span>
    </div>
  );
}
