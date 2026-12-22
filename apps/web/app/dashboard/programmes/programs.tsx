'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  engineNames,
  type Company,
  type Config,
  type Detail,
  type Engine,
  type Program,
  type Site,
  type Version,
} from './contracts';
import { Editor } from './editor';

type Selection = { programId: string; versionId?: string };
type Workspace = { programs: Program[]; sites: Site[] };
type Loaded = { detail: Detail; published?: Version };

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Une erreur est survenue.';
}

export function Programs({
  origin,
  owners,
}: {
  origin: string;
  owners: Company[];
}) {
  const [tenantId, setTenantId] = useState(owners[0]?.tenantId ?? '');
  return (
    <>
      {owners.length > 1 && (
        <label className="loyalty-company">
          Entreprise
          <select
            value={tenantId}
            onChange={(event) => setTenantId(event.target.value)}
          >
            {owners.map((owner) => (
              <option value={owner.tenantId} key={owner.tenantId}>
                {owner.legalName}
              </option>
            ))}
          </select>
        </label>
      )}
      <TenantPrograms
        key={tenantId}
        base={`${origin}/v1/tenants/${tenantId}/loyalty`}
      />
    </>
  );
}

function TenantPrograms({ base }: { base: string }) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [selection, select] = useState<Selection>();
  const [creating, setCreating] = useState(false);
  const [engine, setEngine] = useState<Engine>('STAMPS');
  const [config, setConfig] = useState<Config>({ name: '' });
  const [locationIds, setLocations] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const request = useCallback(
    async <T,>(
      path: string,
      options: { body?: unknown; signal?: AbortSignal } = {},
    ): Promise<T> => {
      const response = await fetch(base + path, {
        cache: 'no-store',
        credentials: 'include',
        signal: options.signal ?? AbortSignal.timeout(10000),
        ...(options.body !== undefined && {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(options.body),
        }),
      });
      if (!response.ok) {
        const problem: { message?: string } = await response
          .json()
          .catch(() => ({}));
        throw new Error(
          problem.message ?? `Requête impossible (${response.status}).`,
        );
      }
      return response.json();
    },
    [base],
  );

  useEffect(() => {
    const controller = new AbortController();
    const options = {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    };
    Promise.all([
      request<Program[]>('/programs', options),
      request<Site[]>('/locations', options),
    ])
      .then(([programs, sites]) => {
        if (!controller.signal.aborted) {
          setWorkspace({ programs, sites });
          setLoadError('');
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [request, refresh]);

  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    const options = {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    };
    const path = `/programs/${selection.programId}`;
    Promise.all([
      request<Detail>(path, options),
      selection.versionId
        ? request<Version>(`${path}/versions/${selection.versionId}`, options)
        : null,
    ])
      .then(([detail, published]) => {
        if (controller.signal.aborted) return;
        setLoaded({ detail, published: published ?? undefined });
        const version = published ?? detail.draft;
        setEngine(detail.engine);
        setConfig(version?.configuration ?? { name: '' });
        setLocations(version?.locationIds ?? []);
        setDirty(false);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [request, selection, refresh]);

  function navigate(target?: Selection, create = false) {
    setError('');
    setNotice('');
    setLoaded(undefined);
    setConfirm(false);
    select(target);
    setCreating(create);
    setDirty(false);
    if (create) {
      setEngine('STAMPS');
      setConfig({ name: '' });
      setLocations([]);
    }
  }

  async function submit(
    action: 'create' | 'edit' | 'validate' | 'publish' | 'derive',
  ) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action === 'create') {
        const program = await request<{ id: string }>('/programs', {
          body: { engine, configuration: config, locationIds },
        });
        navigate({ programId: program.id });
        setNotice('Brouillon créé.');
      } else if (loaded) {
        const version =
          action === 'derive' ? loaded.published : loaded.detail.draft;
        if (!version) return;
        const body =
          action === 'derive'
            ? {}
            : {
                revision: version.revision,
                ...(action === 'edit' && {
                  configuration: config,
                  locationIds,
                }),
              };
        const path = `/programs/${loaded.detail.id}/versions/${version.id}/${action}`;
        if (action === 'validate') {
          await request(path, { body });
          setNotice('La configuration enregistrée est valide.');
          return;
        }
        await request(path, { body });
        navigate({
          programId: loaded.detail.id,
          ...(action === 'publish' && { versionId: version.id }),
        });
        setNotice(
          action === 'publish' ? 'Version publiée.' : 'Brouillon enregistré.',
        );
      }
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(errorMessage(reason));
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }

  const detail = loaded?.detail;
  const published = loaded?.published;
  const draft = detail?.draft;
  const editing = creating || Boolean(draft && !published);
  const reloading = selection && !loaded && !error;

  return (
    <>
      {loadError && (
        <p role="alert">
          {loadError}{' '}
          <button
            type="button"
            onClick={() => setRefresh((value) => value + 1)}
          >
            Réessayer
          </button>
        </p>
      )}
      {!workspace && !loadError && (
        <p role="status">Chargement des programmes…</p>
      )}
      {workspace && (
        <section
          className="panel loyalty-panel"
          aria-busy={busy || Boolean(reloading)}
        >
          {!creating && !selection ? (
            <>
              <div className="loyalty-actions">
                <h2>Programmes de l’entreprise</h2>
                <button
                  type="button"
                  className="button primary"
                  onClick={() => navigate(undefined, true)}
                >
                  Créer un programme
                </button>
              </div>
              {!workspace.programs.length && <p>Aucun programme créé.</p>}
              <ul className="businesses loyalty-programs">
                {workspace.programs.map((program) => (
                  <li key={program.id}>
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => navigate({ programId: program.id })}
                    >
                      {program.name}
                    </button>
                    <span>
                      {engineNames[program.engine]} ·{' '}
                      {program.status === 'PUBLISHED' ? 'Publié' : 'Brouillon'}
                      {program.status === 'PUBLISHED' && program.hasDraft
                        ? ' · Brouillon en cours'
                        : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => navigate()}
              >
                Tous les programmes
              </button>
              {reloading && <p role="status">Chargement du programme…</p>}
              {creating && (
                <>
                  <h2>Nouveau programme</h2>
                  <label>
                    Moteur de fidélité
                    <select
                      disabled={busy}
                      value={engine}
                      onChange={(event) => {
                        setEngine(event.target.value as Engine);
                        setConfig({
                          ...config,
                          earning: undefined,
                          levels: undefined,
                        });
                      }}
                    >
                      <option value="STAMPS">Tampons</option>
                      <option value="POINTS">Points</option>
                    </select>
                  </label>
                </>
              )}
              {detail && (
                <>
                  <h2>
                    {published
                      ? `Version ${published.number} publiée`
                      : draft
                        ? `Brouillon · Version ${draft.number}`
                        : 'Programme publié'}
                  </h2>
                  <p>
                    {engineNames[detail.engine]}
                    {published?.publishedAt
                      ? ` · Publiée le ${new Date(published.publishedAt).toLocaleString('fr-MA')}`
                      : ''}
                  </p>
                  {published && (
                    <p className="muted">
                      Lecture seule · Auteur de publication{' '}
                      {published.publisherId}
                    </p>
                  )}
                </>
              )}
              {(editing || published) && (
                <Editor
                  key={published?.id ?? draft?.id ?? 'new'}
                  engine={engine}
                  value={config}
                  sites={workspace.sites}
                  locationIds={locationIds}
                  readOnly={Boolean(published) || busy}
                  change={(value) => {
                    setConfig(value);
                    setDirty(true);
                    setNotice('');
                    setConfirm(false);
                  }}
                  changeSites={(ids) => {
                    setLocations(ids);
                    setDirty(true);
                    setNotice('');
                    setConfirm(false);
                  }}
                />
              )}
              <div className="loyalty-actions">
                {editing && (
                  <button
                    className="button primary"
                    type="button"
                    disabled={busy || (!creating && !dirty)}
                    onClick={() => void submit(creating ? 'create' : 'edit')}
                  >
                    Enregistrer le brouillon
                  </button>
                )}
                {draft && !published && (
                  <>
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy || dirty}
                      onClick={() => void submit('validate')}
                    >
                      Vérifier la configuration
                    </button>
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy || dirty}
                      onClick={() => setConfirm(true)}
                    >
                      Publier…
                    </button>
                  </>
                )}
                {published && !draft && (
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() => void submit('derive')}
                  >
                    Créer un brouillon à partir de cette version
                  </button>
                )}
                {published && draft && detail && (
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() => navigate({ programId: detail.id })}
                  >
                    Ouvrir le brouillon
                  </button>
                )}
              </div>
              {confirm && (
                <div
                  className="loyalty-group"
                  role="group"
                  aria-labelledby="confirm-publication"
                >
                  <h3 id="confirm-publication">Confirmer la publication</h3>
                  <p>
                    Les règles, récompenses et établissements de cette version
                    seront figés.
                  </p>
                  <div className="loyalty-actions">
                    <button
                      type="button"
                      className="button primary"
                      disabled={busy}
                      onClick={() => void submit('publish')}
                    >
                      Confirmer la publication
                    </button>
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy}
                      onClick={() => setConfirm(false)}
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}
              {busy && <p role="status">Requête en cours…</p>}
              {error && <p role="alert">{error}</p>}
              {notice && <p role="status">{notice}</p>}
              {detail && (
                <section className="loyalty-group" aria-labelledby="historique">
                  <h3 id="historique">Historique des versions</h3>
                  {!detail.versions.length && <p>Aucune version publiée.</p>}
                  <ul className="businesses loyalty-programs">
                    {detail.versions.map((version) => (
                      <li key={version.id}>
                        <button
                          type="button"
                          className="button secondary"
                          disabled={busy || version.id === published?.id}
                          onClick={() =>
                            navigate({
                              programId: detail.id,
                              versionId: version.id,
                            })
                          }
                        >
                          Version {version.number}
                        </button>
                        <span>
                          {version.publishedAt &&
                            new Date(version.publishedAt).toLocaleDateString(
                              'fr-MA',
                            )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
