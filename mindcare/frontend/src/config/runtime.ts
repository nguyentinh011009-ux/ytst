export function resolveMindCareBasePath(): string {
  const envBase = (import.meta.env.BASE_URL || '/mindcare/').trim();
  if (envBase && envBase !== './' && envBase !== '.') {
    return envBase.replace(/\/+$/, '') || '/mindcare';
  }
  if (typeof window !== 'undefined') {
    const match = window.location.pathname.match(/^(.*?\/mindcare)(?:\/|$)/);
    if (match?.[1]) {
      return match[1];
    }
  }
  return '/mindcare';
}

export function resolveYtsRootPath(): string {
  const mcBase = resolveMindCareBasePath();
  const root = mcBase.replace(/\/mindcare$/, '');
  return root ? `${root}/` : '/';
}

export function getMindCareApiBase(): string {
  const apiOrigin = (import.meta.env.VITE_API_ORIGIN || '').trim().replace(/\/+$/, '');
  if (apiOrigin) {
    if (apiOrigin.endsWith('/api')) {
      return apiOrigin;
    }
    return `${apiOrigin}/mindcare/api`;
  }
  return `${resolveMindCareBasePath()}/api`;
}

export function hasExternalApiOrigin(): boolean {
  return Boolean((import.meta.env.VITE_API_ORIGIN || '').trim());
}
