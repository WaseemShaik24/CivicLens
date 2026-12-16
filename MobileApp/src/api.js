let serverUrl = 'http://10.119.73.185:3000';

export function getServerUrl() {
  return serverUrl;
}

export function setServerUrl(nextUrl) {
  if (nextUrl && nextUrl.trim()) {
    serverUrl = nextUrl.trim().replace(/\/+$/, '');
  }
}

export async function apiRequest(path, { method = 'GET', body = null, token = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${serverUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    throw new Error(data?.error || data?.message || `HTTP ${res.status}`);
  }
  return data;
}
