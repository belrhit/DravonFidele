'use client';

import { useState } from 'react';
import type { Config, Eligibility, Engine, Reward, Site } from './contracts';

function TextField({
  label,
  value,
  change,
  type = 'text',
}: {
  label: string;
  value?: string;
  change: (value: string) => void;
  type?: string;
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value ?? ''}
        onChange={(event) => change(event.target.value)}
      />
    </label>
  );
}

function NumberField({
  label,
  value,
  change,
}: {
  label: string;
  value?: number;
  change: (value?: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        step="1"
        value={value ?? ''}
        onChange={(event) => {
          change(
            event.target.value === '' ? undefined : event.target.valueAsNumber,
          );
        }}
      />
    </label>
  );
}

function SelectField<T extends string>({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value?: T;
  options: ReadonlyArray<readonly [T, string]>;
  change: (value: T) => void;
}) {
  return (
    <label>
      {label}
      <select
        value={value ?? ''}
        onChange={(event) => change(event.target.value as T)}
      >
        {value === undefined && (
          <option value="" disabled>
            Choisir
          </option>
        )}
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function EligibilityFields({
  value = {},
  change,
}: {
  value?: Eligibility;
  change: (value: Eligibility) => void;
}) {
  return (
    <div className="loyalty-grid">
      <NumberField
        label="Montant minimum (unités mineures)"
        value={value.minimumMinor}
        change={(minimumMinor) => change({ ...value, minimumMinor })}
      />
      <NumberField
        label="Montant maximum (unités mineures)"
        value={value.maximumMinor}
        change={(maximumMinor) => change({ ...value, maximumMinor })}
      />
      <TextField
        label="Conditions particulières"
        value={value.conditions}
        change={(conditions) => change({ ...value, conditions })}
      />
      <TextField
        label="Exclusions"
        value={value.exclusions}
        change={(exclusions) => change({ ...value, exclusions })}
      />
    </div>
  );
}

function Sites({
  sites,
  selected,
  change,
}: {
  sites: Site[];
  selected: string[];
  change: (value: string[]) => void;
}) {
  const available = new Set(sites.map((site) => site.id));
  const options = [
    ...sites,
    ...selected
      .filter((id) => !available.has(id))
      .map((id) => ({ id, name: `Établissement indisponible (${id})` })),
  ];
  if (!options.length) return <p>Aucun établissement disponible.</p>;
  return (
    <div className="loyalty-sites">
      {options.map(({ id, name }) => (
        <label key={id}>
          <input
            type="checkbox"
            checked={selected.includes(id)}
            onChange={(event) =>
              change(
                event.target.checked
                  ? [...selected, id]
                  : selected.filter((selection) => selection !== id),
              )
            }
          />
          {name}
        </label>
      ))}
    </div>
  );
}

const steps = ['Règles', 'Récompenses', 'Établissements'] as const;

export function Editor({
  engine,
  value,
  change,
  sites,
  locationIds,
  changeSites,
  readOnly,
}: {
  engine: Engine;
  value: Config;
  change: (config: Config) => void;
  sites: Site[];
  locationIds: string[];
  changeSites: (ids: string[]) => void;
  readOnly?: boolean;
}) {
  const [step, setStep] = useState<(typeof steps)[number]>('Règles');
  const earning = value.earning ?? {};
  const limits = value.limits ?? {};
  const expiration = value.expiration ?? { mode: 'NONE' };
  const rewards = value.rewards ?? [];
  const levels = value.levels ?? [];
  const tiers = earning.tiers ?? [];
  function updateReward(index: number, reward: Reward) {
    change({
      ...value,
      rewards: rewards.map((item, position) =>
        position === index ? reward : item,
      ),
    });
  }

  return (
    <>
      <nav className="loyalty-actions" aria-label="Configuration">
        {steps.map((entry) => (
          <button
            key={entry}
            type="button"
            className={entry === step ? 'button primary' : 'button secondary'}
            aria-pressed={entry === step}
            onClick={() => setStep(entry)}
          >
            {entry}
          </button>
        ))}
      </nav>
      <fieldset className="loyalty-editor" disabled={readOnly}>
        <legend>{step}</legend>
        {step === 'Règles' && (
          <>
            <div className="loyalty-grid">
              <TextField
                label="Nom du programme"
                value={value.name}
                change={(name) => change({ ...value, name })}
              />
              <TextField
                label="Description"
                value={value.description}
                change={(description) => change({ ...value, description })}
              />
              <TextField
                label="Devise (code à trois lettres)"
                value={value.currency ?? 'MAD'}
                change={(currency) => change({ ...value, currency })}
              />
              {engine === 'POINTS' && (
                <>
                  <SelectField
                    label="Méthode d’acquisition"
                    value={earning.mode}
                    options={[
                      ['FIXED', 'Montant fixe de points'],
                      ['PROPORTIONAL', 'Proportionnelle au montant'],
                      ['TIERS', 'Par paliers de montant'],
                    ]}
                    change={(mode) =>
                      change({
                        ...value,
                        earning: { mode, rounding: earning.rounding },
                      })
                    }
                  />
                  <SelectField
                    label="Arrondi"
                    value={earning.rounding ?? 'FLOOR'}
                    options={[
                      ['FLOOR', 'Inférieur'],
                      ['CEIL', 'Supérieur'],
                      ['HALF_UP', 'Au plus proche, moitié vers le haut'],
                    ]}
                    change={(rounding) =>
                      change({ ...value, earning: { ...earning, rounding } })
                    }
                  />
                </>
              )}
              {(engine === 'STAMPS' ||
                earning.mode === 'FIXED' ||
                earning.mode === 'PROPORTIONAL') && (
                <NumberField
                  label={
                    engine === 'STAMPS'
                      ? 'Tampons par achat admissible'
                      : 'Nombre de points'
                  }
                  value={earning.units ?? (engine === 'STAMPS' ? 1 : undefined)}
                  change={(units) =>
                    change({ ...value, earning: { ...earning, units } })
                  }
                />
              )}
              {earning.mode === 'PROPORTIONAL' && (
                <NumberField
                  label="Pour ce montant (unités mineures)"
                  value={earning.amountMinor}
                  change={(amountMinor) =>
                    change({ ...value, earning: { ...earning, amountMinor } })
                  }
                />
              )}
            </div>
            {earning.mode === 'TIERS' && (
              <div className="loyalty-group">
                <h3>Paliers d’acquisition</h3>
                {tiers.map((tier, index) => {
                  const set = (item: typeof tier) =>
                    change({
                      ...value,
                      earning: {
                        ...earning,
                        tiers: tiers.map((row, position) =>
                          position === index ? item : row,
                        ),
                      },
                    });
                  return (
                    <div className="loyalty-grid" key={index}>
                      <NumberField
                        label="À partir de (unités mineures)"
                        value={tier.minimumMinor}
                        change={(minimumMinor) =>
                          set({ ...tier, minimumMinor })
                        }
                      />
                      <NumberField
                        label="Points"
                        value={tier.units}
                        change={(units) => set({ ...tier, units })}
                      />
                      {!readOnly && (
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() =>
                            change({
                              ...value,
                              earning: {
                                ...earning,
                                tiers: tiers.filter(
                                  (_, position) => position !== index,
                                ),
                              },
                            })
                          }
                        >
                          Retirer le palier
                        </button>
                      )}
                    </div>
                  );
                })}
                {!readOnly && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() =>
                      change({
                        ...value,
                        earning: { ...earning, tiers: [...tiers, {}] },
                      })
                    }
                  >
                    Ajouter un palier
                  </button>
                )}
              </div>
            )}
            <div className="loyalty-group">
              <h3>Éligibilité des achats</h3>
              <EligibilityFields
                value={value.eligibility}
                change={(eligibility) => change({ ...value, eligibility })}
              />
            </div>
            <div className="loyalty-group">
              <h3>Plafonds et expiration</h3>
              <div className="loyalty-grid">
                <NumberField
                  label="Plafond par transaction"
                  value={limits.perTransaction}
                  change={(perTransaction) =>
                    change({ ...value, limits: { ...limits, perTransaction } })
                  }
                />
                <NumberField
                  label="Plafond par période"
                  value={limits.perPeriod}
                  change={(perPeriod) =>
                    change({ ...value, limits: { ...limits, perPeriod } })
                  }
                />
                <NumberField
                  label="Durée de la période (jours)"
                  value={limits.periodDays}
                  change={(periodDays) =>
                    change({ ...value, limits: { ...limits, periodDays } })
                  }
                />
                <SelectField
                  label="Expiration"
                  value={expiration.mode}
                  options={[
                    ['NONE', 'Désactivée'],
                    ['DURATION', 'Après une durée'],
                    ['DATE', 'À une date'],
                  ]}
                  change={(mode) => change({ ...value, expiration: { mode } })}
                />
                {expiration.mode === 'DURATION' && (
                  <NumberField
                    label="Durée avant expiration (jours)"
                    value={expiration.days}
                    change={(days) =>
                      change({ ...value, expiration: { ...expiration, days } })
                    }
                  />
                )}
                {expiration.mode === 'DATE' && (
                  <TextField
                    label="Date d’expiration"
                    type="date"
                    value={expiration.date}
                    change={(date) =>
                      change({ ...value, expiration: { ...expiration, date } })
                    }
                  />
                )}
              </div>
            </div>
            {engine === 'POINTS' && (
              <div className="loyalty-group">
                <h3>Niveaux de fidélité</h3>
                {levels.map((level, index) => {
                  const set = (item: typeof level) =>
                    change({
                      ...value,
                      levels: levels.map((row, position) =>
                        position === index ? item : row,
                      ),
                    });
                  return (
                    <div className="loyalty-grid" key={index}>
                      <TextField
                        label="Nom du niveau"
                        value={level.name}
                        change={(name) => set({ ...level, name })}
                      />
                      <NumberField
                        label="Seuil de points"
                        value={level.minimumUnits}
                        change={(minimumUnits) =>
                          set({ ...level, minimumUnits })
                        }
                      />
                      {!readOnly && (
                        <button
                          type="button"
                          className="button secondary"
                          onClick={() =>
                            change({
                              ...value,
                              levels: levels.filter(
                                (_, position) => position !== index,
                              ),
                            })
                          }
                        >
                          Retirer le niveau
                        </button>
                      )}
                    </div>
                  );
                })}
                {!readOnly && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() =>
                      change({ ...value, levels: [...levels, { name: '' }] })
                    }
                  >
                    Ajouter un niveau
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {step === 'Récompenses' && (
          <>
            {!rewards.length && <p>Aucune récompense configurée.</p>}
            {rewards.map((reward, index) => {
              const set = (patch: Partial<Reward>) =>
                updateReward(index, { ...reward, ...patch });
              return (
                <fieldset key={index} className="loyalty-group">
                  <legend>{reward.name || `Récompense ${index + 1}`}</legend>
                  <div className="loyalty-grid">
                    <TextField
                      label="Nom"
                      value={reward.name}
                      change={(name) => set({ name })}
                    />
                    <TextField
                      label="Description"
                      value={reward.description}
                      change={(description) => set({ description })}
                    />
                    <SelectField
                      label="Type"
                      value={reward.type}
                      options={[
                        ['ITEM', 'Article offert'],
                        ['FIXED_DISCOUNT', 'Réduction fixe'],
                        ['PERCENT_DISCOUNT', 'Réduction en pourcentage'],
                        ['CUSTOM', 'Avantage personnalisé'],
                      ]}
                      change={(type) =>
                        set({
                          type,
                          discountMinor: undefined,
                          discountBasisPoints: undefined,
                        })
                      }
                    />
                    <NumberField
                      label={
                        engine === 'STAMPS'
                          ? 'Coût en tampons'
                          : 'Coût en points'
                      }
                      value={reward.cost}
                      change={(cost) => set({ cost })}
                    />
                    {reward.type === 'FIXED_DISCOUNT' && (
                      <NumberField
                        label="Réduction (unités mineures)"
                        value={reward.discountMinor}
                        change={(discountMinor) => set({ discountMinor })}
                      />
                    )}
                    {reward.type === 'PERCENT_DISCOUNT' && (
                      <NumberField
                        label="Réduction (points de base, 100 = 1 %)"
                        value={reward.discountBasisPoints}
                        change={(discountBasisPoints) =>
                          set({ discountBasisPoints })
                        }
                      />
                    )}
                    <NumberField
                      label="Plafond de disponibilité"
                      value={reward.availabilityLimit}
                      change={(availabilityLimit) => set({ availabilityLimit })}
                    />
                    <TextField
                      label="Contraintes commerciales"
                      value={reward.terms}
                      change={(terms) => set({ terms })}
                    />
                  </div>
                  <EligibilityFields
                    value={reward.eligibility}
                    change={(eligibility) => set({ eligibility })}
                  />
                  <label className="loyalty-check">
                    <input
                      type="checkbox"
                      checked={reward.enabled ?? true}
                      onChange={(event) =>
                        set({ enabled: event.target.checked })
                      }
                    />{' '}
                    Récompense active
                  </label>
                  <p>
                    Établissements de la récompense. Sans sélection, tous les
                    établissements participants sont éligibles.
                  </p>
                  <Sites
                    sites={sites.filter((site) =>
                      locationIds.includes(site.id),
                    )}
                    selected={reward.locationIds ?? []}
                    change={(ids) => set({ locationIds: ids })}
                  />
                  {!readOnly && (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() =>
                        change({
                          ...value,
                          rewards: rewards.filter(
                            (_, position) => position !== index,
                          ),
                        })
                      }
                    >
                      Retirer la récompense
                    </button>
                  )}
                </fieldset>
              );
            })}
            {!readOnly && (
              <button
                type="button"
                className="button secondary"
                onClick={() =>
                  change({
                    ...value,
                    rewards: [...rewards, { name: '', type: 'ITEM' }],
                  })
                }
              >
                Ajouter une récompense
              </button>
            )}
          </>
        )}
        {step === 'Établissements' && (
          <>
            <p>
              Seuls les établissements sélectionnés participent au programme.
            </p>
            <Sites sites={sites} selected={locationIds} change={changeSites} />
          </>
        )}
      </fieldset>
    </>
  );
}
