# Section 19 · React catalog and order form

[Part 6 index](README.md) · [Project README](../../README.md)

Build a typed React catalog and quantity form using authorized test data.

**Finish line.** A working catalog form and an inspected order request payload.

**In this section**

- [19.1 Create test data through approved APIs](#part6-19-1)
- [19.2 Build and validate the catalog form](#part6-19-2)
- [19.3 Verify and publish](#part6-19-3)

<a name="concepts-19"></a>

<details>
<summary>Concepts and alternatives</summary>

| Concept and definition | Why it’s used here and what changes without it | Alternatives |
| --- | --- | --- |
| TypeScript types and runtime validationA TypeScript type describes data at build time. Runtime validation checks values that arrive during execution. | Use captured product fields to shape the React client and validate order quantities before sending. A TypeScript declaration alone cannot verify an API response or protect the backend from a malformed request. | Generate types from OpenAPI, add a runtime schema validator, or hand-write small types and keep backend validation as the authority. |
| React state, forms, and API clientComponent state stores changing values such as selected quantities. A typed API client keeps request handling in one place. | Separate loading, empty, and failed catalog states and keep the form payload predictable. Without those distinctions, users may mistake a failed fetch for an empty catalog. | Use a form or query library for more complex forms and caching, or use native forms with a server-rendered UI. |
| Role-based access and application-created test dataRole-based access assigns permissions through roles. Here only authorized admins can create products. Test data created through APIs exercises the real validation path. | Use normal onboarding and admin product creation, then test that a customer is denied the admin operation. Direct inserts alone skip the application checks you need to observe. | Use an approved test fixture API or controlled fixture setup in isolated automated tests, and verify authorization separately. |

</details>

<a name="part6-19-1"></a>

## 19.1 · Create test data through approved APIs

<a name="part6-19-1-1"></a>

### 19.1.1 · Prepare local test data through the application

Register two test customers and use the authorized admin product operation. Check stock availability through the existing Inventory workflow before choosing a product for the success test.

<a name="part6-19-2"></a>

## 19.2 · Build and validate the catalog form

<a name="part6-19-2-1"></a>

### 19.2.1 · Build the React catalog

Fetch products through a typed API module. Show loading, an empty catalog, a recoverable fetch error, and the loaded products. Give the quantity controls visible labels.

<a name="part6-19-2-2"></a>

### 19.2.2 · Build the order form

Track selections by product ID. Require at least one item and a positive whole-number quantity. Verify the server’s item and quantity limits in the DTO. Validate in the browser for feedback and let the API enforce the contract.

<a name="part6-19-2-3"></a>

### 19.2.3 · Verify role boundaries

Browse as a customer, try an admin product operation with that account and confirm denial, then confirm the authorized admin can create a test product.

**Checkpoint.** Select a product with stock, change its quantity, and inspect the exact order payload React will send.

<a name="section-19-catalog"></a>

<details>
<summary>Code · Catalog and quantity controls</summary>

**Do this in order**

1. In the React portal, load the catalog with your customer signed in and inspect `GET /api/products` in Network tools.
2. Choose an in-stock product and enter a positive whole number. Test blank, zero, and invalid values and observe the messages.
3. Inspect the generated item list. Confirm each item contains the expected product ID and quantity before testing submission.

Use `Product` and `read` from [the shared React files](section-18-browser-authentication.md#section-18-react). In `apps/customer-portal/src/App.tsx`, inspect `useRead`, the quantity state, and the catalog rendering block below. Use Section 20 to exercise the submit handler.

```tsx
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
    // Why: Bound how long the browser waits before offering a retry.
    const timeout = window.setTimeout(() => controller.abort(), 25000);
    setBusy(true);
    setMessage('Submitting or checking order status…');
    try {
      const order = await placeOrder(pending, controller.signal);
      // Why: Open the committed order as soon as the API supplies its ID.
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

  // Why: Distinguish a failed request from an empty catalog.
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
```

</details>

<a name="part6-19-3"></a>

## 19.3 · Verify and publish

<a name="part6-19-3-1"></a>

### 19.3.1 · Verification evidence

Create or identify a test product with stock through the existing workflow. Verify loading, empty, and error states and validate the submitted quantity.

<a name="part6-19-3-2"></a>

### 19.3.2 · Deliverable and documentation

A React catalog and quantity form with a documented payload and validation results.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 19 · React catalog and order form as complete only after the verification passes. Put the commands and results in this section document.

<a name="part6-19-3-3"></a>

### 19.3.3 · Commit and push

Run on your Part 6 feature branch from the application repository root. Review staged changes and adjust the path list as needed.

```powershell
# Why: Identify unrelated edits before staging this milestone.
git status --short
# Why: Stage the listed milestone paths so the commit has a focused review boundary.
git add -- apps/customer-portal docs/part-6/section-19-react-catalog.md README.md
# Why: Inspect exactly what Git will include before committing.
git diff --cached
# Why: Record this verified milestone with a meaningful message.
git commit -m "feat: add the React catalog and quantity form"
# Why: Publish the feature branch and configure its remote tracking branch.
git push -u origin HEAD
```

Confirm the commit appears on the remote and record its link.
