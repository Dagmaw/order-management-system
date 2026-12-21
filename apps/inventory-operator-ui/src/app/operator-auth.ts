import Keycloak from 'keycloak-js';
import { UserManager } from 'oidc-client-ts';

const devHost = 'inventory-dev.kaddigitalsolutions.com';
const devResource = `https://${devHost}`;
const useCognito = window.location.hostname === devHost;

const cognito = useCognito
  ? new UserManager({
      authority: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_NeEXmMBei',
      client_id: '3mpedcstb5f3vi6lo4c4nr76fg',
      redirect_uri: `${devResource}/`,
      response_type: 'code',
      scope: `openid email ${devResource}/reservations.read`,
      resource: devResource,
      disablePKCE: false,
      automaticSilentRenew: false,
    })
  : undefined;

const keycloak = useCognito
  ? undefined
  : new Keycloak({
      url: 'http://localhost:8180',
      realm: 'oms-local',
      clientId: 'inventory-operator-ui',
    });

export async function initializeOperatorAuth(): Promise<boolean> {
  if (cognito) {
    const query = new URLSearchParams(window.location.search);

    if (query.has('code') || query.has('error')) {
      await cognito.signinRedirectCallback();
      window.history.replaceState(null, '', window.location.pathname);
      return true;
    }

    const user = await cognito.getUser();
    if (user && !user.expired) {
      return true;
    }

    await cognito.signinRedirect();
    return false;
  }

  return keycloak!.init({
    onLoad: 'login-required',
    pkceMethod: 'S256',
    scope: 'inventory.operator.read',
    redirectUri: `${window.location.origin}/`,
  });
}

export async function getOperatorAccessToken(): Promise<string | undefined> {
  if (cognito) {
    const user = await cognito.getUser();
    return user && !user.expired ? user.access_token : undefined;
  }

  await keycloak!.updateToken(30);
  return keycloak!.token;
}