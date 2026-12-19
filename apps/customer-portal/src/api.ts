// Why: Describe the fields the portal reads from the browser session endpoint.
export type Session = { accountId: string; userId: string; roles: string[] };
export type Product = { id: number; name: string; price: number };
export type Order = { id: number; createdAt: string; totalAmount: number };
export type Submission = { id: string; state: string; orderId?: number; failureReason?: string };
export type Attempt = { key: string; body: string };

export class HttpError extends Error {
    readonly status: number;
    readonly isValidationError: boolean;

    constructor(status: number, isValidationError = false) {
        super('Request failed (' + status + ').');
        this.status = status;
        this.isValidationError = isValidationError;
    }
}

// Why: Centralize status handling so all screens treat failed requests consistently.
async function request(url: string, init?: RequestInit) {
    // Why: Send the server-issued browser cookie with same-origin calls.
    const response = await fetch(url, { ...init, credentials: 'same-origin' });
    if (!response.ok) {
        // Why: Inspect the API's validation response before deciding whether to unlock the form.
        const problem = response.status === 400
            ? await response.json().catch(() => null)
            : null;

        const isValidationError =
            problem?.errors != null && Object.keys(problem.errors).length > 0;

        throw new HttpError(response.status, isValidationError);
    }

    // Return the successful response so callers can read its body, status, and headers.
    return response;
}

export async function read<T>(url: string, signal?: AbortSignal): Promise<T> {
    return (await request(url, { signal })).json() as Promise<T>;
}

export async function write(path: string, body?: string, key?: string, signal?: AbortSignal) {
    // Fetch a token bound to the current browser identity before each write.
    // Why: Request a fresh antiforgery token bound to the current identity.
    const { token } = await read<{ token: string }>('/api/browser-auth/csrf', signal);
    const headers: Record<string, string> = { 'X-CSRF-Token': token };
    if (body) headers['Content-Type'] = 'application/json';
    // Why: Forward the same logical submission key on retries.
    if (key) headers['Idempotency-Key'] = key;
    return request(path, { method: 'POST', headers, body, signal });
}

export async function placeOrder(attempt: Attempt, signal: AbortSignal): Promise<Order | { id: number }> {
    // Why: Submit the captured request before deciding whether to poll.
    const response = await write('/api/orders', attempt.body, attempt.key, signal);
    if (response.status === 201) return response.json();
    // Why: Follow the status URL the API returned for this specific submission.
    const location = response.headers.get('Location');
    if (response.status !== 202 || !location) throw new Error('Missing submission status URL.');
    const url = new URL(location, window.location.origin);
    // Why: Keep polling inside the expected API origin and route.
    if (url.origin !== window.location.origin ||
        !url.pathname.startsWith('/api/orders/submissions/')) {
        throw new Error('Unexpected submission status URL.');
    }
    // Bound polling and stop when the server reports a terminal state.

    // Why: Limit background requests so a pending order cannot poll forever.
    for (let check = 0; check < 15; check++) {
        const submission = await read<Submission>(url.pathname + url.search, signal);
        if (submission.state === 'Completed' && submission.orderId !== undefined &&
            submission.orderId !== null) return { id: submission.orderId };
        if (['Rejected', 'Compensated'].includes(submission.state)) throw new HttpError(409);
        await new Promise<void>(resolve => window.setTimeout(resolve, 1000));
        // Why: Stop when the page or deadline cancels this attempt.
        signal.throwIfAborted();
    }
    throw new Error('Status is still unknown. Check again using the same submission.');
}