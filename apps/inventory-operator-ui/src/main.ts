import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { operatorAuth } from './app/operator-auth';

operatorAuth.init({
  // Send the operator to Keycloak before opening the dashboard.
  onLoad: 'login-required',

  // Match the PKCE method required by the Keycloak client.
  pkceMethod: 'S256',

  // Request the optional permission that Spring Boot checks.
  scope: 'inventory.operator.read',

  // Return to the exact URL registered in the local Keycloak client.
  redirectUri: window.location.origin + '/',
})
  .then(() => bootstrapApplication(App, appConfig))
  .catch((error: unknown) => console.error('Operator app startup failed', error));
