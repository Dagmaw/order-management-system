# Section 17 · API contracts and routing

[Part 6 index](README.md) · [Project README](../../README.md)

Verify the existing APIs and document the frontend routes.

**Finish line.** Recorded HTTP responses and open routing or identity decisions.

**In this section**

- [17.1 Verify local API responses](#part6-17-1)
- [17.2 Record request types and routing](#part6-17-2)
- [17.3 Verify and publish](#part6-17-3)

<a name="concepts-17"></a>

<details>
<summary>Concepts and alternatives</summary>

| Concept and definition | Why it’s used here and what changes without it | Alternatives |
| --- | --- | --- |
| HTTP API contract and OpenAPIAn API contract defines routes, methods, inputs, status codes, response fields, and authentication. OpenAPI describes that contract in a machine-readable format. Swagger UI lets you explore and call it. | Capture the actual Orders and Inventory responses before building TypeScript clients. Without a verified contract, the UI can make wrong assumptions about fields or pending orders. | Use checked-in request examples and integration tests, or generate typed clients from OpenAPI. |
| Docker Compose and localhostCompose starts multiple local containers from a configuration file. A published port lets your browser reach a container through localhost. | Start the C# and Java APIs with their local settings. Without Compose, you must start each process and supply its environment and networking separately. | Run both services directly in Visual Studio and your Java IDE, or use a development container setup. |
| Origin, proxy, and gatewayA browser origin is the combination of scheme, hostname, and port. A development proxy or deployed gateway forwards paths to the appropriate service. | Serve the browser-facing request paths from predictable origins. Without a proxy or gateway, separately hosted apps need explicit cross-origin configuration and careful credential handling. | Use a same-origin backend-for-frontend, or use separate origins with an explicit CORS allowlist and an appropriate authentication flow. |

</details>

<a name="part6-17-1"></a>

## 17.1 · Verify local API responses

<a name="part6-17-1-1"></a>

### 17.1.1 · Locate the checkout and startup path

Open the solution and find the Compose configuration. Run the commands below from PowerShell. Check whether the API and Inventory services are up before debugging a frontend error. The Compose API uses your existing local environment settings.

<a name="part6-17-1-2"></a>

### 17.1.2 · Capture the actual HTTP contract

In [local Swagger](http://localhost:5080/swagger/index.html), record the method, URL, input fields, status, response shape, and relevant headers for each operation below. Use your completed sign-in exercise as evidence for the first two rows.

<a name="part6-17-2"></a>

## 17.2 · Record request types and routing

<a name="part6-17-2-1"></a>

### 17.2.1 · Define frontend types

Create TypeScript types from the observed JSON or existing OpenAPI document. Distinguish a completed order from a pending submission. Verify the types against a captured response before building forms.

<a name="part6-17-2-2"></a>

### 17.2.2 · Confirm same-origin routing and identity

Plan a local frontend proxy and the approved dev ingress paths. Trace which service receives each route. Confirm which human identity provider and authority the Java operator route will accept. Record unresolved operator permissions or gateway configuration as blockers.

```powershell
# Why: Use the repository root so Compose resolves the intended configuration and environment files.
Set-Location 'D:\Docs\30dayPlan\order-management-system'
# Why: Start both APIs because order submission calls Inventory for stock reservation.
docker compose up -d api inventory
# Why: Check status and published ports before diagnosing a browser request.
docker compose ps
# If a service exits, inspect its startup log.
docker compose logs --tail 60 api inventory
```

| Operation | What to capture |
| --- | --- |
| `POST /api/auth/login` | Email and password, bearer token response shape, expiry, and invalid-credentials status. |
| `GET /api/auth/me` | Account ID, application user ID, roles, and the authenticated versus anonymous result. |
| `GET /api/products` | Catalog shape, product ID, and what an empty result looks like. |
| `POST /api/orders` | Items contain product ID and quantity. Check the UUID idempotency header when durable submissions are enabled and capture the actual completion, pending, and terminal responses. |
| `GET /api/orders/submissions/{id}` | Follow the location returned on acceptance. Record state names and how ownership affects access. |
| `GET /api/orders` and `GET /api/orders/{id}` | History and detail shape and access behavior. |
| `GET /api/inventory/reservations/{id}` | Existing Java service lookup takes a reservation UUID. Trace the order-to-reservation mapping and document the new operator-facing lookup as a planned contract. |

**Checkpoint.** Explain how React and Angular reach their APIs and identify which endpoints already exist.

### Files and checks for this milestone

Read `compose.yaml`, `AuthController.cs`, `ProductsController.cs`, `OrderController.cs`, and Java’s `InventoryOperationsController.java`. Confirm the URLs and response shapes in your local environment.

Record observations in `docs/part-6/section-17-contracts-and-routing.md`. Update the short Part 6 entry in the root `README.md` once you have evidence. Section 18 begins the application code changes.

<a name="part6-17-3"></a>

## 17.3 · Verify and publish

<a name="part6-17-3-1"></a>

### 17.3.1 · Verification evidence

Record observed login, identity, catalog, submission status, and history responses. Describe the Java reservation lookup boundary and identify settings still needed for operator sign-in.

<a name="part6-17-3-2"></a>

### 17.3.2 · Deliverable and documentation

A contract and routing document with observed HTTP statuses and unresolved dev configuration.

Keep Part 6 as its own heading after Part 5 in the repository root README. Record Section 17 · API contracts and routing as complete only after the verification passes. Put the commands and results in this section document.

<a name="part6-17-3-3"></a>

### 17.3.3 · Commit and push

Run on your Part 6 feature branch from the application repository root. Review staged changes and adjust the path list as needed.

```powershell
# Why: Identify unrelated edits before staging this milestone.
git status --short
# Why: Stage the listed milestone paths so the commit has a focused review boundary.
git add -- docs/part-6 README.md
# Why: Inspect exactly what Git will include before committing.
git diff --cached
# Why: Record this verified milestone with a meaningful message.
git commit -m "docs: record frontend API contracts and routes"
# Why: Publish the feature branch and configure its remote tracking branch.
git push -u origin HEAD
```

Confirm the commit appears on the remote and record its link.
