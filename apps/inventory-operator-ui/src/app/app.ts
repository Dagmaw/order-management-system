import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { operatorAuth } from './operator-auth';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('inventory-operator-ui');
  protected readonly lookupMessage = signal('');

  protected async lookupOrder17(): Promise<void> {
    this.lookupMessage.set('Looking up Order 17…');

    try {
      // Refresh the token if it has less than 30 seconds remaining.
      await operatorAuth.updateToken(30);
      const token = operatorAuth.token;

      if (!token) {
        this.lookupMessage.set('Sign in again before looking up a reservation.');
        return;
      }

      const response = await fetch('/api/operator/orders/17/reservation', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        this.lookupMessage.set(`Lookup returned HTTP ${response.status}.`);
        return;
      }

      const reservation: { status: string } = await response.json();
      this.lookupMessage.set(`Order 17 reservation: ${reservation.status}`);
    } catch {
      this.lookupMessage.set('Could not complete the lookup. Check Network and try again.');
    }
  }
}
