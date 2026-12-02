/**
 * Simplify Studio Documentaire — Geographic CSV & GeoJSON (RFC 7946) Import / Export Engine
 *
 * Capabilities:
 * - Strict state-machine CSV parser supporting UTF-8 BOM, comma (,), semicolon (;), tab (\t),
 *   quoted fields with embedded delimiters or newlines, and variant header aliases (French & English).
 * - RFC 7946 GeoJSON parser supporting FeatureCollection, Feature, and Point geometries,
 *   enforcing [longitude, latitude] -> { latitude, longitude } conversion, and explicitly reporting
 *   unsupported geometries (Polygon, MultiPolygon, LineString, etc.) without inventing points.
 * - Strict WGS84 validation: latitude in [-90, +90], longitude in [-180, +180].
 *   Preserves 0, 0 as valid coordinates and never coerces null/empty strings to 0.
 * - Duplicate detection against existing project sites and within the imported batch
 *   (by normalized name, mapboxId, or proximity <= ~15 meters).
 * - Sanitization against HTML/script injection and Excel CSV formula injection (=, +, -, @, \t, \r).
 * - Export to UTF-8 CSV with BOM (\uFEFF) and standard dot-decimal coordinates.
 * - Export to RFC 7946 GeoJSON FeatureCollection with [longitude, latitude] and full audit report.
 */

import type { StudioGeographicLocation } from '../types/studioClientTypes';

export const MAX_GEO_IMPORT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB max
export const MAX_GEO_IMPORT_RECORDS = 250; // Configurable reasonable limit

export type GeoImportFormat = 'csv' | 'geojson';

export interface GeoImportCandidateRow {
  rowIndex: number; // 1-based record index
  included: boolean;
  location: StudioGeographicLocation;
  rawLatitude: string;
  rawLongitude: string;
  hasCoordinates: boolean;
  coordinatesValid: boolean;
  validationErrors: string[];
  validationWarnings: string[];
  isDuplicate: boolean;
  duplicateReason?: string;
}

export interface GeoImportPreviewBundle {
  fileName: string;
  sanitizedFileName: string;
  format: GeoImportFormat;
  detectedDelimiter?: ',' | ';' | '\t';
  recognizedFields: string[];
  totalRecords: number;
  validCoordinatesCount: number;
  missingCoordinatesCount: number;
  invalidCoordinatesCount: number;
  duplicateCount: number;
  unsupportedGeometriesCount: number;
  unsupportedGeometryMessages: string[];
  fatalError?: string;
  rows: GeoImportCandidateRow[];
}

export interface GeoJsonExportReport {
  jsonContent: string;
  fileName: string;
  totalSites: number;
  exportedCount: number;
  excludedMissingCoordsCount: number;
  excludedInvalidCoordsCount: number;
  excludedSiteNames: string[];
}

export interface CsvExportReport {
  csvContentWithBom: string;
  fileName: string;
  totalSites: number;
  exportedCount: number;
  sitesWithCoordsCount: number;
  sitesWithoutCoordsCount: number;
}

const VALID_LOCATION_TYPES = new Set([
  'country',
  'region',
  'district',
  'place',
  'locality',
  'neighborhood',
  'address',
  'poi',
  'coordinates',
]);

export function sanitizeGeoText(input: unknown, maxLength = 300): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/<\s*\/?\s*script[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeGeoFileName(rawName: string): string {
  const base = String(rawName || 'fichier_geographique')
    .split(/[\\/]/)
    .pop() || 'fichier_geographique';
  return base.replace(/[^a-zA-Z0-9._\-À-ÿ ]+/g, '_').slice(0, 120);
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function normalizeComparisonText(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const HEADER_ALIASES: Record<string, keyof StudioGeographicLocation | 'latitude' | 'longitude'> = {
  // placeName
  placename: 'placeName',
  name: 'placeName',
  nom: 'placeName',
  nomdulieu: 'placeName',
  nomdusite: 'placeName',
  lieu: 'placeName',
  site: 'placeName',
  etablissement: 'placeName',
  title: 'placeName',
  libelle: 'placeName',
  label: 'placeName',
  // country
  country: 'country',
  pays: 'country',
  nation: 'country',
  // region
  region: 'region',
  departement: 'region',
  province: 'region',
  state: 'region',
  regiondepartement: 'region',
  // city
  city: 'city',
  ville: 'city',
  commune: 'city',
  localite: 'city',
  municipality: 'city',
  town: 'city',
  villecommune: 'city',
  // district
  district: 'district',
  quartier: 'district',
  arrondissement: 'district',
  suburb: 'district',
  neighbourhood: 'district',
  neighborhood: 'district',
  secteur: 'district',
  arrondissementquartier: 'district',
  // formattedAddress
  formattedaddress: 'formattedAddress',
  address: 'formattedAddress',
  adresse: 'formattedAddress',
  adressecomplete: 'formattedAddress',
  fulladdress: 'formattedAddress',
  displayname: 'formattedAddress',
  // latitude
  latitude: 'latitude',
  lat: 'latitude',
  latwgs84: 'latitude',
  y: 'latitude',
  // longitude
  longitude: 'longitude',
  lon: 'longitude',
  lng: 'longitude',
  long: 'longitude',
  lngwgs84: 'longitude',
  x: 'longitude',
  // locationType
  locationtype: 'locationType',
  type: 'locationType',
  typelocalisation: 'locationType',
  typedelocalisation: 'locationType',
  category: 'locationType',
  // mapboxId
  mapbxid: 'mapboxId',
  mapboxid: 'mapboxId',
  id: 'mapboxId',
  externalid: 'mapboxId',
  // addressDetermined
  addressdetermined: 'addressDetermined',
};

/**
 * Strict WGS84 Coordinate Parser & Validator.
 * - Never turns null/undefined/empty string into 0.
 * - Properly accepts 0 and 0.0 as valid coordinates.
 */
export function parseAndValidateWgs84(
  rawLat: unknown,
  rawLng: unknown
): {
  hasCoordinates: boolean;
  valid: boolean;
  latitude: number | null;
  longitude: number | null;
  rawLatStr: string;
  rawLngStr: string;
  errors: string[];
} {
  const latStr =
    rawLat === null || rawLat === undefined ? '' : String(rawLat).trim();
  const lngStr =
    rawLng === null || rawLng === undefined ? '' : String(rawLng).trim();

  if (latStr === '' && lngStr === '') {
    return {
      hasCoordinates: false,
      valid: true,
      latitude: null,
      longitude: null,
      rawLatStr: '',
      rawLngStr: '',
      errors: [],
    };
  }

  const errors: string[] = [];
  if (latStr === '' || lngStr === '') {
    errors.push(
      'Une seule coordonnée (latitude ou longitude) est renseignée. Les deux coordonnées WGS84 sont requises.'
    );
    return {
      hasCoordinates: true,
      valid: false,
      latitude: null,
      longitude: null,
      rawLatStr: latStr,
      rawLngStr: lngStr,
      errors,
    };
  }

  const normLat = latStr.replace(',', '.');
  const normLng = lngStr.replace(',', '.');

  const latNum = Number(normLat);
  const lngNum = Number(normLng);

  if (!Number.isFinite(latNum) || Number.isNaN(latNum)) {
    errors.push(`Latitude non numérique (« ${latStr} »).`);
  } else if (latNum < -90 || latNum > 90) {
    errors.push(
      `Latitude hors limites WGS84 (${latNum}). Doit être comprise entre -90 et +90.`
    );
  }

  if (!Number.isFinite(lngNum) || Number.isNaN(lngNum)) {
    errors.push(`Longitude non numérique (« ${lngStr} »).`);
  } else if (lngNum < -180 || lngNum > 180) {
    errors.push(
      `Longitude hors limites WGS84 (${lngNum}). Doit être comprise entre -180 et +180.`
    );
  }

  if (errors.length > 0) {
    return {
      hasCoordinates: true,
      valid: false,
      latitude: null,
      longitude: null,
      rawLatStr: latStr,
      rawLngStr: lngStr,
      errors,
    };
  }

  return {
    hasCoordinates: true,
    valid: true,
    latitude: Number(latNum.toFixed(6)),
    longitude: Number(lngNum.toFixed(6)),
    rawLatStr: String(Number(latNum.toFixed(6))),
    rawLngStr: String(Number(lngNum.toFixed(6))),
    errors: [],
  };
}

/**
 * Detects the most likely CSV delimiter (',', ';', or '\t') from the header line,
 * respecting double quotes.
 */
export function detectCsvDelimiter(csvText: string): ',' | ';' | '\t' {
  const clean = csvText.replace(/^\uFEFF/, '');
  const firstLineEnd = clean.search(/\r?\n/);
  const sample = firstLineEnd > 0 ? clean.slice(0, firstLineEnd) : clean.slice(0, 500);

  const candidates: Array<',' | ';' | '\t'> = [',', ';', '\t'];
  let best: ',' | ';' | '\t' = ',';
  let bestCount = -1;

  for (const delim of candidates) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < sample.length; i++) {
      const ch = sample[i];
      if (ch === '"') {
        if (inQuotes && sample[i + 1] === '"') {
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delim && !inQuotes) {
        count++;
      }
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return best;
}

/**
 * Full RFC 4180 state-machine CSV tokenizer supporting:
 * - UTF-8 BOM stripping
 * - Quoted fields with escaped quotes ("")
 * - Embedded commas/semicolons/tabs and embedded newlines inside quotes
 */
export function parseCsvMatrix(
  rawText: string,
  delimiter?: ',' | ';' | '\t'
): { rows: string[][]; delimiter: ',' | ';' | '\t'; quoteError?: string } {
  const text = rawText.replace(/^\uFEFF/, '');
  const delim = delimiter || detectCsvDelimiter(text);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delim) {
        currentRow.push(currentCell);
        currentCell = '';
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        currentRow.push(currentCell);
        if (currentRow.some((c) => c.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else if (ch === '\n') {
        currentRow.push(currentCell);
        if (currentRow.some((c) => c.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  if (inQuotes) {
    return {
      rows: [],
      delimiter: delim,
      quoteError: 'Fichier CSV mal formé : guillemet ouvrant non refermé.',
    };
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.some((c) => c.trim() !== '')) {
      rows.push(currentRow);
    }
  }

  return { rows, delimiter: delim };
}

function areCoordinatesNear(
  lat1: number | null,
  lng1: number | null,
  lat2: number | null,
  lng2: number | null
): boolean {
  if (
    typeof lat1 !== 'number' ||
    typeof lng1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lng2 !== 'number'
  ) {
    return false;
  }
  return Math.abs(lat1 - lat2) <= 0.00015 && Math.abs(lng1 - lng2) <= 0.00015;
}

export function recomputeRowValidationsAndDuplicates(
  rows: GeoImportCandidateRow[],
  existingLocations: StudioGeographicLocation[]
): GeoImportCandidateRow[] {
  const existingValid = existingLocations.filter(
    (l) =>
      l.placeName.trim() !== '' ||
      l.formattedAddress.trim() !== '' ||
      (l.latitude !== null && l.longitude !== null)
  );

  return rows.map((row, idx) => {
    const coordCheck = parseAndValidateWgs84(row.rawLatitude, row.rawLongitude);
    const errors = [...coordCheck.errors];
    const warnings: string[] = [];

    const hasIdentity =
      row.location.placeName.trim() !== '' ||
      row.location.formattedAddress.trim() !== '' ||
      row.location.city.trim() !== '' ||
      coordCheck.hasCoordinates;

    if (!hasIdentity) {
      errors.push(
        'Enregistrement vide : renseignez au moins un nom de site, une adresse ou des coordonnées WGS84.'
      );
    }

    if (!coordCheck.hasCoordinates) {
      warnings.push(
        'Aucune coordonnée GPS fournie : le site sera conservé avec son nom/adresse mais sans point sur la carte.'
      );
    }

    const updatedLoc: StudioGeographicLocation = {
      ...row.location,
      placeName:
        row.location.placeName.trim() ||
        row.location.city.trim() ||
        row.location.district.trim() ||
        (coordCheck.valid && coordCheck.hasCoordinates
          ? `Site (${coordCheck.latitude}, ${coordCheck.longitude})`
          : ''),
      latitude: coordCheck.valid ? coordCheck.latitude : null,
      longitude: coordCheck.valid ? coordCheck.longitude : null,
      addressDetermined: Boolean(
        row.location.formattedAddress.trim() ||
          row.location.city.trim() ||
          row.location.placeName.trim()
      ),
    };

    // Duplicate detection against existing locations and earlier rows in the batch
    let isDuplicate = false;
    let duplicateReason: string | undefined;

    const normName = normalizeComparisonText(updatedLoc.placeName);
    const normCity = normalizeComparisonText(updatedLoc.city);

    for (const ex of existingValid) {
      if (
        updatedLoc.mapboxId &&
        ex.mapboxId &&
        updatedLoc.mapboxId === ex.mapboxId
      ) {
        isDuplicate = true;
        duplicateReason = `Même identifiant (${updatedLoc.mapboxId}) qu’un site déjà présent dans le projet.`;
        break;
      }
      if (
        areCoordinatesNear(
          updatedLoc.latitude,
          updatedLoc.longitude,
          ex.latitude,
          ex.longitude
        )
      ) {
        isDuplicate = true;
        duplicateReason = `Coordonnées identiques ou très proches du site existant « ${ex.placeName || ex.formattedAddress} ».`;
        break;
      }
      if (
        normName &&
        normName === normalizeComparisonText(ex.placeName) &&
        (!normCity || normCity === normalizeComparisonText(ex.city))
      ) {
        isDuplicate = true;
        duplicateReason = `Même nom normalisé (« ${updatedLoc.placeName} ») qu’un site déjà présent dans le projet.`;
        break;
      }
    }

    if (!isDuplicate) {
      for (let prevIdx = 0; prevIdx < idx; prevIdx++) {
        const prev = rows[prevIdx];
        const prevCoord = parseAndValidateWgs84(
          prev.rawLatitude,
          prev.rawLongitude
        );
        if (
          updatedLoc.mapboxId &&
          prev.location.mapboxId &&
          updatedLoc.mapboxId === prev.location.mapboxId
        ) {
          isDuplicate = true;
          duplicateReason = `Doublon d’identifiant avec la ligne #${prev.rowIndex} du fichier.`;
          break;
        }
        if (
          areCoordinatesNear(
            updatedLoc.latitude,
            updatedLoc.longitude,
            prevCoord.latitude,
            prevCoord.longitude
          )
        ) {
          isDuplicate = true;
          duplicateReason = `Coordonnées identiques ou très proches de la ligne #${prev.rowIndex} (« ${prev.location.placeName} »).`;
          break;
        }
        if (
          normName &&
          normName === normalizeComparisonText(prev.location.placeName) &&
          (!normCity || normCity === normalizeComparisonText(prev.location.city))
        ) {
          isDuplicate = true;
          duplicateReason = `Même nom normalisé que la ligne #${prev.rowIndex} (« ${prev.location.placeName} »).`;
          break;
        }
      }
    }

    return {
      ...row,
      location: updatedLoc,
      hasCoordinates: coordCheck.hasCoordinates,
      coordinatesValid: coordCheck.valid,
      validationErrors: errors,
      validationWarnings: warnings,
      isDuplicate,
      duplicateReason,
    };
  });
}

export function buildPreviewSummaryStats(
  bundle: Omit<
    GeoImportPreviewBundle,
    | 'totalRecords'
    | 'validCoordinatesCount'
    | 'missingCoordinatesCount'
    | 'invalidCoordinatesCount'
    | 'duplicateCount'
  >
): GeoImportPreviewBundle {
  let validCoordinatesCount = 0;
  let missingCoordinatesCount = 0;
  let invalidCoordinatesCount = 0;
  let duplicateCount = 0;

  for (const r of bundle.rows) {
    if (!r.hasCoordinates) {
      missingCoordinatesCount++;
    } else if (r.coordinatesValid) {
      validCoordinatesCount++;
    } else {
      invalidCoordinatesCount++;
    }
    if (r.isDuplicate) {
      duplicateCount++;
    }
  }

  return {
    ...bundle,
    totalRecords: bundle.rows.length,
    validCoordinatesCount,
    missingCoordinatesCount,
    invalidCoordinatesCount,
    duplicateCount,
  };
}

/**
 * Parses a CSV string into a GeoImportPreviewBundle with full validation & duplicate detection.
 */
export function parseGeographicCsvImport(
  rawText: string,
  fileName: string,
  existingLocations: StudioGeographicLocation[] = []
): GeoImportPreviewBundle {
  const sanitizedFileName = sanitizeGeoFileName(fileName);
  const trimmed = String(rawText || '').trim();

  if (!trimmed) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'csv',
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError: 'Le fichier CSV sélectionné est vide.',
      rows: [],
    });
  }

  // Reject binary or JSON content masquerading as CSV
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'csv',
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError:
        'Ce fichier semble être au format JSON/GeoJSON et non un fichier CSV valide.',
      rows: [],
    });
  }

  const { rows: matrix, delimiter, quoteError } = parseCsvMatrix(rawText);
  if (quoteError) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'csv',
      detectedDelimiter: delimiter,
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError: quoteError,
      rows: [],
    });
  }

  if (matrix.length < 2) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'csv',
      detectedDelimiter: delimiter,
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError:
        'Le fichier CSV doit contenir une ligne d’en-tête et au moins une ligne de données.',
      rows: [],
    });
  }

  const headerRow = matrix[0];
  const columnMap: Array<{
    colIndex: number;
    rawHeader: string;
    targetField: keyof StudioGeographicLocation | 'latitude' | 'longitude';
  }> = [];

  headerRow.forEach((rawH, idx) => {
    const norm = normalizeHeaderKey(rawH);
    const mapped = HEADER_ALIASES[norm];
    if (mapped) {
      columnMap.push({
        colIndex: idx,
        rawHeader: sanitizeGeoText(rawH, 60),
        targetField: mapped,
      });
    }
  });

  const recognizedFields = Array.from(
    new Set(columnMap.map((c) => String(c.targetField)))
  );

  if (recognizedFields.length === 0) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'csv',
      detectedDelimiter: delimiter,
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError:
        'Aucune colonne géographique reconnue dans l’en-tête CSV. Colonnes attendues : placeName (ou nom/lieu/site), country (pays), region, city (ville/commune), district (quartier), formattedAddress (adresse), latitude (lat), longitude (lng/lon).',
      rows: [],
    });
  }

  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_GEO_IMPORT_RECORDS) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'csv',
      detectedDelimiter: delimiter,
      recognizedFields,
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError: `Le fichier CSV contient ${dataRows.length} lignes, ce qui dépasse la limite de sécurité fixée à ${MAX_GEO_IMPORT_RECORDS} sites par importation.`,
      rows: [],
    });
  }

  const initialCandidates: GeoImportCandidateRow[] = dataRows.map(
    (cells, idx) => {
      const record: Record<string, string> = {};
      for (const mapping of columnMap) {
        const val = cells[mapping.colIndex];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          // Do not overwrite if already populated by a primary column
          if (!record[mapping.targetField]) {
            record[mapping.targetField] = String(val).trim();
          }
        }
      }

      const rawLat = record.latitude ?? '';
      const rawLng = record.longitude ?? '';
      const coordCheck = parseAndValidateWgs84(rawLat, rawLng);

      const rawType = sanitizeGeoText(record.locationType || 'place', 40).toLowerCase();
      const locationType = VALID_LOCATION_TYPES.has(rawType) ? rawType : 'place';

      const placeName = sanitizeGeoText(record.placeName || '', 160);
      const country = sanitizeGeoText(record.country || '', 100);
      const region = sanitizeGeoText(record.region || '', 120);
      const city = sanitizeGeoText(record.city || '', 120);
      const district = sanitizeGeoText(record.district || '', 120);
      const formattedAddress =
        sanitizeGeoText(record.formattedAddress || '', 280) ||
        [placeName, district, city, region, country].filter(Boolean).join(', ');

      const loc: StudioGeographicLocation = {
        id: `loc_csv_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        placeName,
        country,
        region,
        city,
        district,
        formattedAddress,
        latitude: coordCheck.valid ? coordCheck.latitude : null,
        longitude: coordCheck.valid ? coordCheck.longitude : null,
        mapboxId: sanitizeGeoText(record.mapboxId || '', 100),
        locationType,
        addressDetermined:
          record.addressDetermined !== undefined
            ? !['false', '0', 'non', 'no'].includes(
                record.addressDetermined.toLowerCase()
              )
            : Boolean(formattedAddress || placeName),
        provider: 'imported_csv',
        updatedAt: new Date().toISOString(),
      };

      return {
        rowIndex: idx + 1,
        included: coordCheck.valid && Boolean(placeName || formattedAddress || coordCheck.hasCoordinates),
        location: loc,
        rawLatitude: rawLat,
        rawLongitude: rawLng,
        hasCoordinates: coordCheck.hasCoordinates,
        coordinatesValid: coordCheck.valid,
        validationErrors: [],
        validationWarnings: [],
        isDuplicate: false,
      };
    }
  );

  const validatedRows = recomputeRowValidationsAndDuplicates(
    initialCandidates,
    existingLocations
  ).map((r) => ({
    ...r,
    included: r.validationErrors.length === 0,
  }));

  return buildPreviewSummaryStats({
    fileName,
    sanitizedFileName,
    format: 'csv',
    detectedDelimiter: delimiter,
    recognizedFields,
    unsupportedGeometriesCount: 0,
    unsupportedGeometryMessages: [],
    rows: validatedRows,
  });
}

/**
 * Parses a RFC 7946 GeoJSON string (FeatureCollection, Feature, or Point)
 * into a GeoImportPreviewBundle.
 * Strictly converts GeoJSON [longitude, latitude] -> internal { latitude, longitude }.
 * Rejects or flags Polygon / MultiPolygon / LineString without inventing point centroids.
 */
export function parseGeographicGeoJsonImport(
  rawText: string,
  fileName: string,
  existingLocations: StudioGeographicLocation[] = []
): GeoImportPreviewBundle {
  const sanitizedFileName = sanitizeGeoFileName(fileName);
  const trimmed = String(rawText || '').replace(/^\uFEFF/, '').trim();

  if (!trimmed) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'geojson',
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError: 'Le fichier GeoJSON sélectionné est vide.',
      rows: [],
    });
  }

  let parsed: any;
  try {
    parsed = JSON.parse(trimmed);
  } catch (e: any) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'geojson',
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError: `Fichier JSON/GeoJSON mal formé : ${e?.message || 'syntaxe JSON invalide'}.`,
      rows: [],
    });
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'geojson',
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError:
        'Objet GeoJSON racine invalide. Attendu : FeatureCollection, Feature ou Point (RFC 7946).',
      rows: [],
    });
  }

  const rootType = String(parsed.type || '');
  let features: any[] = [];

  if (rootType === 'FeatureCollection') {
    if (!Array.isArray(parsed.features)) {
      return buildPreviewSummaryStats({
        fileName,
        sanitizedFileName,
        format: 'geojson',
        recognizedFields: [],
        unsupportedGeometriesCount: 0,
        unsupportedGeometryMessages: [],
        fatalError:
          'FeatureCollection GeoJSON invalide : la propriété « features » doit être un tableau.',
        rows: [],
      });
    }
    features = parsed.features;
  } else if (rootType === 'Feature') {
    features = [parsed];
  } else if (rootType === 'Point') {
    features = [
      {
        type: 'Feature',
        geometry: parsed,
        properties: parsed.properties || {},
      },
    ];
  } else if (
    [
      'Polygon',
      'MultiPolygon',
      'LineString',
      'MultiLineString',
      'MultiPoint',
      'GeometryCollection',
    ].includes(rootType)
  ) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'geojson',
      recognizedFields: [],
      unsupportedGeometriesCount: 1,
      unsupportedGeometryMessages: [
        `La géométrie racine de type « ${rootType} » n’est pas prise en charge dans ce sélecteur ponctuel (seuls les objets Point, Feature et FeatureCollection sont convertis sans inventer de centroïde arbitraire).`,
      ],
      fatalError: `Géométrie GeoJSON « ${rootType} » non prise en charge : aucune coordonnée ponctuelle arbitraire n’a été inventée.`,
      rows: [],
    });
  } else {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'geojson',
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError: `Type GeoJSON « ${rootType || 'inconnu'} » non conforme à RFC 7946 (attendu : FeatureCollection, Feature ou Point).`,
      rows: [],
    });
  }

  if (features.length > MAX_GEO_IMPORT_RECORDS) {
    return buildPreviewSummaryStats({
      fileName,
      sanitizedFileName,
      format: 'geojson',
      recognizedFields: [],
      unsupportedGeometriesCount: 0,
      unsupportedGeometryMessages: [],
      fatalError: `Le fichier GeoJSON contient ${features.length} éléments, ce qui dépasse la limite maximale de ${MAX_GEO_IMPORT_RECORDS} sites.`,
      rows: [],
    });
  }

  const recognizedSet = new Set<string>();
  const unsupportedGeometryMessages: string[] = [];
  let unsupportedGeometriesCount = 0;
  const candidateRows: GeoImportCandidateRow[] = [];

  features.forEach((feat, idx) => {
    const rowNum = idx + 1;
    if (!feat || typeof feat !== 'object') {
      return;
    }

    const geom = feat.type === 'Point' ? feat : feat.geometry;
    const props =
      feat.properties && typeof feat.properties === 'object'
        ? feat.properties
        : {};

    // Check unsupported geometry types (Polygon, MultiPolygon, LineString, etc.)
    if (geom && geom.type && geom.type !== 'Point') {
      unsupportedGeometriesCount++;
      const label = sanitizeGeoText(
        props.placeName || props.name || props.nom || `Élément #${rowNum}`,
        80
      );
      unsupportedGeometryMessages.push(
        `Élément #${rowNum} (${label}) : géométrie « ${geom.type} » ignorée — les polygones et lignes ne sont pas convertis arbitrairement en points.`
      );
      return;
    }

    // Extract properties using HEADER_ALIASES
    const extracted: Record<string, string> = {};
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || typeof v === 'object') continue;
      const normK = normalizeHeaderKey(k);
      const target = HEADER_ALIASES[normK];
      if (target) {
        recognizedSet.add(String(target));
        if (!extracted[target]) {
          extracted[target] = String(v).trim();
        }
      }
    }

    // RFC 7946: coordinates in GeoJSON Point are strictly [longitude, latitude]
    let rawLng = '';
    let rawLat = '';

    if (geom && geom.type === 'Point' && Array.isArray(geom.coordinates)) {
      recognizedSet.add('longitude');
      recognizedSet.add('latitude');
      if (geom.coordinates.length >= 2) {
        const lngVal = geom.coordinates[0];
        const latVal = geom.coordinates[1];
        rawLng =
          lngVal === null || lngVal === undefined ? '' : String(lngVal).trim();
        rawLat =
          latVal === null || latVal === undefined ? '' : String(latVal).trim();
      } else if (geom.coordinates.length === 1) {
        rawLng = String(geom.coordinates[0] ?? '');
      }
    } else if (extracted.latitude || extracted.longitude) {
      rawLat = extracted.latitude || '';
      rawLng = extracted.longitude || '';
    }

    const coordCheck = parseAndValidateWgs84(rawLat, rawLng);

    const placeName = sanitizeGeoText(
      extracted.placeName || feat.id || '',
      160
    );
    const country = sanitizeGeoText(extracted.country || '', 100);
    const region = sanitizeGeoText(extracted.region || '', 120);
    const city = sanitizeGeoText(extracted.city || '', 120);
    const district = sanitizeGeoText(extracted.district || '', 120);
    const formattedAddress =
      sanitizeGeoText(extracted.formattedAddress || '', 280) ||
      [placeName, district, city, region, country].filter(Boolean).join(', ');

    const rawType = sanitizeGeoText(
      extracted.locationType || 'place',
      40
    ).toLowerCase();
    const locationType = VALID_LOCATION_TYPES.has(rawType) ? rawType : 'place';

    const loc: StudioGeographicLocation = {
      id: `loc_geojson_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      placeName,
      country,
      region,
      city,
      district,
      formattedAddress,
      latitude: coordCheck.valid ? coordCheck.latitude : null,
      longitude: coordCheck.valid ? coordCheck.longitude : null,
      mapboxId: sanitizeGeoText(extracted.mapboxId || feat.id || '', 100),
      locationType,
      addressDetermined:
        props.addressDetermined !== undefined
          ? Boolean(props.addressDetermined)
          : Boolean(formattedAddress || placeName),
      provider: 'imported_geojson',
      updatedAt: new Date().toISOString(),
    };

    candidateRows.push({
      rowIndex: rowNum,
      included:
        coordCheck.valid &&
        Boolean(placeName || formattedAddress || coordCheck.hasCoordinates),
      location: loc,
      rawLatitude: rawLat,
      rawLongitude: rawLng,
      hasCoordinates: coordCheck.hasCoordinates,
      coordinatesValid: coordCheck.valid,
      validationErrors: [],
      validationWarnings: [],
      isDuplicate: false,
    });
  });

  const validatedRows = recomputeRowValidationsAndDuplicates(
    candidateRows,
    existingLocations
  ).map((r) => ({
    ...r,
    included: r.validationErrors.length === 0,
  }));

  const fatalError =
    validatedRows.length === 0 && unsupportedGeometriesCount > 0
      ? `Aucun point géographique exploitable : ${unsupportedGeometryMessages.join(' ')}`
      : undefined;

  return buildPreviewSummaryStats({
    fileName,
    sanitizedFileName,
    format: 'geojson',
    recognizedFields: Array.from(recognizedSet),
    unsupportedGeometriesCount,
    unsupportedGeometryMessages,
    fatalError,
    rows: validatedRows,
  });
}

/**
 * Neutralizes Excel / spreadsheet formula injection in exported CSV cells
 * without altering numbers or database values.
 */
export function escapeCsvCell(value: unknown, isNumericCoordinate = false): string {
  if (value === null || value === undefined) return '';
  if (isNumericCoordinate && typeof value === 'number') {
    if (!Number.isFinite(value) || Number.isNaN(value)) return '';
    // Standard dot decimal representation
    return String(Number(value.toFixed(6)));
  }

  let str = String(value);
  // Prevent CSV formula injection (=, +, -, @, tab, CR) on text fields
  if (!isNumericCoordinate && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates an Excel-friendly UTF-8 CSV with BOM (\uFEFF) containing all project sites
 * (including sites without GPS coordinates).
 */
export function generateGeographicCsvExport(
  locations: StudioGeographicLocation[],
  fileName = 'sites_geographiques_projet.csv'
): CsvExportReport {
  const headers = [
    'placeName',
    'country',
    'region',
    'city',
    'district',
    'formattedAddress',
    'latitude',
    'longitude',
    'locationType',
    'mapboxId',
    'addressDetermined',
  ];

  const validSites = locations.filter(
    (l) =>
      l.placeName.trim() !== '' ||
      l.formattedAddress.trim() !== '' ||
      (typeof l.latitude === 'number' && typeof l.longitude === 'number')
  );

  let sitesWithCoordsCount = 0;
  let sitesWithoutCoordsCount = 0;

  const lines: string[] = [headers.join(',')];

  for (const loc of validSites) {
    const hasCoords =
      typeof loc.latitude === 'number' &&
      !Number.isNaN(loc.latitude) &&
      typeof loc.longitude === 'number' &&
      !Number.isNaN(loc.longitude);

    if (hasCoords) {
      sitesWithCoordsCount++;
    } else {
      sitesWithoutCoordsCount++;
    }

    const row = [
      escapeCsvCell(loc.placeName),
      escapeCsvCell(loc.country),
      escapeCsvCell(loc.region),
      escapeCsvCell(loc.city),
      escapeCsvCell(loc.district),
      escapeCsvCell(loc.formattedAddress),
      hasCoords ? escapeCsvCell(loc.latitude, true) : '',
      hasCoords ? escapeCsvCell(loc.longitude, true) : '',
      escapeCsvCell(loc.locationType || 'place'),
      escapeCsvCell(loc.mapboxId || ''),
      escapeCsvCell(loc.addressDetermined !== false ? 'true' : 'false'),
    ];
    lines.push(row.join(','));
  }

  const csvContentWithBom = `\uFEFF${lines.join('\r\n')}\r\n`;

  return {
    csvContentWithBom,
    fileName: sanitizeGeoFileName(fileName),
    totalSites: validSites.length,
    exportedCount: validSites.length,
    sitesWithCoordsCount,
    sitesWithoutCoordsCount,
  };
}

/**
 * Generates an RFC 7946 compliant GeoJSON FeatureCollection.
 * - Strictly outputs geometry.coordinates as [longitude, latitude].
 * - Never invents fictional coordinates for sites lacking GPS coordinates:
 *   excludes them from Point features and reports the exact counts in GeoJsonExportReport.
 */
export function generateGeographicGeoJsonExport(
  locations: StudioGeographicLocation[],
  fileName = 'sites_geographiques_projet.geojson'
): GeoJsonExportReport {
  const nonEmptySites = locations.filter(
    (l) =>
      l.placeName.trim() !== '' ||
      l.formattedAddress.trim() !== '' ||
      (l.latitude !== null && l.longitude !== null)
  );

  const features: any[] = [];
  let excludedMissingCoordsCount = 0;
  let excludedInvalidCoordsCount = 0;
  const excludedSiteNames: string[] = [];

  for (const loc of nonEmptySites) {
    if (loc.latitude === null || loc.longitude === null) {
      excludedMissingCoordsCount++;
      excludedSiteNames.push(
        loc.placeName || loc.formattedAddress || 'Site sans nom'
      );
      continue;
    }

    if (
      typeof loc.latitude !== 'number' ||
      typeof loc.longitude !== 'number' ||
      Number.isNaN(loc.latitude) ||
      Number.isNaN(loc.longitude) ||
      loc.latitude < -90 ||
      loc.latitude > 90 ||
      loc.longitude < -180 ||
      loc.longitude > 180
    ) {
      excludedInvalidCoordsCount++;
      excludedSiteNames.push(
        loc.placeName || loc.formattedAddress || 'Site coordonnées invalides'
      );
      continue;
    }

    const lng = Number(loc.longitude.toFixed(6));
    const lat = Number(loc.latitude.toFixed(6));

    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        // RFC 7946 mandatory coordinate order: [longitude, latitude]
        coordinates: [lng, lat],
      },
      properties: {
        placeName: loc.placeName || '',
        country: loc.country || '',
        region: loc.region || '',
        city: loc.city || '',
        district: loc.district || '',
        formattedAddress: loc.formattedAddress || '',
        locationType: loc.locationType || 'place',
        mapboxId: loc.mapboxId || '',
        addressDetermined: loc.addressDetermined !== false,
      },
    });
  }

  const featureCollection = {
    type: 'FeatureCollection',
    features,
  };

  return {
    jsonContent: JSON.stringify(featureCollection, null, 2),
    fileName: sanitizeGeoFileName(fileName),
    totalSites: nonEmptySites.length,
    exportedCount: features.length,
    excludedMissingCoordsCount,
    excludedInvalidCoordsCount,
    excludedSiteNames,
  };
}
