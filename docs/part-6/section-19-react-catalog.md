# Section 19 · React catalog and order form

[Part 6](README.md)

[Code and inline comments](section-19-code.md)

### 19.1 · Create test data through approved APIs

- **Prepare local test data through the application.** Register two test customers and use the authorized admin product operation. Check stock availability through the existing Inventory workflow before choosing a product for the success test.
- **Build the React catalog.** Fetch products through a typed API module. Show loading, an empty catalog, a recoverable fetch error, and the loaded products. Give the quantity controls visible labels.

### 19.2 · Build and validate the catalog form

- **Build the order form.** Track selections by product ID. Require at least one item and a positive whole-number quantity. Verify the server’s item and quantity limits in the DTO. Validate in the browser for feedback and let the API enforce the contract.
- **Verify role boundaries.** Browse as a customer, try an admin product operation with that account and confirm denial, then confirm the authorized admin can create a test product.

**Checkpoint.** Select a product with stock, change its quantity, and inspect the exact order payload React will send.

## 19.3 · Verify and publish

Create or identify a test product with stock through the existing workflow. Verify loading, empty, and error states and validate the submitted quantity.

**Deliverable.** A React catalog and quantity form with a documented payload and validation results.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 19 · React catalog and order form as complete only after the verification passes. Put the commands and results in this section document.

Run from the application repository root on your Part 6 feature branch. Review staged changes before committing. Adjust the path list to the files you edited.

```powershell
git status --short
git add -- apps/customer-portal docs/part-6/section-19-react-catalog.md README.md
git diff --cached
git commit -m "feat: add the React catalog and quantity form"
git push -u origin HEAD
```

Confirm the commit appears on the remote feature branch. Add the commit link and verification evidence to the milestone record.
