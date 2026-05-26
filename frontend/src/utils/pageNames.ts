export const getPageName = (path: string): string => {
  switch (path) {
    case '/': return 'Dashboard';
    case '/admin': return 'Panel Admin';
    case '/palworld': return 'Serveur Palworld';
    case '/project-zomboid': return 'Serveur Project Zomboid';
    case '/profile': return 'Profil';
    case '/tickets': return 'Tickets';
    case '/vps': return 'VPS';
    case '/login': return 'Connexion';
    default:
      return path;
  }
};

