import type { AuthContextProps } from "react-oidc-context";
import { cognitoConfig } from "./authConfig";

export async function logout(auth: AuthContextProps) {
  await auth.removeUser();

  const logoutUrl = new URL("/logout", cognitoConfig.domain);

  logoutUrl.search = new URLSearchParams({
    client_id: cognitoConfig.clientId,
    logout_uri: `${window.location.origin}/signin`,
  }).toString();

  window.location.assign(logoutUrl.toString());
}