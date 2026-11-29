export function getPublicUrl(path: string): string {
  let origin = typeof window !== 'undefined' ? window.location.origin : '';
  
  // If running locally on localhost/127.0.0.1, fallback to the public AI Studio preview domain
  // so QR codes scanned on physical mobile phones resolve to the real public deployment.
  if (!origin || origin.includes('localhost') || origin.includes('127.0.0.1') || origin.includes('0.0.0.0')) {
    origin = 'https://ais-pre-ss55l6dzququkggmw3iumz-671266962559.asia-east1.run.app';
  } else if (origin.includes('ais-dev-')) {
    // If we are in the AI Studio dev environment, replace 'ais-dev-' with 'ais-pre-'
    // to ensure the URL is publicly accessible on external mobile devices without Google Sign-In.
    origin = origin.replace('ais-dev-', 'ais-pre-');
  }
  
  const cleanOrigin = origin.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : '/' + path;
  return `${cleanOrigin}${normalizedPath}`;
}


