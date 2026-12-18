# Section 22 · Angular dashboard and AWS dev release

[Part 6](README.md)

[Code and inline comments](section-22-code.md)

### 22.1 · Build the Angular reservation dashboard

- **Build one Angular screen.** Use a reactive form for order ID, a typed `HttpClient` service, and a result view. Validate the ID and show loading, found, missing, denied, and unexpected error states. Cancel or ignore older requests when a newer lookup supersedes them.
- **Connect operator authentication.** Use the approved human sign-in and gateway configuration from December 13. Make a real call to Java and confirm the route and response. Keep machine-to-machine credentials on the server.
- **Run the browser journey locally.** Sign in as a customer, browse, order, and find the result in history. Sign in separately as an operator and find the reservation for that same order. Save the test instructions and add an automated browser test for the customer journey.

### 22.2 · Verify deployment and rollback

- **Release to AWS dev.** Run the approved workflow. Verify ingress routing, HTTPS cookie behavior, both auth flows, and the deployed revision. Repeat the customer browser test and the Angular lookup against dev.
- **Retest and record rollback.** Target the highest-risk check, such as a lost order response, a failed operator permission check, or session survival during a task replacement. Record the expected result, observed result, deployed revision, and approved rollback procedure.

**Checkpoint.** One order created through the deployed React portal has an authorized reservation view in the deployed Angular dashboard. Record local and dev results by environment.

## 22.3 · Verify and publish

Run the React browser test and look up the same order in Angular. Record the tested revision, environment, failure retest and rollback procedure. Record local and AWS dev results as verified.

**Deliverable.** An Angular reservation screen, React browser test, and release evidence for both approved dev routes.

Refresh the existing one-line Part 6 entry in the repository root README. Record Section 22 · Angular dashboard and AWS dev release as complete only after the verification passes. Put the commands and results in this section document.

Run from the application repository root on your Part 6 feature branch. Review staged changes before committing. Adjust the path list to the files you edited.

```powershell
git status --short
git add -- apps/inventory-dashboard apps/customer-portal docs/part-6/section-22-angular-and-release.md README.md
git diff --cached
git commit -m "feat: deliver the Angular inventory dashboard and frontend verification"
git push -u origin HEAD
```

Confirm the commit appears on the remote feature branch. Add the commit link and verification evidence to the milestone record.

## 22.4 · LinkedIn draft

Use after the milestone assertions in the draft are verified. Replace the link placeholder with the published documentation URL.

I verified both sides of an order workflow in AWS dev. A customer placed an order through React and ASP.NET Core, then an authorized operator found the reservation through Angular and Spring Boot. I also checked that unauthorized users couldn’t read it. I’m interested in backend and full-stack roles where I can build and own workflows like this. [Link to Part 6]
