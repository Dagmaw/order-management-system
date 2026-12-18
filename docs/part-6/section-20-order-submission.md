# Section 20 · Order submission, polling, and safe retries

[Part 6 index](README.md) · [Project README](../../README.md)

Submit one logical order, handle pending status, and recover from a lost response.

**Finish line.** Evidence that replaying the same submission produces one order.

**In this section**

- [20.1 Handle the Orders response contract](#part6-20-1)
- [20.2 Verify duplicate and failure behavior](#part6-20-2)
- [20.3 Verify and publish](#part6-20-3)
- [20.4 LinkedIn draft](#part6-20-4)

<a name="concepts-20"></a>

<details>
<summary>Concepts and alternatives</summary>

| Concept and definition | Why it’s used here and what changes without it | Alternatives |
| --- | --- | --- |
| Idempotency key and request replayA client-generated key identifies one logical submission. A retry uses the same key and payload so the backend can recognize work already started. | Use it when the server might have committed before the client lost the response. Without a stable key and server-side enforcement, resending can create another order. | Use a client-generated order identifier enforced by a database constraint, or an API contract built around an idempotent resource update. |
| Asynchronous submission and pollingA 202 response means the request was accepted for processing. Polling checks a status endpoint until the work reaches a terminal state or a deadline. | Show pending status and follow the returned location. Without checking the final state, the UI can report success prematurely or leave the customer unaware of a completed order. | Use bounded polling for this slice. Server-Sent Events or WebSockets can push status when the product needs frequent updates. |
| Timeout, cancellation, and terminal stateA timeout limits how long the client waits. Cancellation stops client work. Completed, rejected, and compensated are examples of terminal outcomes. | Stop polling when the user leaves or reaches a limit. A client timeout can still leave server work running, so verify the same submission before creating a fresh attempt. | Offer an explicit status refresh, or let users reopen a submission receipt that is backed by the server’s stored status. |

</details>

<a name="part6-20-1"></a>

## 20.1 · Handle the Orders response contract

<a name="part6-20-1-1"></a>

### 20.1.1 · Create a logical submission

Capture the submitted items and one UUID together. Keep them during retry. Disable duplicate clicks while the request is in flight. A new intentional order gets its own key.

<a name="part6-20-1-2"></a>

### 20.1.2 · Handle the response families

On `201`, show the created order. On `202`, show a pending message and use the returned status URL. Resolve the URL against the configured API and keep polling within the intended origin. On a terminal response such as a rejected or compensated `409`, show the result and stop polling.

<a name="part6-20-2"></a>

## 20.2 · Verify duplicate and failure behavior

<a name="part6-20-2-1"></a>

### 20.2.1 · Bound polling

Use a deadline or attempt limit. Stop on a terminal state, logout, navigation, or cancellation. When polling times out, show that status is still unknown and give the user a way to check again.

<a name="part6-20-2-2"></a>

### 20.2.2 · Test an ambiguous response

Simulate the client losing the response after the server can receive the request. Retry with the same UUID and body. Use history or the submission status to verify only one order exists. Also exercise an insufficient-stock or terminal-rejection case.

```typescript
// Create the attempt once. Pass the same object to any retry.
const attempt = {
  // Why: Create one UUID per intentional order so its retries can be recognized.
  idempotencyKey: crypto.randomUUID(),
  body: JSON.stringify({ items: [{ productId, quantity }] }),
};
// Set Idempotency-Key to attempt.idempotencyKey and send attempt.body.
// Include the configured antiforgery header when using the browser cookie.
```

**Checkpoint.** Explain the difference between a pending order and an unknown result after a network error. Show one order after a retry.

<a name="section-20-submission"></a>

<details>
<summary>Code · Submit once and poll the accepted order</summary>

**Do this in order**

1. Open Network tools and place one order. Note the request’s idempotency key and whether the response is `201` or `202`.
2. For `202`, inspect the returned status URL and follow its poll responses. Confirm polling ends at completion or its configured limit.
3. In isolated dev, simulate losing the response after the server receives the request. Retry the same attempt and verify the original key, body, and resulting order ID.

In `apps/customer-portal/src/api.ts`, use `placeOrder` below. In [the Catalog component](section-19-react-catalog.md#section-19-catalog), trace how `submit` retains the attempt and calls this function.

```typescript
export async function placeOrder(attempt: Attempt, signal: AbortSignal): Promise<Order | { id: number }> {
  // Why: Reuse the stored payload and key for the same logical order.
  const response = await write('/api/orders', attempt.body, attempt.key, signal);
  if (response.status === 201) return response.json();
  // Why: Use the server-supplied status URL when it accepts work asynchronously.
  const location = response.headers.get('Location');
  if (response.status !== 202 || !location) throw new Error('Missing submission status URL.');
  const url = new URL(location, window.location.origin);
  // Why: Keep status requests within the expected origin and API path.
  if (url.origin !== window.location.origin ||
      !url.pathname.startsWith('/api/orders/submissions/')) {
    throw new Error('Unexpected submission status URL.');
  }
  // Bound polling and stop when the server reports a terminal state.

  // Why: Limit the number of status checks.
  for (let check = 0; check < 15; check++) {
    const submission = await read<Submission>(url.pathname + url.search, signal);
    if (submission.state === 'Completed' && submission.orderId !== undefined &&
        submission.orderId !== null) return { id: submission.orderId };
    if (['Rejected', 'Compensated'].includes(submission.state)) throw new HttpError(409);
    await new Promise<void>(resolve => window.setTimeout(resolve, 1000));
    // Why: End polling when the caller cancels the attempt.
    signal.throwIfAborted();
  }
  throw new Error('Status is still unknown. Check again using the same submission.');
}
```

</details>

<a name="part6-20-3"></a>

## 20.3 · Verify and publish

<a name="part6-20-3-1"></a>

### 20.3.1 · Verification evidence

Capture immediate and pending outcomes as available. Replay a submission after a simulated lost response with the same key and body, and verify only one committed order.

<a name="part6-20-3-2"></a>

### 20.3.2 · Deliverable and documentation

A React submission flow with bounded polling and evidence for replay and terminal failure.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 20 · Order submission, polling, and safe retries as complete only after the verification passes. Put the commands and results in this section document.

<a name="part6-20-3-3"></a>

### 20.3.3 · Commit and push

Run on your Part 6 feature branch from the application repository root. Review staged changes and adjust the path list as needed.

```powershell
# Why: Identify unrelated edits before staging this milestone.
git status --short
# Why: Stage the listed milestone paths so the commit has a focused review boundary.
git add -- apps/customer-portal docs/part-6/section-20-order-submission.md README.md
# Why: Inspect exactly what Git will include before committing.
git diff --cached
# Why: Record this verified milestone with a meaningful message.
git commit -m "feat: handle React order submission and safe retries"
# Why: Publish the feature branch and configure its remote tracking branch.
git push -u origin HEAD
```

Confirm the commit appears on the remote and record its link. 

<a name="part6-20-4"></a>

## 20.4 · LinkedIn draft

Use after you verify the claims and replace the link placeholder.

> What happens when a customer submits an order and the response gets lost? I tested that case in my React and ASP.NET Core Order Management project. The client retried with the same idempotency key, and I verified that only one order was created. I documented the request flow and the test so another engineer can reproduce it. [Link to Section 20]
