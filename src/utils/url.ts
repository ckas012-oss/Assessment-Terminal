export function getPublicUrl(path: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const cleanOrigin = origin.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : '/' + path;
  return cleanOrigin ? `${cleanOrigin}${normalizedPath}` : normalizedPath;
}


