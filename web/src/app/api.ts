import type { NewTransaction } from './parser';

export interface Transaction {
  id: number;
  date: string;
  time: string | null;
  payee: string;
  amount: number;
  isCredit: boolean;
  category: string;
  note: string | null;
  utr: string | null;
  reviewed: boolean;
}

/** Unverified lists amounts in the answer that are not in the user's own figures. */
export interface Answer { answer: string; unverified: string[] }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function call<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'The server could not be reached.');
  }
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!response.ok) throw new ApiError(response.status, errorText(response.status, data));
  return data as T;
}

function errorText(status: number, data: any): string {
  // Validation messages, such as password rules, come from ASP.NET Core Identity.
  const details = Object.values((data?.errors ?? {}) as Record<string, string[]>).flat();
  if (details.length) return details.join(' ');
  if (status === 401) return 'Please sign in.';
  if (status === 429) return 'Too many requests. Try again later.';
  return data?.detail && data.detail !== 'Failed' ? data.detail : 'Something went wrong. Please try again.';
}

// Sign-in uses an HttpOnly cookie, so page scripts never see a token.
export const api = {
  register: (email: string, password: string) => call<void>('/auth/register', 'POST', { email, password }),
  signIn: async (email: string, password: string) => {
    try {
      await call<void>('/auth/login?useCookies=true', 'POST', { email, password });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) throw new ApiError(401, 'Wrong email or password.');
      throw e;
    }
  },
  signOut: () => call<void>('/auth/logout', 'POST', {}),
  list: () => call<Transaction[]>('/api/transactions'),
  add: (items: NewTransaction[]) => call<{ added: number; skipped: number }>('/api/transactions', 'POST', items),
  label: (id: number, category: string, note: string | null, done = false) =>
    call<void>(`/api/transactions/${id}`, 'PATCH', { category, note, done }),
  budget: async () => (await call<{ monthly: number | null }>('/api/budget')).monthly,
  setBudget: (monthly: number | null) => call<void>('/api/budget', 'PUT', { monthly }),
  deleteAll: () => call<void>('/api/transactions', 'DELETE'),
  deleteAccount: (password: string) => call<void>('/api/account/delete', 'POST', { password }),
  ask: (question: string, consent: boolean) => call<Answer>('/api/ask', 'POST', { question, consent }),
};
