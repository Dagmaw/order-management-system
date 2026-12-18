# Section 17 · API contracts and routing

[Part 6](README.md)

The contract checks below use the existing local APIs.

### 17.1 · Verify local API responses

- **Locate the checkout and startup path.** Open the solution and find the Compose configuration. Run the commands below from PowerShell. Check whether the API and Inventory services are up before debugging a frontend error. The Compose API uses your existing local environment settings.
- **Capture the actual HTTP contract.** In [local Swagger](http://localhost:5080/swagger/index.html), record the method, URL, input fields, status, response shape, and relevant headers for each operation below. Use your completed sign-in exercise as evidence for the first two rows.

### 17.2 · Record request types and routing

- **Define frontend types.** Create TypeScript types from the observed JSON or existing OpenAPI document. Distinguish a completed order from a pending submission. Verify the types against a captured response before building forms.
- **Confirm same-origin routing and identity.** Plan a local frontend proxy and the approved dev ingress paths. Trace which service receives each route. Confirm which human identity provider and authority the Java operator route will accept. Record unresolved operator permissions or gateway configuration as blockers.

```text
Set-Location 'D:\Docs\30dayPlan\order-management-system'
docker compose up -d api inventory
docker compose ps
# If a service exits, inspect its startup log.
docker compose logs --tail 60 api inventory
```

| Operation | What to capture |
|---|---|
| `POST /api/auth/login` | Email and password, bearer token response shape, expiry, and invalid-credentials status. |
| `GET /api/auth/me` | Account ID, application user ID, roles, and the authenticated versus anonymous result. |
| `GET /api/products` | Catalog shape, product ID, and what an empty result looks like. |
| `POST /api/orders` | Items contain product ID and quantity. Check the UUID idempotency header when durable submissions are enabled and capture the actual completion, pending, and terminal responses. |
| `GET /api/orders/submissions/{id}` | Follow the location returned on acceptance. Record state names and how ownership affects access. |
| `GET /api/orders` and `GET /api/orders/{id}` | History and detail shape and access behavior. |
| `GET /api/inventory/reservations/{id}` | Existing Java service lookup takes a reservation UUID. Trace the order-to-reservation mapping and document the new operator-facing lookup as a planned contract. |

**Checkpoint.** Explain how React and Angular reach their APIs and identify which endpoints already exist.

## 17.3 · Verify and publish

Record observed login, identity, catalog, submission status, and history responses. Describe the Java reservation lookup boundary and identify settings still needed for operator sign-in.

**Deliverable.** A contract and routing document with observed HTTP statuses and unresolved dev configuration.

Add the Part 6 link under Part 5 in the repository root README. Record Section 17 · API contracts and routing as complete only after the verification passes. Put the commands and results in this section document.

Run from the application repository root on your Part 6 feature branch. Review staged changes before committing. Adjust the path list to the files you edited.

```powershell
git status --short
git add -- docs/part-6 README.md
git diff --cached
git commit -m "docs: record frontend API contracts and routes"
git push -u origin HEAD
```

Confirm the commit appears on the remote feature branch. Add the commit link and verification evidence to the milestone record.
