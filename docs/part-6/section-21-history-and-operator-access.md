# Section 21 · Order history and Java operator access

[Part 6](README.md)

[Code and inline comments](section-21-code.md) · [React history and details](section-19-code.md)

### 21.1 · Verify customer ownership

- **Build React history and details.** Load history after authentication. Link the completed order to its detail view and refresh history after submission completes. Show a useful message for missing or inaccessible orders.
- **Test ownership with two accounts.** Create an order as customer A. Sign in as customer B and check both history and a direct lookup by A’s order ID. Verify the API denies the lookup and reveals no order details.

### 21.2 · Implement and verify Spring Boot operator access

- **Find the reservation identifier.** Trace how the C# workflow chooses the reservation UUID and where the order-to-reservation relationship is durably recorded. Confirm how Java can resolve the order ID. If the mapping is missing from the operator lookup path, define and test an explicit mapping before wiring Angular.
- **Add the protected Java lookup.** Define the operator route and a minimal response containing the reservation state and permitted quantities. Validate the human operator identity and enforce both the operator authority and applicable reservation access rules. Keep the existing scoped C# service call on its separate path.
- **Test the distinction.** Try an authorized human operator, a user without operator permissions, and the existing service identity through its own reservation endpoint. Record the results and exercise a missing order or reservation.

**Checkpoint.** React isolates customer orders, and Java returns reservation details only to an authorized operator.

## 21.3 · Verify and publish

Use two customers to verify ownership on history and detail. Verify a scoped operator succeeds only for an assigned order, and independently check the existing service reservation path.

**Deliverable.** Order history and details plus protected Java reservation lookup, with customer and operator access results.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 21 · Order history and Java operator access as complete only after the verification passes. Put the commands and results in this section document.

Run from the application repository root on your Part 6 feature branch. Review staged changes before committing. Adjust the path list to the files you edited.

```powershell
git status --short
git add -- apps/customer-portal services/inventory-service docs/part-6/section-21-history-and-operator-access.md README.md
git diff --cached
git commit -m "feat: add order history and protected reservation lookup"
git push -u origin HEAD
```

Confirm the commit appears on the remote feature branch. Add the commit link and verification evidence to the milestone record.
