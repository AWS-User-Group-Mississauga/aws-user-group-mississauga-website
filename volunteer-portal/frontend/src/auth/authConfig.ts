function getRequiredEnv(name: string, value: string | undefined): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

export const cognitoConfig = {
  authority: getRequiredEnv('VITE_COGNITO_AUTHORITY', import.meta.env.VITE_COGNITO_AUTHORITY),
  clientId: getRequiredEnv('VITE_COGNITO_CLIENT_ID', import.meta.env.VITE_COGNITO_CLIENT_ID),
  domain: getRequiredEnv('VITE_COGNITO_DOMAIN', import.meta.env.VITE_COGNITO_DOMAIN),
  responseType: getRequiredEnv('VITE_COGNITO_RESPONSE_TYPE', import.meta.env.VITE_COGNITO_RESPONSE_TYPE),
  scope: getRequiredEnv('VITE_COGNITO_SCOPE', import.meta.env.VITE_COGNITO_SCOPE),
};

export const cognitoAuthConfig = {
  authority: cognitoConfig.authority,
  client_id: cognitoConfig.clientId,
  redirect_uri: `${window.location.origin}/callback`,
  response_type: cognitoConfig.responseType,
  scope: cognitoConfig.scope,
  onSigninCallback: () => {
    window.history.replaceState({}, document.title, window.location.pathname);
  },
};
