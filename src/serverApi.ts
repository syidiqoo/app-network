import { INVALID_FILE_MESSAGE, parseProjectText, serializeProject } from './model';
import type { NettopoProject } from './types';

export type ServerProjectMeta = {
  id: string;
  name: string;
  updatedAt: number;
  size: number;
  createdBy: string | null;
  updatedBy: string | null;
};

export type UserRole = 'admin' | 'user';

export type AuthUser = {
  username: string;
  role: UserRole;
  createdAt: number;
};

export class ServerApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ServerApiError';
    this.status = status;
  }
}

const API_BASE = 'api/projects';
const USERS_BASE = 'api/users';
const AUTH_BASE = 'api/auth';
const OFFLINE_MESSAGE = "Can't reach the project server. Check that the NetTopo server is running.";
export const UNAUTHORIZED_EVENT = 'nettopo:unauthorized';

export function serverErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The server request failed.';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nullableName(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function parseMeta(value: unknown): ServerProjectMeta {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.updatedAt !== 'number' ||
    typeof value.size !== 'number'
  ) {
    throw new ServerApiError('The server returned an unexpected response.');
  }
  return {
    id: value.id,
    name: value.name,
    updatedAt: value.updatedAt,
    size: value.size,
    createdBy: nullableName(value.createdBy),
    updatedBy: nullableName(value.updatedBy),
  };
}

function parseUser(value: unknown): AuthUser {
  if (
    !isRecord(value) ||
    typeof value.username !== 'string' ||
    (value.role !== 'admin' && value.role !== 'user') ||
    typeof value.createdAt !== 'number'
  ) {
    throw new ServerApiError('The server returned an unexpected response.');
  }
  return { username: value.username, role: value.role, createdAt: value.createdAt };
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ServerApiError(OFFLINE_MESSAGE);
  }
  if (!response.ok) {
    let message = '';
    try {
      const data: unknown = await response.json();
      if (isRecord(data) && typeof data.error === 'string') message = data.error;
    } catch {
      // Fall back to the generic status message below.
    }
    if (response.status === 401 && !path.startsWith(AUTH_BASE) && typeof window !== 'undefined') {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    if (response.status === 404 && path.startsWith(`${API_BASE}/`)) {
      throw new ServerApiError('This project is no longer on the server.', 404);
    }
    throw new ServerApiError(message || `The server request failed (${response.status}).`, response.status);
  }
  return response;
}

export async function getSession(): Promise<AuthUser | null> {
  let response: Response;
  try {
    response = await fetch(`${AUTH_BASE}/me`);
  } catch {
    throw new ServerApiError(OFFLINE_MESSAGE);
  }
  if (response.status === 401) return null;
  if (!response.ok) throw new ServerApiError(`The server request failed (${response.status}).`, response.status);
  const data: unknown = await response.json();
  if (!isRecord(data)) throw new ServerApiError('The server returned an unexpected response.');
  return parseUser(data.user);
}

export async function loginUser(username: string, password: string): Promise<AuthUser> {
  const response = await request(`${AUTH_BASE}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data: unknown = await response.json();
  if (!isRecord(data)) throw new ServerApiError('The server returned an unexpected response.');
  return parseUser(data.user);
}

export async function logoutUser(): Promise<void> {
  await request(`${AUTH_BASE}/logout`, { method: 'POST' });
}

export async function listUsers(): Promise<AuthUser[]> {
  const response = await request(USERS_BASE);
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new ServerApiError('The server returned an unexpected response.');
  return data.map(parseUser);
}

export async function createUser(input: {
  username: string;
  password: string;
  role: UserRole;
}): Promise<AuthUser> {
  const response = await request(USERS_BASE, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data: unknown = await response.json();
  return parseUser(data);
}

export async function updateUser(
  username: string,
  patch: { role?: UserRole; password?: string },
): Promise<AuthUser> {
  const response = await request(`${USERS_BASE}/${encodeURIComponent(username)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data: unknown = await response.json();
  return parseUser(data);
}

export async function deleteUser(username: string): Promise<void> {
  await request(`${USERS_BASE}/${encodeURIComponent(username)}`, { method: 'DELETE' });
}

export async function listServerProjects(): Promise<ServerProjectMeta[]> {
  const response = await request(API_BASE);
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new ServerApiError('The server returned an unexpected response.');
  return data.map(parseMeta);
}

export async function fetchServerProject(id: string): Promise<NettopoProject> {
  const response = await request(`${API_BASE}/${encodeURIComponent(id)}`);
  const text = await response.text();
  try {
    return parseProjectText(text);
  } catch {
    throw new ServerApiError(INVALID_FILE_MESSAGE);
  }
}

export async function createServerProject(project: NettopoProject): Promise<ServerProjectMeta> {
  const response = await request(API_BASE, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: serializeProject(project),
  });
  return parseMeta(await response.json());
}

export async function updateServerProject(id: string, project: NettopoProject): Promise<ServerProjectMeta> {
  try {
    const response = await request(`${API_BASE}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: serializeProject(project),
    });
    return parseMeta(await response.json());
  } catch (error) {
    if (error instanceof ServerApiError && error.status === 404) {
      throw new ServerApiError('This project is no longer on the server. Use Save as to save it as a new project.', 404);
    }
    throw error;
  }
}

export async function deleteServerProject(id: string): Promise<void> {
  await request(`${API_BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
