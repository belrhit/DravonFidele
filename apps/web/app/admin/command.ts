export async function postCommand(
  origin: string,
  path: string,
  payload: object,
) {
  const response = await fetch(`${origin}/v1/platform/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify(payload),
  });
  return response.status;
}

export function commandError(status: number) {
  if (status === 400) return 'Vérifiez les champs et les valeurs saisies.';
  if (status === 403) return 'Cette session ne permet plus cette opération.';
  if (status === 404)
    return 'La ressource est introuvable. Actualisez les données.';
  if (status === 409)
    return 'L’état a changé ou cette opération existe déjà. Actualisez les données avant une nouvelle saisie.';
  if (status === 429) return 'Trop de requêtes. Attendez avant de réessayer.';
  if (status === 413)
    return 'Les informations envoyées sont trop volumineuses.';
  return undefined;
}
