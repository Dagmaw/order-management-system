# Section 20 · Order submission, polling, and safe retries

[Part 6](README.md)

[Code and inline comments](section-19-code.md)

### 20.1 · Handle the Orders response contract

- **Create a logical submission.** Capture the submitted items and one UUID together. Keep them during retry. Disable duplicate clicks while the request is in flight. A new intentional order gets its own key.
- **Handle the response families.** On `201`, show the created order. On `202`, show a pending message and use the returned status URL. Resolve the URL against the configured API and keep polling within the intended origin. On a terminal response such as a rejected or compensated `409`, show the result and stop polling.

### 20.2 · Verify duplicate and failure behavior

- **Bound polling.** Use a deadline or attempt limit. Stop on a terminal state, logout, navigation, or cancellation. When polling times out, show that status is still unknown and give the user a way to check again.
- **Test an ambiguous response.** Simulate the client losing the response after the server can receive the request. Retry with the same UUID and body. Use history or the submission status to verify only one order exists. Also exercise an insufficient-stock or terminal-rejection case.

```text
// Create the attempt once. Pass the same object to any retry.
const attempt = {
  idempotencyKey: crypto.randomUUID(),
  body: JSON.stringify({ items: [{ productId, quantity }] }),
};
// Set Idempotency-Key to attempt.idempotencyKey and send attempt.body.
// Include the configured antiforgery header when using the browser cookie.
```

**Checkpoint.** Explain the difference between a pending order and an unknown result after a network error. Show one order after a retry.

## 20.3 · Verify and publish

Capture immediate and pending outcomes as available. Replay a submission after a simulated lost response with the same key and body, and verify only one committed order.

**Deliverable.** A React submission flow with bounded polling and evidence for replay and terminal failure.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 20 · Order submission, polling, and safe retries as complete only after the verification passes. Put the commands and results in this section document.

Run from the application repository root on your Part 6 feature branch. Review staged changes before committing. Adjust the path list to the files you edited.

```powershell
git status --short
git add -- apps/customer-portal docs/part-6/section-20-order-submission.md README.md
git diff --cached
git commit -m "feat: handle React order submission and safe retries"
git push -u origin HEAD
```

Confirm the commit appears on the remote feature branch. Add the commit link and verification evidence to the milestone record.

## 20.4 · LinkedIn draft

Use after the milestone assertions in the draft are verified. Replace the link placeholder with the published documentation URL.

What happens when a customer submits an order and the response gets lost? I tested that case in my React and ASP.NET Core Order Management project. The client retried with the same idempotency key, and I verified that only one order was created. I documented the request flow and the test so another engineer can reproduce it. [Link to Section 20]
