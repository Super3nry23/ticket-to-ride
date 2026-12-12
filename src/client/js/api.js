export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers['x-player-token'] = token;
  if (body !== undefined) headers['content-type'] = 'application/json';

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Server non raggiungibile. Controlla la connessione.', 0);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new ApiError(data?.error ?? 'Qualcosa è andato storto.', response.status);
  }
  return data;
}

export function listRooms() {
  return request('/api/rooms');
}

export function createRoom(name, gameId = 'usa', variantId = 'base') {
  return request('/api/rooms', { method: 'POST', body: { name, gameId, variantId } });
}

export function joinRoom(code, name) {
  return request(`/api/rooms/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    body: { name },
  });
}

export function getRoom(code, token) {
  return request(`/api/rooms/${encodeURIComponent(code)}`, { token });
}

export function startRoom(code, token) {
  return request(`/api/rooms/${encodeURIComponent(code)}/start`, {
    method: 'POST',
    token,
  });
}

export function sendAction(code, token, action) {
  return request(`/api/rooms/${encodeURIComponent(code)}/action`, {
    method: 'POST',
    token,
    body: { action },
  });
}
