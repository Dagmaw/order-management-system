import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { operatorAuth } from './operator-auth';

interface Reservation {
  reservationId: string;
  status: string;
  items: { productId: number; quantity: number }[];
}
@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('inventory-operator-ui');
  protected readonly lookupMessage = signal('');

  protected async lookupOrder(orderIdText: string): Promise<void> {
    const orderId = Number(orderIdText);
    this.result.set(null);

    if (
      !/^[0-9]+$/.test(orderIdText.trim()) ||
      !Number.isInteger(orderId) ||
      orderId < 1 ||
      orderId > 2_147_483_647
    ) {
      this.lookupMessage.set('Enter a valid positive order ID.');
      return;
    }

    this.lookupMessage.set(`Looking up Order ${orderId}…`);

    try {
      // Refresh the token if it has less than 30 seconds remaining.
      await operatorAuth.updateToken(30);
      const token = operatorAuth.token;

      if (!token) {
        this.lookupMessage.set('Sign in again before looking up a reservation.');
        return;
      }

      const response = await fetch(`/api/operator/orders/${orderId}/reservation`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 404) {
        this.lookupMessage.set('No reservation is available for this order.');
        return;
      }

      if (!response.ok) {
        this.lookupMessage.set(`Lookup returned HTTP ${response.status}.`);
        return;
      }

      const reservation: Reservation = await response.json();
      this.result.set({ orderId, reservation });
      this.lookupMessage.set('');
    } catch {
      this.lookupMessage.set('Could not complete the lookup. Check Network and try again.');
    }
  }

  protected readonly result = signal<{
    orderId: number;
    reservation: Reservation;
  } | null>(null);
}
