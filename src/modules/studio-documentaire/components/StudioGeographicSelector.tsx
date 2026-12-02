/**
 * Simplify Studio Documentaire — Professional Mapbox Geographic Selector, Style Switcher & CSV/GeoJSON Data Exchange
 *
 * Reuses the existing server-side Mapbox Geocoding v5 & Styles v1 endpoints:
 * - GET /api/geolocation/mapbox/config
 * - GET /api/geolocation/mapbox/search?q=...
 * - GET /api/geolocation/mapbox/reverse?lat=...&lng=...
 * - GET /api/geolocation/mapbox/tiles/:style/:z/:x/:y (and legacy /tiles/:z/:x/:y)
 *
 * Capabilities:
 * - Never exposes any Mapbox secret key (sk.*) in the browser.
 * - Supports 3 whitelisted Mapbox styles:
 *   A. mapbox/streets-v12 ("streets-v12")
 *   B. mapbox/outdoors-v12 ("outdoors-v12")
 *   C. mapbox/satellite-streets-v12 ("satellite-streets-v12")
 * - Supports 4 location modes (confirmed, to_determine, multiple, extended_zone).
 * - Multi-site import/export for CSV (UTF-8 with BOM, state-machine parser) and GeoJSON (RFC 7946 [lng, lat])
 *   with interactive preview & validation modal before saving.
 * - Auto-fit bounds, marker clustering for dense multi-site datasets, clickable secondary markers,
 *   and optional batch geocoding preview for sites lacking GPS coordinates.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  StudioFieldValueStatus,
  StudioGeographicFieldConfig,
  StudioGeographicLocation,
  StudioLocationMode,
  StudioMapboxStyleId,
} from '../types/studioClientTypes';
import {
  MAX_GEO_IMPORT_FILE_BYTES,
  generateGeographicCsvExport,
  generateGeographicGeoJsonExport,
  parseGeographicCsvImport,
  parseGeographicGeoJsonImport,
  type GeoImportPreviewBundle,
} from '../utils/geographicDataExchange';
import { StudioGeographicImportModal } from './StudioGeographicImportModal';
import {
  MAPBOX_STYLE_CATALOG,
  StudioInteractiveMap,
  computeBestFitView,
  type MapboxRuntimeConfig,
} from './StudioInteractiveMap';

export { MAPBOX_STYLE_CATALOG, computeBestFitView };

const GEOGRAPHIC_FIELD_KEYS = new Set([
  'zone_etude',
  'pays_zone',
  'marche_cible',
  'zone_geographique',
  'territoire_cible',
  'entreprise_accueil',
]);

export function isGeographicTemplateField(fieldKey: string, label: string): boolean {
  if (GEOGRAPHIC_FIELD_KEYS.has(fieldKey)) return true;
  const norm = `${fieldKey} ${label}`.toLowerCase();
  return (
    norm.includes('zone géographique') ||
    norm.includes('terrain d’étude') ||
    norm.includes("terrain d'étude") ||
    norm.includes('zone d’implantation') ||
    norm.includes("zone d'implantation") ||
    norm.includes('territoire')
  );
}



const MODE_LABELS: Array<{
  mode: StudioLocationMode;
  label: string;
  desc: string;
}> = [
  {
    mode: 'confirmed',
    label: '📍 Lieu confirmé',
    desc: 'Vous connaissez déjà l’emplacement précis ou la commune du terrain d’étude.',
  },
  {
    mode: 'to_determine',
    label: '⏳ Lieu à déterminer',
    desc: 'L’emplacement exact n’est pas encore arrêté (aucune coordonnée obligatoire).',
  },
  {
    mode: 'multiple',
    label: '🗺️ Plusieurs lieux',
    desc: 'L’étude ou le projet porte sur plusieurs villes, communes, sites ou antennes (import/export CSV & GeoJSON disponible).',
  },
  {
    mode: 'extended_zone',
    label: '🌐 Zone étendue',
    desc: 'L’étude couvre un pays, une région, un département ou un bassin territorial.',
  },
];

const LOCATION_TYPE_LABELS: Record<string, string> = {
  country: 'Pays',
  region: 'Région / Département',
  district: 'Département / District',
  place: 'Ville / Commune',
  locality: 'Localité / Arrondissement',
  neighborhood: 'Quartier / Arrondissement',
  address: 'Adresse précise',
  poi: 'Établissement / Site / Entreprise',
  coordinates: 'Point GPS WGS84',
};

export function createEmptyGeographicLocation(
  partial?: Partial<StudioGeographicLocation>
): StudioGeographicLocation {
  return {
    id: partial?.id || `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    placeName: partial?.placeName || '',
    country: partial?.country || '',
    region: partial?.region || '',
    city: partial?.city || '',
    district: partial?.district || '',
    formattedAddress: partial?.formattedAddress || '',
    latitude:
      typeof partial?.latitude === 'number' && !Number.isNaN(partial.latitude)
        ? partial.latitude
        : null,
    longitude:
      typeof partial?.longitude === 'number' && !Number.isNaN(partial.longitude)
        ? partial.longitude
        : null,
    mapboxId: partial?.mapboxId || '',
    locationType: partial?.locationType || 'place',
    addressDetermined: partial?.addressDetermined ?? true,
    provider: partial?.provider || 'mapbox_secret_api',
    updatedAt: partial?.updatedAt || new Date().toISOString(),
  };
}

export function formatGeographicSummaryText(config: StudioGeographicFieldConfig): string {
  if (config.mode === 'to_determine') {
    return config.notes?.trim()
      ? `Lieu à déterminer (${config.notes.trim()})`
      : 'Lieu d’étude à déterminer / non confirmé à ce stade';
  }

  const validLocs = config.locations.filter(
    (l) =>
      l.placeName.trim() ||
      l.formattedAddress.trim() ||
      (l.latitude !== null && l.longitude !== null)
  );
  if (!validLocs.length) {
    return config.notes?.trim() || '';
  }

  const formattedItems = validLocs.map((loc) => {
    const hierarchy = [loc.placeName, loc.district, loc.city, loc.region, loc.country]
      .map((s) => (s || '').trim())
      .filter(Boolean);
    const deduped: string[] = [];
    for (const part of hierarchy) {
      if (!deduped.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
        deduped.push(part);
      }
    }
    const label = deduped.join(', ') || loc.formattedAddress || 'Lieu sélectionné';
    const coords =
      typeof loc.latitude === 'number' && typeof loc.longitude === 'number'
        ? ` [WGS84 : Lat ${loc.latitude.toFixed(4)}, Lng ${loc.longitude.toFixed(4)}]`
        : '';
    return `${label}${coords}`;
  });

  const prefix =
    config.mode === 'multiple'
      ? `Terrain multi-sites (${validLocs.length} lieux) : `
      : config.mode === 'extended_zone'
        ? 'Zone territoriale étendue : '
        : '';

  const base = `${prefix}${formattedItems.join(' ; ')}`;
  return config.notes?.trim() ? `${base} — Note : ${config.notes.trim()}` : base;
}



interface StudioGeographicSelectorProps {
  fieldKey: string;
  label: string;
  required?: boolean;
  allowStatusSelection?: boolean;
  valueStatus: StudioFieldValueStatus;
  onChangeStatus: (nextStatus: StudioFieldValueStatus) => void;
  config: StudioGeographicFieldConfig;
  onChangeConfig: (nextConfig: StudioGeographicFieldConfig, summaryText: string) => void;
}

export const StudioGeographicSelector: React.FC<StudioGeographicSelectorProps> = ({
  fieldKey,
  label,
  required,
  config,
  onChangeConfig,
  onChangeStatus,
}) => {
  const [activeLocIndex, setActiveLocIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [reverseBusy, setReverseBusy] = useState(false);
  const [mapboxConfig, setMapboxConfig] = useState<MapboxRuntimeConfig | null>(null);
  const [mapOpen, setMapOpen] = useState<boolean>(() =>
    config.locations.some((l) => typeof l.latitude === 'number' && typeof l.longitude === 'number')
  );
  const [fitBoundsTrigger, setFitBoundsTrigger] = useState(0);
  const [feedback, setFeedback] = useState<{
    type: 'info' | 'error' | 'warning' | 'success';
    text: string;
  } | null>(null);
  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [coordError, setCoordError] = useState<string | null>(null);

  // Import / Export & Geocoding preview state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreviewBundle, setImportPreviewBundle] = useState<GeoImportPreviewBundle | null>(
    null
  );
  const [geocodingMissingBusy, setGeocodingMissingBusy] = useState(false);

  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/geolocation/mapbox/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (mounted && data?.success) {
          setMapboxConfig(data as MapboxRuntimeConfig);
        }
      })
      .catch(() => {
        // fallback silently
      });
    return () => {
      mounted = false;
    };
  }, []);

  const safeLocations = useMemo(
    () => (config.locations.length > 0 ? config.locations : [createEmptyGeographicLocation()]),
    [config.locations]
  );

  const activeLocation =
    safeLocations[Math.min(activeLocIndex, safeLocations.length - 1)] || safeLocations[0];

  const activeMapStyle: StudioMapboxStyleId = config.mapStyle || 'streets-v12';

  useEffect(() => {
    setLatInput(typeof activeLocation.latitude === 'number' ? String(activeLocation.latitude) : '');
    setLngInput(
      typeof activeLocation.longitude === 'number' ? String(activeLocation.longitude) : ''
    );
    setCoordError(null);
  }, [activeLocation.id, activeLocation.latitude, activeLocation.longitude]);

  const emitConfigUpdate = useCallback(
    (nextConfig: StudioGeographicFieldConfig) => {
      const updated = {
        ...nextConfig,
        updatedAt: new Date().toISOString(),
      };
      const summary = formatGeographicSummaryText(updated);
      onChangeConfig(updated, summary);
    },
    [onChangeConfig]
  );

  const updateActiveLocation = useCallback(
    (patch: Partial<StudioGeographicLocation>) => {
      const idx = Math.min(activeLocIndex, safeLocations.length - 1);
      const nextLocations = safeLocations.map((loc, i) =>
        i === idx
          ? {
              ...loc,
              ...patch,
              updatedAt: new Date().toISOString(),
            }
          : loc
      );
      emitConfigUpdate({
        ...config,
        locations: nextLocations,
      });
    },
    [activeLocIndex, config, emitConfigUpdate, safeLocations]
  );

  const handleChangeMapStyle = useCallback(
    (nextStyle: StudioMapboxStyleId) => {
      emitConfigUpdate({
        ...config,
        mapStyle: nextStyle,
        locations: safeLocations,
      });
    },
    [config, emitConfigUpdate, safeLocations]
  );

  // Debounced Forward Geocoding via existing /api/geolocation/mapbox/search
  const handleSearchInputChange = (q: string) => {
    setSearchQuery(q);
    setFeedback(null);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    if (q.trim().length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/geolocation/mapbox/search?q=${encodeURIComponent(q.trim())}&limit=6`
        );
        if (res.status === 429) {
          setFeedback({
            type: 'warning',
            text: 'Limite temporaire de requêtes atteinte. Patientez quelques secondes ou saisissez les coordonnées manuellement.',
          });
          setSuggestions([]);
          return;
        }
        const data = await res.json();
        if (res.ok && data?.success && Array.isArray(data.results)) {
          setSuggestions(data.results);
          if (data.results.length === 0) {
            setFeedback({
              type: 'info',
              text: 'Aucun résultat trouvé pour cette recherche. Essayez un nom de ville, commune, quartier ou saisissez les coordonnées WGS84.',
            });
          }
        } else {
          setFeedback({
            type: 'error',
            text: data?.error || 'Impossible d’interroger le service de géocodage.',
          });
        }
      } catch {
        setFeedback({
          type: 'error',
          text: 'Service de recherche géographique temporairement indisponible. Vous pouvez saisir le lieu ou ses coordonnées manuellement.',
        });
      } finally {
        setSearching(false);
      }
    }, 320);
  };

  const handleSelectSuggestion = (item: any) => {
    setSuggestions([]);
    setSearchQuery(item.formattedAddress || item.placeName || '');
    setMapOpen(true);
    setFeedback(null);

    const isExtendedZone = config.mode === 'extended_zone';

    updateActiveLocation({
      placeName: item.placeName || '',
      country: item.country || '',
      region: item.region || '',
      city: item.city || '',
      district: item.district || '',
      formattedAddress: item.formattedAddress || item.placeName || '',
      latitude: isExtendedZone ? null : typeof item.latitude === 'number' ? item.latitude : null,
      longitude: isExtendedZone ? null : typeof item.longitude === 'number' ? item.longitude : null,
      mapboxId: item.mapboxId || item.id || '',
      locationType: item.locationType || 'place',
      addressDetermined: true,
      provider: item.provider || 'mapbox_secret_api',
    });
  };

  // Reverse Geocoding via existing /api/geolocation/mapbox/reverse when marker moves or map is clicked
  const handleReverseGeocode = async (lat: number, lng: number) => {
    if (
      Number.isNaN(lat) ||
      Number.isNaN(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setCoordError(
        'Coordonnées hors limites WGS84 (Latitude : -90 à 90, Longitude : -180 à 180).'
      );
      return;
    }
    setCoordError(null);
    setReverseBusy(true);
    setFeedback(null);

    try {
      const res = await fetch(
        `/api/geolocation/mapbox/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
      );
      const data = await res.json();
      if (res.ok && data?.success && data?.location) {
        const loc = data.location;
        updateActiveLocation({
          placeName:
            loc.placeName ||
            activeLocation.placeName ||
            `Point (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          country: loc.country ?? '',
          region: loc.region ?? '',
          city: loc.city ?? '',
          district: loc.district ?? '',
          formattedAddress: loc.formattedAddress || '',
          latitude: lat,
          longitude: lng,
          mapboxId: loc.mapboxId || loc.id || '',
          locationType: loc.locationType || 'coordinates',
          addressDetermined: loc.addressDetermined !== false,
          provider: loc.provider || 'mapbox_secret_api',
        });
        if (loc.addressDetermined === false) {
          setFeedback({
            type: 'warning',
            text: 'Coordonnées GPS conservées, mais aucune adresse postale précise n’a pu être déterminée à cet emplacement.',
          });
        }
      } else {
        updateActiveLocation({
          latitude: lat,
          longitude: lng,
          addressDetermined: false,
        });
        setFeedback({
          type: 'warning',
          text: 'Coordonnées enregistrées. L’adresse précise n’a pas pu être résolue par le géocodage inverse.',
        });
      }
    } catch {
      updateActiveLocation({
        latitude: lat,
        longitude: lng,
        addressDetermined: false,
      });
      setFeedback({
        type: 'warning',
        text: 'Coordonnées conservées localement (géocodage inverse indisponible).',
      });
    } finally {
      setReverseBusy(false);
    }
  };

  // Manual WGS84 latitude / longitude validation and apply
  const handleApplyManualCoordinates = (triggerReverse: boolean) => {
    const rawLat = latInput.trim().replace(',', '.');
    const rawLng = lngInput.trim().replace(',', '.');

    if (!rawLat && !rawLng) {
      updateActiveLocation({ latitude: null, longitude: null });
      setCoordError(null);
      return;
    }

    const parsedLat = Number(rawLat);
    const parsedLng = Number(rawLng);

    if (Number.isNaN(parsedLat) || Number.isNaN(parsedLng)) {
      setCoordError(
        'Veuillez saisir des nombres décimaux valides (ex. Latitude 6.3703, Longitude 2.3912).'
      );
      return;
    }
    if (parsedLat < -90 || parsedLat > 90) {
      setCoordError(
        `Latitude invalide (${parsedLat}). La latitude WGS84 doit être comprise entre -90 et +90 (ne pas confondre avec la longitude).`
      );
      return;
    }
    if (parsedLng < -180 || parsedLng > 180) {
      setCoordError(
        `Longitude invalide (${parsedLng}). La longitude WGS84 doit être comprise entre -180 et +180.`
      );
      return;
    }

    setCoordError(null);
    const roundedLat = Number(parsedLat.toFixed(6));
    const roundedLng = Number(parsedLng.toFixed(6));
    setMapOpen(true);

    if (triggerReverse) {
      void handleReverseGeocode(roundedLat, roundedLng);
    } else {
      updateActiveLocation({
        latitude: roundedLat,
        longitude: roundedLng,
      });
    }
  };

  const handleModeChange = (nextMode: StudioLocationMode) => {
    if (nextMode === 'to_determine') {
      onChangeStatus('to_research');
    } else {
      onChangeStatus('confirmed');
    }
    const nextLocations =
      nextMode === 'extended_zone'
        ? safeLocations.map((l) => ({
            ...l,
            latitude: null,
            longitude: null,
          }))
        : safeLocations;
    emitConfigUpdate({
      ...config,
      mode: nextMode,
      locations: nextLocations,
    });
  };

  // File Selection Handler for CSV / GeoJSON Import
  const handleFileImportSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback(null);

    if (file.size > MAX_GEO_IMPORT_FILE_BYTES) {
      setFeedback({
        type: 'error',
        text: `Fichier trop volumineux (${(file.size / (1024 * 1024)).toFixed(2)} Mo). La taille maximale autorisée est de 2 Mo.`,
      });
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isCsvExt = lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt');
    const isGeoJsonExt = lowerName.endsWith('.geojson') || lowerName.endsWith('.json');

    if (!isCsvExt && !isGeoJsonExt) {
      setFeedback({
        type: 'error',
        text: `Extension de fichier non prise en charge (« ${file.name} »). Formats acceptés : .csv, .geojson, .json.`,
      });
      return;
    }

    try {
      const rawText = await file.text();
      const trimmed = rawText.replace(/^\uFEFF/, '').trim();

      const looksLikeJson = trimmed.startsWith('{') || trimmed.startsWith('[');
      if (isGeoJsonExt || (looksLikeJson && !lowerName.endsWith('.csv'))) {
        const preview = parseGeographicGeoJsonImport(rawText, file.name, safeLocations);
        setImportPreviewBundle(preview);
      } else {
        const preview = parseGeographicCsvImport(rawText, file.name, safeLocations);
        setImportPreviewBundle(preview);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: `Impossible de lire le fichier sélectionné : ${err?.message || 'erreur de lecture'}.`,
      });
    }
  };

  // Confirm Import from Preview Modal
  const handleConfirmImportLocations = (importedLocations: StudioGeographicLocation[]) => {
    setImportPreviewBundle(null);
    if (importedLocations.length === 0) return;

    // Preserve existing non-empty locations and append imported ones
    const existingNonEmpty = safeLocations.filter(
      (l) =>
        l.placeName.trim() !== '' ||
        l.formattedAddress.trim() !== '' ||
        (l.latitude !== null && l.longitude !== null)
    );

    const merged = [...existingNonEmpty, ...importedLocations];
    const nextMode: StudioLocationMode = merged.length > 1 ? 'multiple' : config.mode;

    emitConfigUpdate({
      ...config,
      mode: nextMode,
      locations: merged,
    });

    setActiveLocIndex(existingNonEmpty.length);
    setMapOpen(true);
    setFitBoundsTrigger((n) => n + 1);

    const withCoords = importedLocations.filter(
      (l) => typeof l.latitude === 'number' && typeof l.longitude === 'number'
    ).length;
    const withoutCoords = importedLocations.length - withCoords;

    setFeedback({
      type: 'success',
      text: `Importation confirmée : ${importedLocations.length} site(s) ajouté(s) au projet (${withCoords} avec coordonnées WGS84${
        withoutCoords > 0 ? `, ${withoutCoords} sans coordonnées GPS` : ''
      }).`,
    });
  };

  // Trigger browser download helper
  const triggerFileDownload = (content: string, fileName: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  // Export CSV Handler
  const handleExportCsv = () => {
    const report = generateGeographicCsvExport(
      safeLocations,
      `sites_geographiques_${fieldKey || 'projet'}.csv`
    );
    if (report.exportedCount === 0) {
      setFeedback({
        type: 'warning',
        text: 'Aucun site géographique renseigné à exporter en CSV.',
      });
      return;
    }

    triggerFileDownload(
      report.csvContentWithBom,
      report.fileName,
      'text/csv;charset=utf-8'
    );

    setFeedback({
      type: 'success',
      text: `Export CSV généré (${report.fileName}) : ${report.exportedCount} site(s) exporté(s) (${report.sitesWithCoordsCount} avec coordonnées WGS84, ${report.sitesWithoutCoordsCount} sans coordonnées GPS).`,
    });
  };

  // Export GeoJSON Handler
  const handleExportGeoJson = () => {
    const report = generateGeographicGeoJsonExport(
      safeLocations,
      `sites_geographiques_${fieldKey || 'projet'}.geojson`
    );

    if (report.totalSites === 0) {
      setFeedback({
        type: 'warning',
        text: 'Aucun site géographique renseigné à exporter.',
      });
      return;
    }

    triggerFileDownload(
      report.jsonContent,
      report.fileName,
      'application/geo+json;charset=utf-8'
    );

    if (report.excludedMissingCoordsCount > 0 || report.excludedInvalidCoordsCount > 0) {
      setFeedback({
        type: 'warning',
        text: `Bilan Export GeoJSON (${report.fileName}) : ${report.exportedCount} site(s) ponctuel(s) exporté(s) · ${report.excludedMissingCoordsCount} site(s) ignoré(s) faute de coordonnées GPS (${report.excludedSiteNames.slice(0, 3).join(', ')}) · ${report.excludedInvalidCoordsCount} donnée(s) invalide(s).`,
      });
    } else {
      setFeedback({
        type: 'success',
        text: `Bilan Export GeoJSON (${report.fileName}) : ${report.exportedCount}/${report.totalSites} site(s) exporté(s) au format FeatureCollection RFC 7946 ([longitude, latitude]).`,
      });
    }
  };

  // Optional Separate Action: Geocode sites without coordinates with preview modal before saving
  const sitesWithoutCoordinates = useMemo(
    () =>
      safeLocations.filter(
        (l) =>
          (l.placeName.trim() !== '' || l.formattedAddress.trim() !== '' || l.city.trim() !== '') &&
          (l.latitude === null || l.longitude === null)
      ),
    [safeLocations]
  );

  const handleGeocodeSitesWithoutCoordsPreview = async () => {
    if (sitesWithoutCoordinates.length === 0) return;
    setGeocodingMissingBusy(true);
    setFeedback(null);

    try {
      const resolvedFeatures: any[] = [];
      for (const site of sitesWithoutCoordinates) {
        const query = [site.placeName, site.district, site.city, site.region, site.country]
          .filter(Boolean)
          .join(', ') || site.formattedAddress;
        if (!query) continue;

        const res = await fetch(
          `/api/geolocation/mapbox/search?q=${encodeURIComponent(query)}&limit=1`
        );
        const data = await res.json();
        const best = data?.results?.[0];
        if (best && typeof best.latitude === 'number' && typeof best.longitude === 'number') {
          resolvedFeatures.push({
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: [best.longitude, best.latitude],
            },
            properties: {
              placeName: site.placeName || best.placeName,
              country: site.country || best.country,
              region: site.region || best.region,
              city: site.city || best.city,
              district: site.district || best.district,
              formattedAddress: best.formattedAddress || site.formattedAddress,
              locationType: best.locationType || site.locationType,
              mapboxId: best.mapboxId || best.id || '',
              addressDetermined: true,
            },
          });
        }
      }

      if (resolvedFeatures.length === 0) {
        setFeedback({
          type: 'warning',
          text: 'Aucune coordonnée GPS correspondante n’a pu être trouvée pour les sites sans coordonnées.',
        });
        return;
      }

      const preview = parseGeographicGeoJsonImport(
        JSON.stringify({ type: 'FeatureCollection', features: resolvedFeatures }),
        'geocodage_sites_sans_coordonnees.geojson',
        []
      );
      setImportPreviewBundle(preview);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Échec de la recherche de coordonnées pour les sites incomplets.',
      });
    } finally {
      setGeocodingMissingBusy(false);
    }
  };

  return (
    <div className="md:col-span-2 rounded-2xl border border-teal-200/80 bg-gradient-to-b from-teal-50/40 to-white p-2.5 sm:p-5 space-y-4">
      {/* Header & Mode Selector */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-3">
        <div>
          <label className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <span>🌍</span>
            <span>{label}</span>
            {required && <span className="text-rose-600">*</span>}
          </label>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Recherche géographique Mapbox, styles cartographiques (Streets, Outdoors, Satellite) &
            import/export CSV et GeoJSON (WGS84).
          </p>
        </div>

        {/* 4 Location Modes */}
        <div className="flex flex-wrap items-center gap-1.5">
          {MODE_LABELS.map((m) => (
            <button
              key={m.mode}
              type="button"
              onClick={() => handleModeChange(m.mode)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                config.mode === m.mode
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mode description + Active Provider Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-100/80 rounded-lg px-3 py-2">
        <span>{MODE_LABELS.find((m) => m.mode === config.mode)?.desc}</span>
        {mapboxConfig && (
          <span
            className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
              mapboxConfig.mapboxConfigured
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                : 'bg-amber-100 text-amber-800 border border-amber-200'
            }`}
          >
            {mapboxConfig.mapboxConfigured
              ? `✅ API Mapbox active (${activeMapStyle} & Geocoding v5)`
              : '⚠️ Repli serveur Nominatim / OpenStreetMap (MAPBOX_SECRET_KEY non configurée)'}
          </span>
        )}
      </div>

      {/* Mode: Lieu à déterminer */}
      {config.mode === 'to_determine' ? (
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700">
            Orientations territoriales ou critères de choix du futur site (facultatif)
          </label>
          <textarea
            rows={2}
            value={config.notes || ''}
            onChange={(e) =>
              emitConfigUpdate({
                ...config,
                notes: e.target.value,
              })
            }
            placeholder="Ex. Le terrain d’étude sera sélectionné parmi les communes périurbaines après la phase exploratoire..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>
      ) : (
        <>
          {/* Multi-location tabs + CSV / GeoJSON Import & Export Toolbar */}
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {safeLocations.map((loc, idx) => {
                  const isSelected = idx === activeLocIndex;
                  const hasCoords =
                    typeof loc.latitude === 'number' && typeof loc.longitude === 'number';
                  return (
                    <div
                      key={loc.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                        isSelected
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveLocIndex(idx)}
                        className="truncate max-w-[180px] flex items-center gap-1"
                      >
                        <span>{hasCoords ? '📍' : '📌'}</span>
                        <span>
                          #{idx + 1} {loc.placeName || loc.city || loc.country || `Site ${idx + 1}`}
                        </span>
                      </button>
                      {safeLocations.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = safeLocations.filter((_, i) => i !== idx);
                            setActiveLocIndex(Math.max(0, idx - 1));
                            emitConfigUpdate({
                              ...config,
                              locations: next,
                            });
                          }}
                          className="text-[10px] opacity-75 hover:opacity-100 ml-1"
                          title="Supprimer ce site"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    const next = [...safeLocations, createEmptyGeographicLocation()];
                    setActiveLocIndex(next.length - 1);
                    setSearchQuery('');
                    emitConfigUpdate({
                      ...config,
                      mode: 'multiple',
                      locations: next,
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg border border-dashed border-teal-600 text-teal-800 bg-teal-50/60 hover:bg-teal-100 text-xs font-semibold"
                >
                  ➕ Ajouter un lieu
                </button>
              </div>

              {/* CSV & GeoJSON Import / Export Actions */}
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.tsv,.geojson,.json,text/csv,application/geo+json,application/json"
                  onChange={handleFileImportSelected}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold shadow-2xs"
                  title="Importer une liste de sites depuis un fichier CSV ou GeoJSON (RFC 7946)"
                >
                  📥 Importer CSV / GeoJSON
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold"
                  title="Exporter tous les sites au format CSV UTF-8 avec BOM (compatible Excel & SIG)"
                >
                  📤 Exporter en CSV
                </button>

                <button
                  type="button"
                  onClick={handleExportGeoJson}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold"
                  title="Exporter les sites disposant de coordonnées au format GeoJSON RFC 7946 ([longitude, latitude])"
                >
                  🌐 Exporter en GeoJSON
                </button>
              </div>
            </div>

            {/* Optional separate geocoding action when sites without GPS coordinates exist */}
            {sitesWithoutCoordinates.length > 0 && config.mode !== 'extended_zone' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-[11px] text-slate-700">
                <span>
                  📌 <strong>{sitesWithoutCoordinates.length}</strong> site(s) enregistré(s) sans
                  coordonnées GPS (conservés dans le projet et l’export CSV, exclus des points
                  GeoJSON).
                </span>
                <button
                  type="button"
                  disabled={geocodingMissingBusy}
                  onClick={handleGeocodeSitesWithoutCoordsPreview}
                  className="px-2.5 py-1 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 font-semibold disabled:opacity-50"
                >
                  {geocodingMissingBusy
                    ? '⏳ Recherche de coordonnées...'
                    : '🔎 Géocoder les sites sans coordonnées (avec prévisualisation)'}
                </button>
              </div>
            )}
          </div>

          {/* Search Bar with Autocomplete Suggestions & Direct Style Selector */}
          <div className="relative">
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              🔎 Rechercher un lieu (pays, région, ville, commune, arrondissement, quartier,
              adresse, établissement)
            </label>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchInputChange(e.target.value)}
                  placeholder="Ex. Cotonou, Haie Vive, Abomey-Calavi, Plateau Abidjan, Dakar, Université..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-3 pr-9 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
                {searching && (
                  <span className="absolute right-3 top-2.5 text-xs animate-pulse">⏳</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setMapOpen((v) => !v)}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 shrink-0"
              >
                {mapOpen ? '🗺️ Masquer la carte' : '🗺️ Afficher la carte interactive'}
              </button>
            </div>

            {/* Suggestions Dropdown */}
            {suggestions.length > 0 && (
              <div className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-xl divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSelectSuggestion(s)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-teal-50/70 transition flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        📍 {s.placeName}
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">
                        {s.formattedAddress}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {[
                          LOCATION_TYPE_LABELS[s.locationType] || s.locationType,
                          s.district,
                          s.city,
                          s.region,
                          s.country,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    {typeof s.latitude === 'number' && typeof s.longitude === 'number' && (
                      <span className="text-[10px] font-mono text-teal-700 bg-teal-50 px-2 py-0.5 rounded shrink-0">
                        {config.mode === 'extended_zone'
                          ? 'Zone étendue'
                          : `${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}`}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Service / Reverse geocoding / Import-Export status banner */}
          {reverseBusy && (
            <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-900">
              ⏳ Géocodage inverse en cours pour identifier le lieu correspondant aux nouvelles
              coordonnées...
            </div>
          )}
          {feedback && (
            <div
              className={`rounded-lg px-3 py-2 text-xs border ${
                feedback.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : feedback.type === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : feedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Structured Geographic Details + Manual WGS84 Coordinates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Nom du lieu / Terrain sélectionné (#{activeLocIndex + 1})
              </label>
              <input
                type="text"
                value={activeLocation.placeName}
                onChange={(e) => updateActiveLocation({ placeName: e.target.value })}
                placeholder="Ex. Cotonou, Haie Vive, Site industriel..."
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Pays
              </label>
              <input
                type="text"
                value={activeLocation.country}
                onChange={(e) => updateActiveLocation({ country: e.target.value })}
                placeholder="Non renseigné"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Région / Département
              </label>
              <input
                type="text"
                value={activeLocation.region}
                onChange={(e) => updateActiveLocation({ region: e.target.value })}
                placeholder="Non renseigné"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Ville / Commune
              </label>
              <input
                type="text"
                value={activeLocation.city}
                onChange={(e) => updateActiveLocation({ city: e.target.value })}
                placeholder="Non renseigné"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Arrondissement / Quartier
              </label>
              <input
                type="text"
                value={activeLocation.district}
                onChange={(e) => updateActiveLocation({ district: e.target.value })}
                placeholder="Si disponible"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Type de localisation
              </label>
              <select
                value={activeLocation.locationType || 'place'}
                onChange={(e) => updateActiveLocation({ locationType: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                {Object.entries(LOCATION_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Adresse complète / Libellé géographique
              </label>
              <input
                type="text"
                value={activeLocation.formattedAddress}
                onChange={(e) => updateActiveLocation({ formattedAddress: e.target.value })}
                placeholder="Adresse complète ou description territoriale"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            {/* WGS84 Latitude / Longitude manual inputs & verification */}
            <div className="sm:col-span-2 lg:col-span-3 border-t border-slate-100 pt-2.5 mt-1">
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-40">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Latitude WGS84 (-90 à 90)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    onBlur={() => handleApplyManualCoordinates(false)}
                    placeholder={
                      config.mode === 'extended_zone' ? 'Optionnel (zone)' : 'Ex. 6.3703'
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>

                <div className="w-40">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Longitude WGS84 (-180 à 180)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={lngInput}
                    onChange={(e) => setLngInput(e.target.value)}
                    onBlur={() => handleApplyManualCoordinates(false)}
                    placeholder={
                      config.mode === 'extended_zone' ? 'Optionnel (zone)' : 'Ex. 2.3912'
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleApplyManualCoordinates(true)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  🔄 Appliquer & identifier ce point
                </button>

                {typeof activeLocation.latitude === 'number' &&
                  typeof activeLocation.longitude === 'number' && (
                    <button
                      type="button"
                      onClick={() => {
                        setLatInput('');
                        setLngInput('');
                        setCoordError(null);
                        updateActiveLocation({ latitude: null, longitude: null });
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                      title="Conserver la zone ou le lieu sans coordonnées GPS ponctuelles"
                    >
                      🧹 Effacer le point GPS
                    </button>
                  )}

                {activeLocation.mapboxId && (
                  <span className="text-[10px] font-mono text-slate-400 ml-auto">
                    ID : {activeLocation.mapboxId} ({activeLocation.provider || 'geocoder'})
                  </span>
                )}
              </div>

              {config.mode === 'extended_zone' &&
                activeLocation.latitude === null &&
                activeLocation.longitude === null && (
                  <p className="text-[11px] text-teal-800 mt-1.5">
                    🌐 Mode <strong>Zone étendue</strong> : aucune coordonnée GPS ponctuelle n’est
                    imposée ni inventée pour ce périmètre territorial.
                  </p>
                )}

              {coordError && (
                <p className="text-xs text-rose-600 font-medium mt-1.5">⚠️ {coordError}</p>
              )}
            </div>
          </div>

          {/* Summary Card matching required WGS84 presentation */}
          {(activeLocation.placeName ||
            activeLocation.formattedAddress ||
            (typeof activeLocation.latitude === 'number' &&
              typeof activeLocation.longitude === 'number')) && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-bold text-slate-900">
                  Lieu #{activeLocIndex + 1} :{' '}
                  {[activeLocation.placeName, activeLocation.city, activeLocation.country]
                    .filter(Boolean)
                    .filter((v, i, a) => a.indexOf(v) === i)
                    .join(', ') || activeLocation.formattedAddress}
                </p>
                {typeof activeLocation.latitude === 'number' &&
                typeof activeLocation.longitude === 'number' ? (
                  <p className="font-mono text-teal-900">
                    Latitude : <strong>{activeLocation.latitude.toFixed(4)}</strong> · Longitude :{' '}
                    <strong>{activeLocation.longitude.toFixed(4)}</strong> (WGS84)
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600">
                    Site enregistré sans coordonnées GPS ponctuelles
                  </p>
                )}
              </div>
              <span className="text-[10px] text-slate-500">
                Style : {activeMapStyle} · Mise à jour :{' '}
                {new Date(activeLocation.updatedAt).toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          )}

          {/* Wide Responsive Interactive Mapbox Map with Pinch/Wheel Zoom, Pan & Multi-Site Clustering */}
          {mapOpen && (
            <StudioInteractiveMap
              location={activeLocation}
              activeLocIndex={activeLocIndex}
              allLocations={safeLocations}
              mode={config.mode}
              mapStyle={activeMapStyle}
              onChangeMapStyle={handleChangeMapStyle}
              mapboxConfig={mapboxConfig}
              fitBoundsTrigger={fitBoundsTrigger}
              onSelectLocationIndex={(idx) => setActiveLocIndex(idx)}
              onSelectCoordinates={(lat, lng) => {
                setLatInput(String(lat));
                setLngInput(String(lng));
                void handleReverseGeocode(lat, lng);
              }}
            />
          )}
        </>
      )}

      {/* Preview & Validation Modal before CSV / GeoJSON Import */}
      {importPreviewBundle && (
        <StudioGeographicImportModal
          initialPreview={importPreviewBundle}
          existingLocations={safeLocations}
          onConfirmImport={handleConfirmImportLocations}
          onCancel={() => setImportPreviewBundle(null)}
        />
      )}

      {/* Hidden input identifier for accessibility / diagnostics */}
      <input
        type="hidden"
        name={`geo_field_${fieldKey}`}
        value={formatGeographicSummaryText(config)}
      />
    </div>
  );
};
