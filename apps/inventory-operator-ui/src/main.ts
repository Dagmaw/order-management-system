import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { initializeOperatorAuth } from './app/operator-auth';

initializeOperatorAuth()
  .then((authenticated) => {
    if (authenticated) {
      return bootstrapApplication(App, appConfig);
    }

    return undefined;
  })
  .catch((error: unknown) => console.error('Operator app startup failed', error));