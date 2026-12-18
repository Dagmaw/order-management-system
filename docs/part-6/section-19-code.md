# Section 19 · React scaffold, API and application code

[Part 6](README.md)

### Add · apps/customer-portal · scaffold and proxy
Run from the repository root. Replace the generated App.tsx and vite.config.ts with the versions below. Remove the starter logos and App.css if unused. Keep the generated main.tsx, TypeScript settings and lockfile.

```text
npm create vite@latest apps/customer-portal -- --template react-ts
cd apps/customer-portal
npm install
npm install react-router-dom

// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:5080' } },
});
```

### Add · apps/customer-portal/src/api.ts
Keep auth calls and order requests centralized. For the pending path use the Location supplied by the Orders API. Retain the same attempt object after an ambiguous failure.

```text
export type Session = { accountId: string; userId: string; roles: string[] };
export type Product = { id: number; name: string; price: number };
export type Order = { id: number; createdAt: string; totalAmount: number };
export type Submission = { id: string; state: string; orderId?: number; failureReason?: string };
export type Attempt = { key: string; body: string };

export class HttpError extends Error {
  constructor(public status: number) { super('Request failed (' + status + ').'); }
}

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, credentials: 'same-origin' });
  if (!response.ok) throw new HttpError(response.status);
  return response;
}

export async function read<T>(url: string, signal?: AbortSignal): Promise<T> {
  return (await request(url, { signal })).json() as Promise<T>;
}

export async function write(path: string, body?: string, key?: string, signal?: AbortSignal) {
  // Fetch a token bound to the current browser identity before each write.
  const { token } = await read<{ token: string }>('/api/browser-auth/csrf', signal);
  const headers: Record<string, string> = { 'X-CSRF-Token': token };
  if (body) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  return request(path, { method: 'POST', headers, body, signal });
}

export async function placeOrder(attempt: Attempt, signal: AbortSignal): Promise<Order | { id: number }> {
  const response = await write('/api/orders', attempt.body, attempt.key, signal);
  if (response.status === 201) return response.json();
  const location = response.headers.get('Location');
  if (response.status !== 202 || !location) throw new Error('Missing submission status URL.');
  const url = new URL(location, window.location.origin);
  if (url.origin !== window.location.origin ||
      !url.pathname.startsWith('/api/orders/submissions/')) {
    throw new Error('Unexpected submission status URL.');
  }
  // Bound polling and stop when the server reports a terminal state.

  for (let check = 0; check < 15; check++) {
    const submission = await read<Submission>(url.pathname + url.search, signal);
    if (submission.state === 'Completed' && submission.orderId !== undefined &&
        submission.orderId !== null) return { id: submission.orderId };
    if (['Rejected', 'Compensated'].includes(submission.state)) throw new HttpError(409);
    await new Promise<void>(resolve => window.setTimeout(resolve, 1000));
    signal.throwIfAborted();
  }
  throw new Error('Status is still unknown. Check again using the same submission.');
}
```

### Replace · apps/customer-portal/src/App.tsx
This version keeps the customer journey small. Cancel in-flight submission requests on unmount. Retain the captured body and key until completion or confirmed rejection. Use your captured product and order DTOs if the configured API JSON differs.

```text
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BrowserRouter, Link, Navigate, Route, Routes, useNavigate, useParams,
} from 'react-router-dom';
import { HttpError, placeOrder, read, write } from './api';
import type { Attempt, Order, Product, Session } from './api';

function useRead<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError('');
    read<T>(path, controller.signal).then(setData).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [path, revision]);
  return { data, error, retry: () => setRevision(value => value + 1) };
}

function Catalog() {
  const products = useRead<Product[]>('/api/products');
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [attempt, setAttempt] = useState<Attempt>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  useEffect(() => () => active.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    const items = Object.entries(quantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([id, quantity]) => ({ productId: Number(id), quantity }));
    if (!attempt && (items.length === 0 || items.length > 10 ||
        items.some(item => !Number.isInteger(item.quantity)))) {
      setMessage('Select between 1 and 10 products with whole-number quantities.');
      return;
    }
    // Keep the exact body and UUID together when the previous result is uncertain.

    const pending = attempt ?? { key: crypto.randomUUID(), body: JSON.stringify({ items }) };
    setAttempt(pending);
    const controller = new AbortController();
    active.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 25000);
    setBusy(true);
    setMessage('Submitting or checking order status…');
    try {
      const order = await placeOrder(pending, controller.signal);
      navigate('/orders/' + order.id);
    } catch (error) {
      if (error instanceof HttpError && error.status === 409) {
        setAttempt(undefined);
        setMessage('The order was rejected or the submission conflicted.');
      } else if (error instanceof HttpError && error.status === 401) {
        setMessage('Your session expired. Sign in again before continuing.');
      } else {
        setMessage('The result is uncertain. Retry this submission to check the same order.');
      }
    } finally {
      window.clearTimeout(timeout);
      active.current = null;
      setBusy(false);
    }
  }

  if (products.error) return <p role="alert">{products.error} <button onClick={products.retry}>Retry</button></p>;
  if (!products.data) return <p>Loading catalog…</p>;
  if (products.data.length === 0) return <p>No products are available.</p>;
  return <form onSubmit={submit}>
    <h2>Catalog</h2>
    {products.data.map(product => <p key={product.id}>
      <label>{product.name} · {product.price}
        <input type="number" min="0" step="1" disabled={!!attempt}
          value={quantities[product.id] ?? 0}
          onChange={event => setQuantities({ ...quantities, [product.id]: Number(event.target.value) })} />
      </label>
    </p>)}
    <button disabled={busy}>{attempt ? 'Retry same submission' : 'Place order'}</button>
    <p role="status">{message}</p>
  </form>;
}

function History() {
  const { data, error, retry } = useRead<Order[]>('/api/orders');
  if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
  if (!data) return <p>Loading orders…</p>;
  return <><h2>Order history</h2>{data.length ? <ul>{data.map(order =>
    <li key={order.id}><Link to={'/orders/' + order.id}>Order {order.id}</Link></li>
  )}</ul> : <p>No orders yet.</p>}</>;
}

function OrderDetail() {
  const { id } = useParams();
  const { data, error } = useRead<Order>('/api/orders/' + encodeURIComponent(id ?? ''));
  if (error) return <p role="alert">Unable to open this order. {error}</p>;
  return data ? <><h2>Order {data.id}</h2><p>Total: {data.totalAmount}</p></> : <p>Loading order…</p>;
}

function Portal() {
  const [session, setSession] = useState<Session | null>();
  const [message, setMessage] = useState('');
  const navigate = useNavigate();

  async function checkSession() {
    try { setSession(await read<Session>('/api/browser-auth/me')); }
    catch (error) {
      if (error instanceof HttpError && error.status === 401) setSession(null);
      else setMessage('Unable to check session. Refresh to try again.');
    }
  }
  useEffect(() => { void checkSession(); }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setMessage('');
    try {
      await write('/api/browser-auth/login', JSON.stringify({
        email: form.get('email'), password: form.get('password'),
      }));
      await checkSession();
      navigate('/');
    } catch (error) {
      setMessage(error instanceof HttpError && error.status === 401
        ? 'Sign-in failed. Check your email and password.' : 'Unable to sign in. Try again.');
    }
  }

  async function signOut() {
    try {
      await write('/api/browser-auth/logout');
      setSession(null);
      setMessage('');
      navigate('/login');
    } catch { setMessage('Unable to sign out. Try again.'); }
  }

  if (session === undefined) return <p>{message || 'Checking session…'}</p>;
  return <main>
    <h1>Customer portal</h1>
    {session ? <>
      <nav><Link to="/">Catalog</Link> · <Link to="/orders">Orders</Link> ·
        <button onClick={() => void signOut()}>Sign out</button></nav>
      <Routes>
        <Route path="/" element={<Catalog />} />
        <Route path="/orders" element={<History />} />
        <Route path="/orders/:id" element={<OrderDetail />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </> : <form onSubmit={signIn}>
      <h2>Sign in</h2>
      <p><label>Email <input name="email" type="email" autoComplete="username" required /></label></p>
      <p><label>Password <input name="password" type="password" autoComplete="current-password" required /></label></p>
      <button>Sign in</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </main>;
}

export default function App() {
  return <BrowserRouter><Portal /></BrowserRouter>;
}
```
