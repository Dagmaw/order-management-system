import Keycloak from 'keycloak-js';
export const operatorAuth = new Keycloak({
  url: 'http://localhost:8180',
  realm: 'oms-local',
  clientId: 'inventory-operator-ui'
});
