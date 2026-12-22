const post = (path: string, body: object) =>
  fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/** Sends the browser to Google. Resolves to false when that couldn't start. */
export async function logInWithGoogle(): Promise<boolean> {
  try {
    const response = await post("sign-in/social", { provider: "google", callbackURL: "/", errorCallbackURL: "/" });
    const { url } = (await response.json()) as { url?: string };
    if (!response.ok || !url) return false;
    window.location.assign(url);
    return true;
  } catch {
    return false;
  }
}

/** Resolves to false when logging out didn't work. */
export async function logOut(): Promise<boolean> {
  try {
    return (await post("sign-out", {})).ok;
  } catch {
    return false;
  }
}
