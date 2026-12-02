/**
 * Simplify Studio Documentaire — Step 2: Adaptive Smart Form
 * Renders template-specific field groups with per-field provenance status:
 * Confirmé | Inconnu | À rechercher | À estimer (flagged strictly as hypothesis).
 */

import React, { useEffect, useMemo, useState } from 'react';
import type {
  StudioFieldValueStatus,
  StudioGeographicFieldConfig,
  StudioProjectInput,
  StudioTemplate,
} from '../types/studioClientTypes';
import {
  StudioGeographicSelector,
  createEmptyGeographicLocation,
  formatGeographicSummaryText,
  isGeographicTemplateField,
} from './StudioGeographicSelector';

interface SmartFormStepProps {
  template: StudioTemplate | null;
  initialInputs: StudioProjectInput[];
  saving: boolean;
  onSaveAndContinue: (inputs: StudioProjectInput[]) => Promise<void>;
  onSaveOnly: (inputs: StudioProjectInput[]) => Promise<void>;
}

const STATUS_OPTIONS: Array<{ value: StudioFieldValueStatus; label: string }> = [
  { value: 'confirmed', label: '✅ Confirmé' },
  { value: 'to_research', label: '🌐 À rechercher' },
  { value: 'to_estimate', label: '🧮 À estimer (hypothèse)' },
  { value: 'unknown', label: '❓ Inconnu' },
];

export const SmartFormStep: React.FC<SmartFormStepProps> = ({
  template,
  initialInputs,
  saving,
  onSaveAndContinue,
  onSaveOnly,
}) => {
  const [values, setValues] = useState<Record<string, { valueText: string; valueStatus: StudioFieldValueStatus }>>({});
  const [geoConfigs, setGeoConfigs] = useState<Record<string, StudioGeographicFieldConfig>>({});
  const [extraNote, setExtraNote] = useState('');

  useEffect(() => {
    const map: Record<string, { valueText: string; valueStatus: StudioFieldValueStatus }> = {};
    const parsedGeo: Record<string, StudioGeographicFieldConfig> = {};

    for (const f of template?.fields || []) {
      map[f.fieldKey] = {
        valueText: f.defaultValue || '',
        valueStatus: 'confirmed',
      };
    }

    for (const inp of initialInputs) {
      if (inp.fieldKey === '_complementary_notes') {
        setExtraNote(inp.valueText || '');
      } else if (inp.fieldKey.startsWith('_geo_config_')) {
        const targetKey = inp.fieldKey.replace('_geo_config_', '');
        try {
          const obj = JSON.parse(inp.valueText);
          if (obj && typeof obj === 'object' && Array.isArray(obj.locations)) {
            parsedGeo[targetKey] = obj as StudioGeographicFieldConfig;
          }
        } catch {
          // ignore malformed JSON
        }
      } else {
        map[inp.fieldKey] = {
          valueText: inp.valueText || '',
          valueStatus: inp.valueStatus || 'confirmed',
        };
      }
    }

    // Initialize default geographic config for any geographic field not yet stored as JSON
    for (const f of template?.fields || []) {
      if (isGeographicTemplateField(f.fieldKey, f.label) && !parsedGeo[f.fieldKey]) {
        const existingText = map[f.fieldKey]?.valueText || '';
        const existingStatus = map[f.fieldKey]?.valueStatus || 'confirmed';
        parsedGeo[f.fieldKey] = {
          fieldKey: f.fieldKey,
          label: f.label,
          mode:
            existingStatus === 'to_research' || existingStatus === 'unknown'
              ? 'to_determine'
              : 'confirmed',
          notes: '',
          locations: [
            createEmptyGeographicLocation({
              placeName: existingText,
              formattedAddress: existingText,
            }),
          ],
          updatedAt: new Date().toISOString(),
        };
      }
    }

    setValues(map);
    setGeoConfigs(parsedGeo);
  }, [template, initialInputs]);

  const groupedFields = useMemo(() => {
    const groups = new Map<string, NonNullable<StudioTemplate['fields']>>();
    for (const f of template?.fields || []) {
      const g = f.sectionGroup || 'Informations générales';
      const arr = groups.get(g) || [];
      arr.push(f);
      groups.set(g, arr);
    }
    return Array.from(groups.entries());
  }, [template]);

  const collectPayload = (): StudioProjectInput[] => {
    const list: StudioProjectInput[] = (template?.fields || []).map((f) => {
      const isGeo = isGeographicTemplateField(f.fieldKey, f.label);
      const geoCfg = geoConfigs[f.fieldKey];
      const computedText =
        isGeo && geoCfg
          ? formatGeographicSummaryText(geoCfg) || (values[f.fieldKey]?.valueText ?? '')
          : values[f.fieldKey]?.valueText ?? '';

      return {
        fieldKey: f.fieldKey,
        label: f.label,
        valueText: computedText,
        valueStatus: values[f.fieldKey]?.valueStatus ?? 'confirmed',
        provenance:
          (values[f.fieldKey]?.valueStatus ?? 'confirmed') === 'to_estimate'
            ? 'generated_hypothesis'
            : 'user_input',
      };
    });

    // Add structured JSON inputs for all geographic fields (strictly additive)
    for (const f of template?.fields || []) {
      if (isGeographicTemplateField(f.fieldKey, f.label) && geoConfigs[f.fieldKey]) {
        list.push({
          fieldKey: `_geo_config_${f.fieldKey}`,
          label: `Données géographiques Mapbox (${f.label})`,
          valueText: JSON.stringify(geoConfigs[f.fieldKey]),
          valueStatus: values[f.fieldKey]?.valueStatus ?? 'confirmed',
          provenance: 'user_input',
        });
      }
    }

    if (extraNote.trim()) {
      list.push({
        fieldKey: '_complementary_notes',
        label: 'Précisions complémentaires utilisateur',
        valueText: extraNote.trim(),
        valueStatus: 'confirmed',
        provenance: 'user_input',
      });
    }
    return list;
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <p className="font-semibold text-slate-900">
          🧭 Formulaire intelligent — {template?.iconEmoji} {template?.name || 'Projet documentaire'}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Renseignez vos informations confirmées. Pour les données manquantes, sélectionnez « À rechercher », « À estimer » ou « Inconnu » : le Studio distinguera toujours vos faits confirmés des hypothèses sans jamais inventer de faux résultats.
        </p>
      </div>

      {groupedFields.map(([groupName, fields]) => (
        <section key={groupName} className="rounded-xl border border-slate-200 bg-white p-3 sm:p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
            📌 {groupName}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {fields.map((field) => {
              const current = values[field.fieldKey] || { valueText: '', valueStatus: 'confirmed' as StudioFieldValueStatus };
              const isGeo = isGeographicTemplateField(field.fieldKey, field.label);

              if (isGeo) {
                const geoCfg =
                  geoConfigs[field.fieldKey] || {
                    fieldKey: field.fieldKey,
                    label: field.label,
                    mode: 'confirmed',
                    locations: [createEmptyGeographicLocation({ placeName: current.valueText })],
                    updatedAt: new Date().toISOString(),
                  };

                return (
                  <StudioGeographicSelector
                    key={field.fieldKey}
                    fieldKey={field.fieldKey}
                    label={field.label}
                    required={field.required}
                    allowStatusSelection={field.allowStatusSelection}
                    valueStatus={current.valueStatus}
                    onChangeStatus={(nextStatus) =>
                      setValues((prev) => ({
                        ...prev,
                        [field.fieldKey]: {
                          ...current,
                          valueStatus: nextStatus,
                        },
                      }))
                    }
                    config={geoCfg}
                    onChangeConfig={(nextCfg, summaryText) => {
                      setGeoConfigs((prev) => ({
                        ...prev,
                        [field.fieldKey]: nextCfg,
                      }));
                      setValues((prev) => ({
                        ...prev,
                        [field.fieldKey]: {
                          ...current,
                          valueText: summaryText,
                        },
                      }));
                    }}
                  />
                );
              }

              const isWide = field.fieldType === 'textarea';
              return (
                <div key={field.fieldKey} className={isWide ? 'md:col-span-2' : ''}>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold text-slate-800">
                      {field.label}
                      {field.required && <span className="text-rose-600 ml-1">*</span>}
                    </label>
                    {field.allowStatusSelection && (
                      <select
                        value={current.valueStatus}
                        onChange={(e) =>
                          setValues((prev) => ({
                            ...prev,
                            [field.fieldKey]: {
                              ...current,
                              valueStatus: e.target.value as StudioFieldValueStatus,
                            },
                          }))
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {field.fieldType === 'textarea' ? (
                    <textarea
                      rows={3}
                      value={current.valueText}
                      onChange={(e) =>
                        setValues((prev) => ({
                          ...prev,
                          [field.fieldKey]: { ...current, valueText: e.target.value },
                        }))
                      }
                      placeholder={field.placeholder}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  ) : field.fieldType === 'select' ? (
                    <select
                      value={current.valueText}
                      onChange={(e) =>
                        setValues((prev) => ({
                          ...prev,
                          [field.fieldKey]: { ...current, valueText: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    >
                      <option value="">Sélectionner...</option>
                      {(field.options || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.fieldType === 'number' ? 'number' : 'text'}
                      value={current.valueText}
                      onChange={(e) =>
                        setValues((prev) => ({
                          ...prev,
                          [field.fieldKey]: { ...current, valueText: e.target.value },
                        }))
                      }
                      placeholder={field.placeholder}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {/* Complementary Notes */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <label className="block text-xs font-semibold text-slate-800 mb-1.5">
          💬 Instructions ou précisions complémentaires (facultatif)
        </label>
        <textarea
          rows={3}
          value={extraNote}
          onChange={(e) => setExtraNote(e.target.value)}
          placeholder="Ajoutez toute contrainte de style, point sensible, norme interne ou attente particulière du jury/client..."
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
        />
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2.5">
        <button
          type="button"
          disabled={saving}
          onClick={() => onSaveOnly(collectPayload())}
          className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          💾 Enregistrer le brouillon
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSaveAndContinue(collectPayload())}
          className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-50 transition"
        >
          {saving ? '⏳ Sauvegarde...' : 'Enregistrer et passer aux fichiers & sources →'}
        </button>
      </div>
    </div>
  );
};
