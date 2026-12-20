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
  // Why: Exercise the existing catalog endpoint through the typed client.
  const products = useRead<Product[]>('/api/products');
  // Why: Keep each product’s quantity keyed by its ID for predictable payload construction.
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  // Why: Retain the exact key and body while the previous result is uncertain.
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
    if (!attempt) {
      // Validate the original inputs because the filter removes negative quantities.
      const hasInvalidQuantity = Object.values(quantities).some(
          quantity => !Number.isInteger(quantity) || quantity < 0 || quantity > 1000,
      );

      if (hasInvalidQuantity) {
        setMessage('Enter a whole-number quantity from 1 to 1,000, or 0 to skip a product.');
        return;
      }

      if (items.length < 1 || items.length > 10) {
        setMessage('Select between 1 and 10 products.');
        return;
      }
    }
    // Keep the exact body and UUID together when the previous result is uncertain.

    const pending = attempt ?? { key: crypto.randomUUID(), body: JSON.stringify({ items }) };
    setAttempt(pending);
    const controller = new AbortController();
    active.current = controller;
    // Why: Bound how long the browser waits before offering a retry.
    const timeout = window.setTimeout(() => controller.abort(), 25000);
    setBusy(true);
    setMessage('Submitting or checking order status…');
    try {
      const order = await placeOrder(pending, controller.signal);
      // Why: Open the committed order as soon as the API supplies its ID.
      navigate('/orders/' + order.id);
    } catch (error) {
    if (error instanceof HttpError && error.isValidationError) {
      // The API rejected the submitted values. Let the customer edit the form.
      setAttempt(undefined);
      setMessage('Check the selected products and enter quantities from 1 to 1,000.');
    } else if (error instanceof HttpError && error.status === 409) {
      // Stop retrying this attempt after a rejection or submission conflict.
      setAttempt(undefined);
      setMessage('The order was rejected or the submission conflicted.');
    } else if (error instanceof HttpError && error.status === 401) {
      // Keep the saved attempt because the session may have expired during polling.
      setMessage('Your session expired. Sign in again and check Orders before submitting again.');
    } else {
      // The order may already exist. Keep the original key and body for retry.
      setMessage('The result is uncertain. Retry this submission to check the same order.');
    }
  } finally {
      window.clearTimeout(timeout);
      active.current = null;
      setBusy(false);
    }
  }

  // Why: Distinguish a failed request from an empty catalog.
  if (products.error) return <p role="alert">{products.error} <button onClick={products.retry}>Retry</button></p>;
  if (!products.data) return <p>Loading catalog…</p>;
  if (products.data.length === 0) return <p>No products are available.</p>;
  return <form className="portal-panel catalog" onSubmit={submit}>
    <h2>Catalog</h2>
    {products.data.map(product => <p key={product.id}>
      <label>{product.name} · {product.price}
        <input type="number" min="0" max={1000} step="1" disabled={!!attempt}
               value={quantities[product.id] ?? 0}
               onChange={event => setQuantities({ ...quantities, [product.id]: Number(event.target.value) })} />
      </label>
    </p>)}
    <button disabled={busy}>{attempt ? 'Retry same submission' : 'Place order'}</button>
    <p role="status">{message}</p>
  </form>;
}

function History() {
  // Why: Load history through the Orders API under the current identity.
  const { data, error, retry } = useRead<Order[]>('/api/orders');
  if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
  if (!data) return <p>Loading orders…</p>;
  return <section className="portal-panel"><h2>Order history</h2>{data.length ? <ul className="order-history">{data.map(order =>
      <li key={order.id}><Link to={'/orders/' + order.id}>Order {order.id}</Link></li>
  )}</ul> : <p>No orders yet.</p>}</section>;
}

function OrderDetail() {
  const { id } = useParams();
  const { data, error } = useRead<Order>('/api/orders/' + encodeURIComponent(id ?? ''));
  if (error) return <p role="alert">Unable to open this order. {error}</p>;
  return data ? <section className="portal-panel"><h2>Order {data.id}</h2><p>Total: {data.totalAmount}</p></section> : <p>Loading order…</p>;
}

function Portal() {
  const [session, setSession] = useState<Session | null>();
  const [message, setMessage] = useState('');
  const navigate = useNavigate();

  // Why: Restore signed-in state from the server after a page refresh.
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

  // Why: Send a server logout request so the stored session is revoked.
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
      <nav aria-label="Customer portal"><Link to="/">Catalog</Link> <Link to="/orders">Orders</Link>
        <button onClick={() => void signOut()}>Sign out</button></nav>
      <Routes>
        <Route path="/" element={<Catalog />} />
        <Route path="/orders" element={<History />} />
        <Route path="/orders/:id" element={<OrderDetail />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </> : <form className="portal-panel sign-in" onSubmit={signIn}>
      <h2>Sign in</h2>
      <p><label>Email <input name="email" type="email" autoComplete="username" required /></label></p>
      <p><label>Password <input name="password" type="password" autoComplete="current-password" required /></label></p>
      <button>Sign in</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </main>;
}

export default function App() {
  // Why: Keep navigation and direct order-detail URLs consistent.
  return <BrowserRouter><Portal /></BrowserRouter>;
}