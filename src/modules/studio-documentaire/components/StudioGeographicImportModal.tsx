/**
 * Simplify Studio Documentaire — Geographic CSV / GeoJSON Import Preview & Validation Modal
 *
 * Displays:
 * - File name, detected format (CSV with separator or GeoJSON RFC 7946)
 * - Total records, valid coordinates count, missing coordinates count, invalid coordinates count, duplicates count
 * - Recognized fields & unsupported geometry warnings
 * - Interactive table allowing the user to include/exclude individual rows, edit fields & coordinates in-place,
 *   exclude all invalid or duplicate records, and confirm or cancel import.
 */

import React, { useMemo, useState } from 'react';
import type { StudioGeographicLocation } from '../types/studioClientTypes';
import {
  buildPreviewSummaryStats,
  recomputeRowValidationsAndDuplicates,
  sanitizeGeoText,
  type GeoImportCandidateRow,
  type GeoImportPreviewBundle,
} from '../utils/geographicDataExchange';

interface StudioGeographicImportModalProps {
  initialPreview: GeoImportPreviewBundle;
  existingLocations: StudioGeographicLocation[];
  onConfirmImport: (importedLocations: StudioGeographicLocation[]) => void;
  onCancel: () => void;
}

export const StudioGeographicImportModal: React.FC<StudioGeographicImportModalProps> = ({
  initialPreview,
  existingLocations,
  onConfirmImport,
  onCancel,
}) => {
  const [rows, setRows] = useState<GeoImportCandidateRow[]>(() => initialPreview.rows);
  const [filterMode, setFilterMode] = useState<'all' | 'errors' | 'duplicates' | 'missing_coords'>('all');

  const bundle = useMemo(() => {
    return buildPreviewSummaryStats({
      ...initialPreview,
      rows,
    });
  }, [initialPreview, rows]);

  const updateRow = (
    rowIndex: number,
    updater: (row: GeoImportCandidateRow) => GeoImportCandidateRow
  ) => {
    setRows((prev) => {
      const updated = prev.map((r) => (r.rowIndex === rowIndex ? updater(r) : r));
      return recomputeRowValidationsAndDuplicates(updated, existingLocations);
    });
  };

  const filteredRows = useMemo(() => {
    if (filterMode === 'errors') {
      return bundle.rows.filter((r) => r.validationErrors.length > 0);
    }
    if (filterMode === 'duplicates') {
      return bundle.rows.filter((r) => r.isDuplicate);
    }
    if (filterMode === 'missing_coords') {
      return bundle.rows.filter((r) => !r.hasCoordinates);
    }
    return bundle.rows;
  }, [bundle.rows, filterMode]);

  const readyToImportRows = useMemo(
    () => bundle.rows.filter((r) => r.included && r.validationErrors.length === 0),
    [bundle.rows]
  );

  const selectedWithErrorsCount = useMemo(
    () => bundle.rows.filter((r) => r.included && r.validationErrors.length > 0).length,
    [bundle.rows]
  );

  const handleExcludeInvalidRows = () => {
    setRows((prev) =>
      prev.map((r) => (r.validationErrors.length > 0 ? { ...r, included: false } : r))
    );
  };

  const handleExcludeDuplicateRows = () => {
    setRows((prev) => prev.map((r) => (r.isDuplicate ? { ...r, included: false } : r)));
  };

  const handleConfirm = () => {
    if (readyToImportRows.length === 0) return;
    onConfirmImport(
      readyToImportRows.map((r) => ({
        ...r.location,
        updatedAt: new Date().toISOString(),
      }))
    );
  };

  const delimiterLabel =
    bundle.detectedDelimiter === ';'
      ? 'Point-virgule (;)'
      : bundle.detectedDelimiter === '\t'
        ? 'Tabulation (\\t)'
        : 'Virgule (,)';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Prévisualisation de l'importation géographique"
    >
      <div className="w-full max-w-5xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
              <span>📥</span>
              <span>Prévisualisation et validation avant importation géographique</span>
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Fichier : <strong className="text-white">{bundle.sanitizedFileName}</strong> · Format
              détecté :{' '}
              <strong className="text-teal-300">
                {bundle.format === 'csv'
                  ? `CSV UTF-8 (séparateur : ${delimiterLabel})`
                  : 'GeoJSON RFC 7946 ([longitude, latitude])'}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            ✕ Fermer
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {/* Fatal Error Banner */}
          {bundle.fatalError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs sm:text-sm text-rose-900 space-y-1">
              <p className="font-bold">⚠️ Impossible d’importer ce fichier en l’état</p>
              <p>{bundle.fatalError}</p>
            </div>
          )}

          {/* Unsupported Geometries Warning */}
          {bundle.unsupportedGeometriesCount > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
              <p className="font-bold">
                ⚠️ {bundle.unsupportedGeometriesCount} géométrie(s) non ponctuelle(s) signalée(s)
              </p>
              <ul className="list-disc list-inside space-y-0.5">
                {bundle.unsupportedGeometryMessages.slice(0, 5).map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`text-left rounded-xl border p-3 transition ${
                filterMode === 'all'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <p className="text-[11px] opacity-80">Total lignes / points</p>
              <p className="text-lg font-bold mt-0.5">{bundle.totalRecords}</p>
            </button>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-950">
              <p className="text-[11px] text-emerald-800">Coordonnées WGS84 valides</p>
              <p className="text-lg font-bold mt-0.5">✅ {bundle.validCoordinatesCount}</p>
            </div>

            <button
              type="button"
              onClick={() =>
                setFilterMode((m) => (m === 'missing_coords' ? 'all' : 'missing_coords'))
              }
              className={`text-left rounded-xl border p-3 transition ${
                filterMode === 'missing_coords'
                  ? 'border-sky-700 bg-sky-700 text-white'
                  : 'border-sky-200 bg-sky-50/70 text-sky-950 hover:bg-sky-100'
              }`}
            >
              <p className="text-[11px] opacity-80">Sites sans coordonnées GPS</p>
              <p className="text-lg font-bold mt-0.5">📌 {bundle.missingCoordinatesCount}</p>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode((m) => (m === 'errors' ? 'all' : 'errors'))}
              className={`text-left rounded-xl border p-3 transition ${
                filterMode === 'errors'
                  ? 'border-rose-700 bg-rose-700 text-white'
                  : 'border-rose-200 bg-rose-50/70 text-rose-950 hover:bg-rose-100'
              }`}
            >
              <p className="text-[11px] opacity-80">Coordonnées / lignes invalides</p>
              <p className="text-lg font-bold mt-0.5">⚠️ {bundle.invalidCoordinatesCount}</p>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode((m) => (m === 'duplicates' ? 'all' : 'duplicates'))}
              className={`text-left rounded-xl border p-3 transition ${
                filterMode === 'duplicates'
                  ? 'border-amber-700 bg-amber-700 text-white'
                  : 'border-amber-200 bg-amber-50/70 text-amber-950 hover:bg-amber-100'
              }`}
            >
              <p className="text-[11px] opacity-80">Doublons potentiels</p>
              <p className="text-lg font-bold mt-0.5">🔁 {bundle.duplicateCount}</p>
            </button>
          </div>

          {/* Recognized Fields & Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-slate-700">Champs reconnus :</span>
              {bundle.recognizedFields.length > 0 ? (
                bundle.recognizedFields.map((f) => (
                  <span
                    key={f}
                    className="px-2 py-0.5 rounded bg-teal-100 text-teal-900 font-mono text-[11px]"
                  >
                    {f}
                  </span>
                ))
              ) : (
                <span className="text-slate-500">Aucun</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {bundle.invalidCoordinatesCount > 0 && (
                <button
                  type="button"
                  onClick={handleExcludeInvalidRows}
                  className="px-2.5 py-1 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-800 font-semibold"
                >
                  🚫 Exclure les lignes invalides
                </button>
              )}
              {bundle.duplicateCount > 0 && (
                <button
                  type="button"
                  onClick={handleExcludeDuplicateRows}
                  className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 font-semibold"
                >
                  🧹 Exclure les doublons détectés
                </button>
              )}
            </div>
          </div>

          {/* Interactive Editable Table */}
          {filteredRows.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Inclure</th>
                    <th className="py-2.5 px-2 font-bold">#</th>
                    <th className="py-2.5 px-3 font-bold min-w-[160px]">Nom du site (placeName)</th>
                    <th className="py-2.5 px-3 font-bold min-w-[130px]">Ville / Commune</th>
                    <th className="py-2.5 px-3 font-bold min-w-[110px]">Pays</th>
                    <th className="py-2.5 px-3 font-bold min-w-[110px]">Latitude WGS84</th>
                    <th className="py-2.5 px-3 font-bold min-w-[110px]">Longitude WGS84</th>
                    <th className="py-2.5 px-3 font-bold min-w-[200px]">Statut & Diagnostics</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => {
                    const hasErr = row.validationErrors.length > 0;
                    return (
                      <tr
                        key={row.rowIndex}
                        className={
                          hasErr
                            ? 'bg-rose-50/60'
                            : row.isDuplicate
                              ? 'bg-amber-50/50'
                              : row.included
                                ? 'bg-white'
                                : 'bg-slate-50 opacity-60'
                        }
                      >
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            checked={row.included}
                            onChange={(e) =>
                              updateRow(row.rowIndex, (prev) => ({
                                ...prev,
                                included: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                          />
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-500">{row.rowIndex}</td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.location.placeName}
                            onChange={(e) =>
                              updateRow(row.rowIndex, (prev) => ({
                                ...prev,
                                location: {
                                  ...prev.location,
                                  placeName: sanitizeGeoText(e.target.value, 160),
                                },
                              }))
                            }
                            placeholder="Nom du site..."
                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.location.city}
                            onChange={(e) =>
                              updateRow(row.rowIndex, (prev) => ({
                                ...prev,
                                location: {
                                  ...prev.location,
                                  city: sanitizeGeoText(e.target.value, 120),
                                },
                              }))
                            }
                            placeholder="Ville..."
                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.location.country}
                            onChange={(e) =>
                              updateRow(row.rowIndex, (prev) => ({
                                ...prev,
                                location: {
                                  ...prev.location,
                                  country: sanitizeGeoText(e.target.value, 100),
                                },
                              }))
                            }
                            placeholder="Pays..."
                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={row.rawLatitude}
                            onChange={(e) =>
                              updateRow(row.rowIndex, (prev) => ({
                                ...prev,
                                rawLatitude: e.target.value,
                              }))
                            }
                            placeholder="Optionnel"
                            className={`w-full rounded border px-2 py-1 text-xs font-mono bg-white ${
                              hasErr ? 'border-rose-400 text-rose-900' : 'border-slate-300'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={row.rawLongitude}
                            onChange={(e) =>
                              updateRow(row.rowIndex, (prev) => ({
                                ...prev,
                                rawLongitude: e.target.value,
                              }))
                            }
                            placeholder="Optionnel"
                            className={`w-full rounded border px-2 py-1 text-xs font-mono bg-white ${
                              hasErr ? 'border-rose-400 text-rose-900' : 'border-slate-300'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-3 space-y-1">
                          {hasErr ? (
                            row.validationErrors.map((err, i) => (
                              <p key={i} className="text-[11px] text-rose-700 font-semibold">
                                ❌ {err}
                              </p>
                            ))
                          ) : row.hasCoordinates ? (
                            <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-semibold">
                              ✅ WGS84 valide ({row.location.latitude}, {row.location.longitude})
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-semibold">
                              📌 Sans point GPS (conservé)
                            </span>
                          )}

                          {row.isDuplicate && (
                            <p className="text-[11px] text-amber-800 font-medium">
                              🔁 {row.duplicateReason}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-700">
            <strong>{readyToImportRows.length}</strong> site(s) valide(s) prêt(s) à être ajouté(s)
            {selectedWithErrorsCount > 0 && (
              <span className="text-rose-700 font-semibold ml-2">
                · ⚠️ {selectedWithErrorsCount} ligne(s) cochée(s) comporte(nt) encore une erreur et
                sera(ont) ignorée(s) si non corrigée(s).
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={readyToImportRows.length === 0}
              onClick={handleConfirm}
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-xs font-bold text-white shadow-xs"
            >
              ✅ Confirmer l’importation ({readyToImportRows.length} site
              {readyToImportRows.length > 1 ? 's' : ''})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
