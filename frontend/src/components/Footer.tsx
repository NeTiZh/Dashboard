import { Link } from 'react-router-dom';

const DISCORD_SUPPORT_URL = import.meta.env.VITE_DISCORD_SUPPORT_URL || 'https://discord.gg/holden';

export default function Footer() {
  return (
    <footer
      className="mt-12"
      style={{
        background: 'rgba(11, 14, 20, 0.85)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        borderTop: '1px solid rgba(255,255,255,0.1)',
      }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12">
          {/* Branding HOLDEN */}
          <div>
            <div className="flex items-center gap-3 mb-3">
              <img src="/logo_holden.png" alt="Logo HOLDEN" className="h-9 w-9 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xl font-semibold bg-gradient-to-r from-gray-400 to-white bg-clip-text text-transparent">HOLDEN</span>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wider text-emerald-400/90 bg-emerald-500/10 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Système Opérationnel
                </span>
              </div>
            </div>
            <p className="text-sm text-gray-400/90 font-light leading-relaxed max-w-xs">
              Interface de contrôle avancée pour l&apos;infrastructure Holden.
            </p>
          </div>

          {/* État système */}
          <div>
            <h4 className="text-xs font-medium text-white/90 mb-4 uppercase tracking-[0.2em]">État système</h4>
            <ul className="space-y-2.5 text-sm text-gray-400 font-light">
              <li>Nodes PM2 : Opérationnels</li>
              <li>Docker Engine : Actif</li>
              <li>Database : Connectée</li>
            </ul>
          </div>

          {/* Navigation */}
          <div>
            <h4 className="text-xs font-medium text-white/90 mb-4 uppercase tracking-[0.2em]">Navigation</h4>
            <ul className="space-y-2.5 text-sm font-light">
              <li>
                <Link to="/" className="text-gray-400 hover:text-blue-400 transition-colors duration-200 hover:underline underline-offset-4 decoration-blue-400/60">
                  Dashboard
                </Link>
              </li>
              <li>
                <Link to="/tickets" className="text-gray-400 hover:text-blue-400 transition-colors duration-200 hover:underline underline-offset-4 decoration-blue-400/60">
                  Tickets
                </Link>
              </li>
              <li>
                <Link to="/profile" className="text-gray-400 hover:text-blue-400 transition-colors duration-200 hover:underline underline-offset-4 decoration-blue-400/60">
                  Mon Profil
                </Link>
              </li>
              <li>
                <a
                  href={DISCORD_SUPPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gray-400 hover:text-blue-400 transition-colors duration-200 hover:underline underline-offset-4 decoration-blue-400/60 inline-flex items-center gap-1"
                >
                  Support Discord
                  <svg className="w-3.5 h-3.5 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/5">
          <p className="text-center text-xs text-gray-500 font-light">
            © 2026 Dashboard HOLDEN. Tous droits réservés.
          </p>
        </div>
      </div>
    </footer>
  );
}
