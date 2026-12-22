'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { commandError, postCommand } from './command';
import { minorUnits, money } from './contracts';
import { useAdminNotice } from './feedback';

type Field = {
  name: string;
  label: string;
  kind?: 'text' | 'textarea' | 'money' | 'date' | 'select';
  optional?: boolean;
  max?: number;
  initial?: string;
  options?: { value: string; label: string }[];
  when?: { name: string; value: string };
};

type Intent = {
  payload: Record<string, string | number>;
  summary: { label: string; value: string }[];
};

export function ActionForm({
  origin,
  path,
  title,
  target,
  effect,
  fields = [],
  fixed = {},
  idempotent = false,
  danger = false,
  primary = false,
}: {
  origin: string;
  path: string;
  title: string;
  target: string;
  effect: string;
  fields?: Field[];
  fixed?: Record<string, string>;
  idempotent?: boolean;
  danger?: boolean;
  primary?: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [intent, setIntent] = useState<Intent>();
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const [revision, setRevision] = useState(0);
  const [failure, setFailure] = useState('');
  const setNotice = useAdminNotice();

  useEffect(() => {
    if (intent) heading.current?.focus();
  }, [intent]);

  function open() {
    setRevision((value) => value + 1);
    setRefreshRequired(false);
    setIntent(undefined);
    setChoices({});
    setUncertain(false);
    setFailure('');
    setNotice('');
    dialog.current?.showModal();
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload: Intent['payload'] = { ...fixed };
    const summary: Intent['summary'] = [];
    try {
      for (const field of fields) {
        if (!form.has(field.name)) continue;
        const value = String(form.get(field.name)).trim();
        if (!value && field.optional) continue;
        if (!value) throw new Error(`Renseignez le champ « ${field.label} ».`);
        if (field.kind === 'money') {
          const minor = minorUnits(value);
          payload[field.name] = minor;
          summary.push({
            label: field.label,
            value: money(minor, fixed.currency ?? 'MAD'),
          });
        } else {
          payload[field.name] = value;
          summary.push({
            label: field.label,
            value:
              field.options?.find((option) => option.value === value)?.label ??
              value,
          });
        }
      }
      if (idempotent) payload.key = crypto.randomUUID();
      setFailure('');
      setIntent({ payload, summary });
    } catch (error) {
      setFailure(
        error instanceof Error ? error.message : 'Les champs sont invalides.',
      );
    }
  }

  async function send() {
    if (
      !intent ||
      pending.current ||
      refreshRequired ||
      (uncertain && !idempotent)
    )
      return;
    pending.current = true;
    setBusy(true);
    setFailure('');
    try {
      const status = await postCommand(origin, path, intent.payload);
      if (status === 201) {
        dialog.current?.close();
        setNotice('Opération enregistrée.');
        router.refresh();
      } else if (status === 401) {
        window.location.replace('/connexion?session=required');
      } else {
        const message = commandError(status);
        if (!message) throw new Error('Résultat inconnu');
        setFailure(message);
        if (status === 403 || status === 404 || status === 409)
          setRefreshRequired(true);
      }
    } catch {
      setUncertain(true);
      setFailure(
        idempotent
          ? 'Résultat incertain. Vous pouvez réessayer la même opération avec sa clé d’origine.'
          : 'Résultat incertain. Vérifiez l’état dans les données actualisées avant toute nouvelle opération.',
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="admin-action">
      <button
        ref={opener}
        type="button"
        className={`admin-button ${danger ? 'admin-danger' : primary ? '' : 'admin-secondary'}`}
        onClick={open}
      >
        {title}
      </button>
      <dialog
        ref={dialog}
        className="admin-dialog"
        aria-labelledby={id}
        onCancel={(event) => {
          if (busy || uncertain || refreshRequired) event.preventDefault();
        }}
        onClose={() => opener.current?.focus()}
      >
        <h2 id={id} ref={heading} tabIndex={-1}>
          {intent ? `Confirmer · ${title}` : title}
        </h2>
        <p>
          <strong>{target}</strong>
        </p>
        <p>{effect}</p>
        {failure && (
          <p role="alert" className="admin-alert">
            {failure}
          </p>
        )}
        {intent ? (
          <>
            {intent.summary.length > 0 && (
              <dl>
                {intent.summary.map((item) => (
                  <div key={item.label}>
                    <dt>{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="admin-actions">
              {!uncertain && !refreshRequired && (
                <button
                  type="button"
                  className="admin-button admin-secondary"
                  disabled={busy}
                  onClick={() => dialog.current?.close()}
                >
                  Fermer
                </button>
              )}
              {!uncertain && !refreshRequired && fields.length > 0 && (
                <button
                  type="button"
                  className="admin-button admin-secondary"
                  disabled={busy}
                  onClick={() => {
                    setIntent(undefined);
                    setFailure('');
                  }}
                >
                  Modifier la saisie
                </button>
              )}
              {!refreshRequired && (!uncertain || idempotent) && (
                <button
                  type="button"
                  className={`admin-button ${danger ? 'admin-danger-solid' : ''}`}
                  disabled={busy}
                  onClick={() => void send()}
                >
                  {busy
                    ? 'Envoi…'
                    : uncertain
                      ? 'Réessayer la même opération'
                      : 'Confirmer'}
                </button>
              )}
              {failure && (
                <button
                  type="button"
                  className="admin-button admin-secondary"
                  disabled={busy}
                  onClick={() => window.location.reload()}
                >
                  Actualiser les données
                </button>
              )}
            </div>
          </>
        ) : null}
        <form
          key={revision}
          hidden={Boolean(intent)}
          onSubmit={review}
          className="admin-form"
        >
          {fields
            .filter(
              (field) =>
                !field.when || choices[field.when.name] === field.when.value,
            )
            .map((field) => (
              <label key={field.name}>
                {field.label}
                {field.optional ? ' (facultatif)' : ''}
                {field.kind === 'select' ? (
                  <select
                    name={field.name}
                    required={!field.optional}
                    defaultValue={field.initial ?? ''}
                    onChange={(event) =>
                      setChoices((current) => ({
                        ...current,
                        [field.name]: event.target.value,
                      }))
                    }
                  >
                    <option value="" disabled>
                      Sélectionner
                    </option>
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : field.kind === 'textarea' ? (
                  <textarea
                    name={field.name}
                    required={!field.optional}
                    maxLength={field.max}
                    defaultValue={field.initial}
                    rows={3}
                  />
                ) : (
                  <input
                    name={field.name}
                    type={field.kind === 'date' ? 'date' : 'text'}
                    inputMode={field.kind === 'money' ? 'decimal' : undefined}
                    min={field.kind === 'date' ? '1900-01-01' : undefined}
                    max={field.kind === 'date' ? '2199-12-31' : undefined}
                    required={!field.optional}
                    maxLength={field.max}
                    defaultValue={field.initial}
                  />
                )}
              </label>
            ))}
          <div className="admin-actions">
            <button
              type="button"
              className="admin-button admin-secondary"
              onClick={() => dialog.current?.close()}
            >
              Fermer
            </button>
            <button className="admin-button" type="submit">
              Vérifier avant envoi
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
