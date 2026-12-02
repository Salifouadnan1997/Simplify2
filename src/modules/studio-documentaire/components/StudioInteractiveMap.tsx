/**
 * Simplify Studio Documentaire — Responsive Interactive Mapbox Territory Map
 *
 * Uses the existing server-side Mapbox Styles v1 tile proxy (`/api/geolocation/mapbox/tiles/:style/:z/:x/:y`)
 * without ever exposing any secret Mapbox token in the browser.
 *
 * Features:
 * - Wide horizontal rectangular responsive viewport (100% available width, generous height on mobile & desktop)
 * - Continuous fractional zoom (2.0 – 18.0) with overscan tile buffer and `max-w-none` tile protection
 * - Desktop: mouse-wheel zoom anchored at cursor, click-and-drag pan, double-click zoom, keyboard-accessible buttons
 * - Mobile: smooth 1-finger panning, true 2-finger pinch-to-zoom anchored at pinch midpoint, double-tap zoom, >=44px touch targets
 * - Draggable primary marker (only when coordinates exist & editing is permitted), clickable secondary/cluster markers + info popover
 * - Real browser geolocation button (only shown when navigator.geolocation exists; never fabricates coordinates)
 * - Progressive tile loading state, automatic retry on transient tile failures, and one-click recovery / OSM fallback
 * - ResizeObserver + window resize + orientationchange support without resetting user view on React re-renders
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  StudioGeographicLocation,
  StudioLocationMode,
  StudioMapboxStyleId,
} from '../types/studioClientTypes';

export interface MapboxStyleOption {
  id: StudioMapboxStyleId;
  mapboxId: string;
  name: string;
  shortName: string;
  icon: string;
  previewBadgeClass: string;
  description: string;
}

export const MAPBOX_STYLE_CATALOG: MapboxStyleOption[] = [
  {
    id: 'streets-v12',
    mapboxId: 'mapbox/streets-v12',
    name: 'Carte standard — Streets',
    shortName: 'Streets',
    icon: '🏙️',
    previewBadgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
    description:
      'Localisation générale, études urbaines, administratives, établissements et travaux universitaires.',
  },
  {
    id: 'outdoors-v12',
    mapboxId: 'mapbox/outdoors-v12',
    name: 'Carte terrain — Outdoors',
    shortName: 'Outdoors',
    icon: '⛰️',
    previewBadgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    description:
      'Études agricoles, environnementales, rurales, territoriales, topographie et relief.',
  },
  {
    id: 'satellite-streets-v12',
    mapboxId: 'mapbox/satellite-streets-v12',
    name: 'Carte satellite — Satellite Streets',
    shortName: 'Satellite',
    icon: '🛰️',
    previewBadgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    description:
      'Études d’implantation, projets de construction, infrastructures, parcelles et analyse visuelle.',
  },
];

export interface MapboxRuntimeConfig {
  mapboxConfigured: boolean;
  mapboxServerTokenConfigured: boolean;
  mapboxPublicTokenConfigured: boolean;
  publicToken: string | null;
  activeMapProvider: string;
  activeGeocodingProvider: 'mapbox_geocoding_v5' | 'nominatim_osm_fallback';
  tileEndpointTemplate: string;
  missingEnvVars: string[];
}

export interface StudioInteractiveMapProps {
  location: StudioGeographicLocation;
  activeLocIndex: number;
  allLocations: StudioGeographicLocation[];
  mode: StudioLocationMode;
  mapStyle: StudioMapboxStyleId;
  onChangeMapStyle: (style: StudioMapboxStyleId) => void;
  mapboxConfig: MapboxRuntimeConfig | null;
  fitBoundsTrigger: number;
  onSelectLocationIndex: (index: number) => void;
  onSelectCoordinates: (lat: number, lng: number) => void;
}

const TILE_SIZE = 256;
const MIN_ZOOM = 2;
const MAX_ZOOM = 18;
const DEFAULT_TERRITORY_CENTER = { lat: 6.3703, lng: 2.3912 }; // West Africa general reference view (never persisted as fake marker)

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(3))));
}

function lngToPixelX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * TILE_SIZE * Math.pow(2, zoom);
}

function latToPixelY(lat: number, zoom: number): number {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    TILE_SIZE *
    Math.pow(2, zoom)
  );
}

function pixelXToLng(px: number, zoom: number): number {
  const worldSize = TILE_SIZE * Math.pow(2, zoom);
  const normX = ((px % worldSize) + worldSize) % worldSize;
  return (normX / worldSize) * 360 - 180;
}

function pixelYToLat(py: number, zoom: number): number {
  const worldSize = TILE_SIZE * Math.pow(2, zoom);
  const clampedY = Math.max(0, Math.min(worldSize, py));
  const n = Math.PI - (2 * Math.PI * clampedY) / worldSize;
  return Number(((180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))).toFixed(6));
}

function hasValidCoordinates(loc: StudioGeographicLocation | null | undefined): boolean {
  return Boolean(
    loc &&
      typeof loc.latitude === 'number' &&
      !Number.isNaN(loc.latitude) &&
      loc.latitude >= -90 &&
      loc.latitude <= 90 &&
      typeof loc.longitude === 'number' &&
      !Number.isNaN(loc.longitude) &&
      loc.longitude >= -180 &&
      loc.longitude <= 180
  );
}

function getPreferredZoomForLocation(loc: StudioGeographicLocation, mode: StudioLocationMode): number {
  if (mode === 'extended_zone' || loc.locationType === 'country') return 6;
  if (loc.locationType === 'region' || loc.locationType === 'district') return 9;
  if (loc.locationType === 'address' || loc.locationType === 'poi') return 15;
  return 13;
}

export function computeBestFitView(
  locations: StudioGeographicLocation[],
  viewportW = 720,
  viewportH = 380
): { center: { lat: number; lng: number }; zoom: number } | null {
  const withCoords = locations.filter(hasValidCoordinates);
  if (withCoords.length === 0) return null;

  if (withCoords.length === 1) {
    const only = withCoords[0];
    return {
      center: { lat: only.latitude!, lng: only.longitude! },
      zoom:
        only.locationType === 'country'
          ? 6
          : only.locationType === 'region' || only.locationType === 'district'
            ? 9
            : only.locationType === 'address' || only.locationType === 'poi'
              ? 15
              : 13,
    };
  }

  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;

  for (const loc of withCoords) {
    if (loc.latitude! < minLat) minLat = loc.latitude!;
    if (loc.latitude! > maxLat) maxLat = loc.latitude!;
    if (loc.longitude! < minLng) minLng = loc.longitude!;
    if (loc.longitude! > maxLng) maxLng = loc.longitude!;
  }

  const centerLat = Number(((minLat + maxLat) / 2).toFixed(6));
  const centerLng = Number(((minLng + maxLng) / 2).toFixed(6));

  let bestZoom = 14;
  for (let z = 14; z >= MIN_ZOOM; z--) {
    const pxWidth = Math.abs(lngToPixelX(maxLng, z) - lngToPixelX(minLng, z));
    const pxHeight = Math.abs(latToPixelY(minLat, z) - latToPixelY(maxLat, z));
    if (pxWidth <= viewportW * 0.72 && pxHeight <= viewportH * 0.68) {
      bestZoom = z;
      break;
    }
  }

  return {
    center: { lat: centerLat, lng: centerLng },
    zoom: bestZoom,
  };
}

interface ActivePointer {
  x: number;
  y: number;
}

export const StudioInteractiveMap: React.FC<StudioInteractiveMapProps> = ({
  location,
  activeLocIndex,
  allLocations,
  mode,
  mapStyle,
  onChangeMapStyle,
  mapboxConfig,
  fitBoundsTrigger,
  onSelectLocationIndex,
  onSelectCoordinates,
}) => {
  const hasExactCoordinates = hasValidCoordinates(location);
  const canEditPointOnMap = mode !== 'extended_zone';

  const [zoom, setZoom] = useState<number>(() => {
    if (hasExactCoordinates) {
      return getPreferredZoomForLocation(location, mode);
    }
    const fitted = computeBestFitView(allLocations, 720, 380);
    return fitted ? fitted.zoom : 5.5;
  });

  const [center, setCenter] = useState<{ lat: number; lng: number }>(() => {
    if (hasExactCoordinates) {
      return { lat: location.latitude!, lng: location.longitude! };
    }
    const fitted = computeBestFitView(allLocations, 720, 380);
    return fitted ? fitted.center : DEFAULT_TERRITORY_CENTER;
  });

  const [viewport, setViewport] = useState<{ w: number; h: number }>({ w: 720, h: 360 });
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [previousStyle, setPreviousStyle] = useState<StudioMapboxStyleId>('streets-v12');
  const [tileFallbackToOsm, setTileFallbackToOsm] = useState(false);
  const [tileReloadNonce, setTileReloadNonce] = useState(0);
  const [tileStatus, setTileStatus] = useState<Record<string, 'loaded' | 'error'>>({});
  const [tileRetries, setTileRetries] = useState<Record<string, number>>({});
  const [networkErrorBanner, setNetworkErrorBanner] = useState<string | null>(null);
  const [selectedPopupIndex, setSelectedPopupIndex] = useState<number | null>(null);
  const [geoLocating, setGeoLocating] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [isExpandedHeight, setIsExpandedHeight] = useState(false);

  // Drag state for primary marker (separate from map center so dragging never loops!)
  const [dragMarkerCoords, setDragMarkerCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [isInteracting, setIsInteracting] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewStateRef = useRef({ center, zoom, viewport });
  viewStateRef.current = { center, zoom, viewport };

  // Track last synced external coordinates so React re-renders never reset user's pan/zoom
  const lastExternalCoordKeyRef = useRef<string>(
    `${location.id}:${location.latitude ?? 'null'}:${location.longitude ?? 'null'}`
  );
  const lastSelfCommittedCoordRef = useRef<string | null>(null);

  // Multi-pointer gesture refs (1-finger pan + 2-finger pinch-to-zoom)
  const activePointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const panOriginRef = useRef<{
    clientX: number;
    clientY: number;
    centerPxX: number;
    centerPxY: number;
    zoom: number;
  } | null>(null);
  const pinchOriginRef = useRef<{
    initialDistance: number;
    initialZoom: number;
    anchorGeoLat: number;
    anchorGeoLng: number;
  } | null>(null);
  const markerDragPointerIdRef = useRef<number | null>(null);
  const markerDragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const didDragMarkerRef = useRef(false);
  const suppressNextMarkerClickRef = useRef(false);
  const didMoveDuringPointerRef = useRef(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const geolocationSupported =
    typeof navigator !== 'undefined' && typeof navigator.geolocation?.getCurrentPosition === 'function';

  // Only recenter when the active location changes or receives genuinely new external coordinates
  useEffect(() => {
    const key = `${location.id}:${location.latitude ?? 'null'}:${location.longitude ?? 'null'}`;
    if (key === lastExternalCoordKeyRef.current) return;
    lastExternalCoordKeyRef.current = key;

    if (hasValidCoordinates(location)) {
      const committedKey = `${location.latitude!.toFixed(5)}:${location.longitude!.toFixed(5)}`;
      if (lastSelfCommittedCoordRef.current === committedKey) {
        lastSelfCommittedCoordRef.current = null;
        return;
      }
      setCenter({ lat: location.latitude!, lng: location.longitude! });
      setZoom((prev) => (prev < 4 ? getPreferredZoomForLocation(location, mode) : prev));
    }
  }, [location, mode]);

  // Triggered explicitly after multi-site imports
  useEffect(() => {
    if (fitBoundsTrigger > 0) {
      const fitted = computeBestFitView(
        allLocations,
        viewStateRef.current.viewport.w,
        viewStateRef.current.viewport.h
      );
      if (fitted) {
        setCenter(fitted.center);
        setZoom(fitted.zoom);
      }
    }
  }, [fitBoundsTrigger, allLocations]);

  // Measure actual container size reliably on mount, resize, layout change, and mobile orientation change
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      if (nextW > 60 && nextH > 60) {
        setViewport((prev) =>
          prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }
        );
      }
    };

    measure();
    const rafId = window.requestAnimationFrame(measure);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [isExpandedHeight]);

  // Reset tile status counters when switching style or reload nonce
  useEffect(() => {
    setTileStatus({});
    setTileRetries({});
    setNetworkErrorBanner(null);
  }, [mapStyle, tileFallbackToOsm, tileReloadNonce]);

  // Smooth zoom around a specific screen coordinate (clientX/clientY or viewport center)
  const zoomAroundScreenPoint = useCallback(
    (nextZoomRaw: number, relX?: number, relY?: number) => {
      const { center: curCenter, zoom: curZoom, viewport: curVp } = viewStateRef.current;
      const nextZoom = clampZoom(nextZoomRaw);
      if (Math.abs(nextZoom - curZoom) < 0.001) return;

      const focusX = typeof relX === 'number' ? relX : curVp.w / 2;
      const focusY = typeof relY === 'number' ? relY : curVp.h / 2;

      const curCenterPxX = lngToPixelX(curCenter.lng, curZoom);
      const curCenterPxY = latToPixelY(curCenter.lat, curZoom);
      const geoLng = pixelXToLng(curCenterPxX - curVp.w / 2 + focusX, curZoom);
      const geoLat = pixelYToLat(curCenterPxY - curVp.h / 2 + focusY, curZoom);

      const newFocusPxX = lngToPixelX(geoLng, nextZoom);
      const newFocusPxY = latToPixelY(geoLat, nextZoom);
      const newCenterPxX = newFocusPxX + (curVp.w / 2 - focusX);
      const newCenterPxY = newFocusPxY + (curVp.h / 2 - focusY);

      setZoom(nextZoom);
      setCenter({
        lat: pixelYToLat(newCenterPxY, nextZoom),
        lng: pixelXToLng(newCenterPxX, nextZoom),
      });
    },
    []
  );

  // Desktop mouse wheel zoom anchored cleanly at the pointer (non-passive listener so page does not jump)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      const delta = e.deltaY < 0 ? 0.55 : -0.55;
      zoomAroundScreenPoint(viewStateRef.current.zoom + delta, relX, relY);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoomAroundScreenPoint]);

  const usingMapboxTiles = Boolean(mapboxConfig?.mapboxConfigured && !tileFallbackToOsm);
  const currentStyleMeta =
    MAPBOX_STYLE_CATALOG.find((s) => s.id === mapStyle) || MAPBOX_STYLE_CATALOG[0];

  // Continuous fractional zoom tile math: render base integer tiles scaled smoothly via CSS transform
  const tileZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));
  const tileScale = Math.pow(2, zoom - tileZ);
  const scaledTilePx = TILE_SIZE * tileScale;

  const centerPxX = lngToPixelX(center.lng, zoom);
  const centerPxY = latToPixelY(center.lat, zoom);
  const topLeftPxX = centerPxX - viewport.w / 2;
  const topLeftPxY = centerPxY - viewport.h / 2;

  const tiles = useMemo(() => {
    const maxTile = Math.pow(2, tileZ);
    const centerTilePxX = lngToPixelX(center.lng, tileZ);
    const centerTilePxY = latToPixelY(center.lat, tileZ);
    const halfTileVpW = viewport.w / (2 * tileScale);
    const halfTileVpH = viewport.h / (2 * tileScale);

    // Add 1-tile overscan buffer on every side so rapid panning/pinching never reveals blank edges
    const startTileX = Math.floor((centerTilePxX - halfTileVpW) / TILE_SIZE) - 1;
    const endTileX = Math.floor((centerTilePxX + halfTileVpW) / TILE_SIZE) + 1;
    const startTileY = Math.floor((centerTilePxY - halfTileVpH) / TILE_SIZE) - 1;
    const endTileY = Math.floor((centerTilePxY + halfTileVpH) / TILE_SIZE) + 1;

    const list: Array<{
      id: string;
      url: string;
      left: number;
      top: number;
      isVisibleInViewport: boolean;
    }> = [];

    for (let tx = startTileX; tx <= endTileX; tx++) {
      for (let ty = startTileY; ty <= endTileY; ty++) {
        if (ty < 0 || ty >= maxTile) continue;
        const wrappedTx = ((tx % maxTile) + maxTile) % maxTile;
        const tileKey = `${usingMapboxTiles ? `mb_${mapStyle}` : 'osm'}_${tileZ}_${wrappedTx}_${ty}_${tileReloadNonce}_x${tx}`;
        const retryAttempt = tileRetries[tileKey] || 0;

        let baseUrl: string;
        if (usingMapboxTiles) {
          if (mapboxConfig?.publicToken && mapboxConfig.publicToken.startsWith('pk.')) {
            baseUrl = `https://api.mapbox.com/styles/v1/mapbox/${mapStyle}/tiles/256/${tileZ}/${wrappedTx}/${ty}?access_token=${encodeURIComponent(
              mapboxConfig.publicToken
            )}`;
          } else {
            baseUrl = `/api/geolocation/mapbox/tiles/${mapStyle}/${tileZ}/${wrappedTx}/${ty}`;
          }
        } else {
          baseUrl = `https://tile.openstreetmap.org/${tileZ}/${wrappedTx}/${ty}.png`;
        }

        const url =
          retryAttempt > 0
            ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}retry=${retryAttempt}`
            : baseUrl;

        const left = (tx * TILE_SIZE - (centerTilePxX - halfTileVpW)) * tileScale;
        const top = (ty * TILE_SIZE - (centerTilePxY - halfTileVpH)) * tileScale;
        const isVisibleInViewport =
          left + scaledTilePx > 0 &&
          left < viewport.w &&
          top + scaledTilePx > 0 &&
          top < viewport.h;

        list.push({
          id: tileKey,
          url,
          left,
          top,
          isVisibleInViewport,
        });
      }
    }
    return list;
  }, [
    tileZ,
    center.lng,
    center.lat,
    viewport.w,
    viewport.h,
    tileScale,
    scaledTilePx,
    usingMapboxTiles,
    mapStyle,
    tileReloadNonce,
    tileRetries,
    mapboxConfig?.publicToken,
  ]);

  const visibleTiles = useMemo(() => tiles.filter((t) => t.isVisibleInViewport), [tiles]);
  const loadedVisibleCount = useMemo(
    () => visibleTiles.filter((t) => tileStatus[t.id] === 'loaded').length,
    [visibleTiles, tileStatus]
  );
  const erroredVisibleCount = useMemo(
    () => visibleTiles.filter((t) => tileStatus[t.id] === 'error').length,
    [visibleTiles, tileStatus]
  );
  const tilesStillLoading =
    visibleTiles.length > 0 && loadedVisibleCount + erroredVisibleCount < visibleTiles.length;
  const allVisibleTilesFailed =
    visibleTiles.length > 0 && erroredVisibleCount === visibleTiles.length;

  const clientPointToLatLng = useCallback((clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    const { center: curCenter, zoom: curZoom, viewport: curVp } = viewStateRef.current;
    const curTopLeftX = lngToPixelX(curCenter.lng, curZoom) - curVp.w / 2;
    const curTopLeftY = latToPixelY(curCenter.lat, curZoom) - curVp.h / 2;
    return {
      lat: Number(pixelYToLat(curTopLeftY + relY, curZoom).toFixed(6)),
      lng: Number(pixelXToLng(curTopLeftX + relX, curZoom).toFixed(6)),
    };
  }, []);

  const commitCoordinates = useCallback(
    (lat: number, lng: number) => {
      if (!canEditPointOnMap) return;
      lastSelfCommittedCoordRef.current = `${lat.toFixed(5)}:${lng.toFixed(5)}`;
      onSelectCoordinates(lat, lng);
    },
    [canEditPointOnMap, onSelectCoordinates]
  );

  // Pointer handlers: unified smooth mouse drag, 1-finger mobile pan, 2-finger pinch-to-zoom, marker drag, double-tap zoom
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (styleMenuOpen) setStyleMenuOpen(false);
    if (markerDragPointerIdRef.current !== null) return;

    const el = containerRef.current;
    if (!el) return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsInteracting(true);

    const pointers = Array.from(activePointersRef.current.values());
    if (pointers.length === 1) {
      didMoveDuringPointerRef.current = false;
      pinchOriginRef.current = null;
      panOriginRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        centerPxX: lngToPixelX(viewStateRef.current.center.lng, viewStateRef.current.zoom),
        centerPxY: latToPixelY(viewStateRef.current.center.lat, viewStateRef.current.zoom),
        zoom: viewStateRef.current.zoom,
      };
    } else if (pointers.length === 2) {
      // Transition cleanly into 2-finger pinch-to-zoom anchored at midpoint
      didMoveDuringPointerRef.current = true;
      panOriginRef.current = null;
      const [p1, p2] = pointers;
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const anchorGeo = clientPointToLatLng(midX, midY);
      if (anchorGeo) {
        pinchOriginRef.current = {
          initialDistance: dist,
          initialZoom: viewStateRef.current.zoom,
          anchorGeoLat: anchorGeo.lat,
          anchorGeoLng: anchorGeo.lng,
        };
      }
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // 1) Active primary marker drag (moves marker smoothly without moving map)
    if (markerDragPointerIdRef.current === e.pointerId) {
      if (
        markerDragOriginRef.current &&
        !didDragMarkerRef.current &&
        Math.hypot(
          e.clientX - markerDragOriginRef.current.x,
          e.clientY - markerDragOriginRef.current.y
        ) > 5
      ) {
        didDragMarkerRef.current = true;
      }
      if (didDragMarkerRef.current) {
        const pt = clientPointToLatLng(e.clientX, e.clientY);
        if (pt) {
          setDragMarkerCoords(pt);
        }
      }
      return;
    }

    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pointers = Array.from(activePointersRef.current.values());

    // 2) Two-finger pinch-to-zoom + pan simultaneously
    if (pointers.length >= 2 && pinchOriginRef.current) {
      const [p1, p2] = pointers;
      const curDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const ratio = curDist / pinchOriginRef.current.initialDistance;
      const nextZoom = clampZoom(pinchOriginRef.current.initialZoom + Math.log2(ratio));

      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const midRelX = (p1.x + p2.x) / 2 - rect.left;
      const midRelY = (p1.y + p2.y) / 2 - rect.top;

      const anchorPxX = lngToPixelX(pinchOriginRef.current.anchorGeoLng, nextZoom);
      const anchorPxY = latToPixelY(pinchOriginRef.current.anchorGeoLat, nextZoom);
      const newCenterPxX = anchorPxX + (viewStateRef.current.viewport.w / 2 - midRelX);
      const newCenterPxY = anchorPxY + (viewStateRef.current.viewport.h / 2 - midRelY);

      setZoom(nextZoom);
      setCenter({
        lat: pixelYToLat(newCenterPxY, nextZoom),
        lng: pixelXToLng(newCenterPxX, nextZoom),
      });
      return;
    }

    // 3) Single-pointer map pan
    if (pointers.length === 1 && panOriginRef.current) {
      const dx = e.clientX - panOriginRef.current.clientX;
      const dy = e.clientY - panOriginRef.current.clientY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        didMoveDuringPointerRef.current = true;
      }
      if (didMoveDuringPointerRef.current) {
        const nextLat = pixelYToLat(
          panOriginRef.current.centerPxY - dy,
          panOriginRef.current.zoom
        );
        const nextLng = pixelXToLng(
          panOriginRef.current.centerPxX - dx,
          panOriginRef.current.zoom
        );
        setCenter({ lat: nextLat, lng: nextLng });
      }
    }
  };

  const handleViewportPointerEnd = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const el = containerRef.current;
    if (el && el.hasPointerCapture?.(e.pointerId)) {
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    // Commit primary marker drag (only if actually dragged > 5px; simple tap opens details)
    if (markerDragPointerIdRef.current === e.pointerId) {
      const wasDragged = didDragMarkerRef.current;
      markerDragPointerIdRef.current = null;
      markerDragOriginRef.current = null;
      didDragMarkerRef.current = false;
      const finalPt =
        !cancelled && wasDragged ? clientPointToLatLng(e.clientX, e.clientY) || dragMarkerCoords : null;
      setDragMarkerCoords(null);
      setIsInteracting(false);
      if (wasDragged) {
        suppressNextMarkerClickRef.current = true;
        window.setTimeout(() => {
          suppressNextMarkerClickRef.current = false;
        }, 120);
      }
      if (finalPt) {
        commitCoordinates(finalPt.lat, finalPt.lng);
      }
      return;
    }

    activePointersRef.current.delete(e.pointerId);
    const remaining = Array.from(activePointersRef.current.values());

    if (remaining.length === 1) {
      // Smoothly downgrade from 2-finger pinch to 1-finger pan
      pinchOriginRef.current = null;
      panOriginRef.current = {
        clientX: remaining[0].x,
        clientY: remaining[0].y,
        centerPxX: lngToPixelX(viewStateRef.current.center.lng, viewStateRef.current.zoom),
        centerPxY: latToPixelY(viewStateRef.current.center.lat, viewStateRef.current.zoom),
        zoom: viewStateRef.current.zoom,
      };
      return;
    }

    if (remaining.length === 0) {
      const wasTap = !cancelled && !didMoveDuringPointerRef.current && panOriginRef.current !== null;
      panOriginRef.current = null;
      pinchOriginRef.current = null;
      setIsInteracting(false);

      if (wasTap) {
        const now = Date.now();
        const prevTap = lastTapRef.current;
        if (
          prevTap &&
          now - prevTap.time < 300 &&
          Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 32
        ) {
          // Double-tap / double-click -> smooth zoom in
          lastTapRef.current = null;
          const rect = el?.getBoundingClientRect();
          if (rect) {
            zoomAroundScreenPoint(
              viewStateRef.current.zoom + 1,
              e.clientX - rect.left,
              e.clientY - rect.top
            );
          }
          return;
        }
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };

        // Dismiss open marker info card on empty map click, or place/adjust point when permitted
        if (selectedPopupIndex !== null) {
          setSelectedPopupIndex(null);
        } else if (canEditPointOnMap) {
          const pt = clientPointToLatLng(e.clientX, e.clientY);
          if (pt) {
            commitCoordinates(pt.lat, pt.lng);
          }
        }
      }
    }
  };

  // Secondary / cluster markers
  const clusteredSecondaryMarkers = useMemo(() => {
    const secondaries: Array<{
      loc: StudioGeographicLocation;
      index: number;
      px: number;
      py: number;
    }> = [];

    allLocations.forEach((l, idx) => {
      if (l.id === location.id) return;
      if (!hasValidCoordinates(l)) return;
      const ox = lngToPixelX(l.longitude!, zoom) - topLeftPxX;
      const oy = latToPixelY(l.latitude!, zoom) - topLeftPxY;
      if (ox < -48 || oy < -48 || ox > viewport.w + 48 || oy > viewport.h + 48) return;
      secondaries.push({ loc: l, index: idx, px: ox, py: oy });
    });

    if (secondaries.length <= 25) {
      return secondaries.map((s) => ({
        key: s.loc.id,
        isCluster: false as const,
        count: 1,
        px: s.px,
        py: s.py,
        primaryIndex: s.index,
        primaryLoc: s.loc,
      }));
    }

    const CELL = 48;
    const buckets = new Map<
      string,
      Array<{ loc: StudioGeographicLocation; index: number; px: number; py: number }>
    >();
    for (const s of secondaries) {
      const k = `${Math.floor(s.px / CELL)}_${Math.floor(s.py / CELL)}`;
      const arr = buckets.get(k) || [];
      arr.push(s);
      buckets.set(k, arr);
    }

    return Array.from(buckets.entries()).map(([k, group]) => ({
      key: `cluster_${k}_${group[0].loc.id}`,
      isCluster: group.length > 1,
      count: group.length,
      px: Math.round(group.reduce((acc, it) => acc + it.px, 0) / group.length),
      py: Math.round(group.reduce((acc, it) => acc + it.py, 0) / group.length),
      primaryIndex: group[0].index,
      primaryLoc: group[0].loc,
    }));
  }, [allLocations, location.id, zoom, topLeftPxX, topLeftPxY, viewport.w, viewport.h]);

  const effectivePrimaryLat = dragMarkerCoords?.lat ?? (hasExactCoordinates ? location.latitude! : null);
  const effectivePrimaryLng = dragMarkerCoords?.lng ?? (hasExactCoordinates ? location.longitude! : null);
  const showPrimaryMarker = effectivePrimaryLat !== null && effectivePrimaryLng !== null;

  const markerLeft = showPrimaryMarker ? lngToPixelX(effectivePrimaryLng!, zoom) - topLeftPxX : 0;
  const markerTop = showPrimaryMarker ? latToPixelY(effectivePrimaryLat!, zoom) - topLeftPxY : 0;

  const sitesWithCoordsCount = useMemo(
    () => allLocations.filter(hasValidCoordinates).length,
    [allLocations]
  );

  const handleResetView = () => {
    setGeoNotice(null);
    const fitted = computeBestFitView(allLocations, viewport.w, viewport.h);
    if (fitted) {
      setCenter(fitted.center);
      setZoom(fitted.zoom);
    } else {
      setCenter(DEFAULT_TERRITORY_CENTER);
      setZoom(5.5);
    }
  };

  const handleSelectStyleOption = (nextStyle: StudioMapboxStyleId) => {
    setStyleMenuOpen(false);
    if (nextStyle === mapStyle) return;
    setPreviousStyle(mapStyle);
    setNetworkErrorBanner(null);
    setTileFallbackToOsm(false);
    onChangeMapStyle(nextStyle);
  };

  const handleGeolocateUser = () => {
    if (!geolocationSupported || geoLocating) return;
    setGeoLocating(true);
    setGeoNotice(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (Number.isNaN(lat) || Number.isNaN(lng)) {
          setGeoNotice('Position GPS reçue invalide.');
          return;
        }
        setCenter({ lat, lng });
        setZoom((z) => Math.max(z, 14));
        if (canEditPointOnMap) {
          commitCoordinates(lat, lng);
        }
      },
      (err) => {
        setGeoLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoNotice('Autorisation de géolocalisation refusée par le navigateur.');
        } else if (err.code === err.TIMEOUT) {
          setGeoNotice('Délai dépassé pour la géolocalisation.');
        } else {
          setGeoNotice('Position géographique indisponible sur cet appareil.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const popupLocation =
    selectedPopupIndex !== null ? allLocations[selectedPopupIndex] || null : null;

  return (
    <div
      data-studio-map-root="true"
      className="w-full rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-xs"
    >
      {/* Clean Compact Top Header Bar — Never clips or overflows on narrow mobile screens */}
      <div className="bg-slate-900 text-white px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm shrink-0">{currentStyleMeta.icon}</span>
            <p className="text-xs sm:text-sm font-semibold truncate">
              {location.placeName ||
                location.formattedAddress ||
                (mode === 'extended_zone'
                  ? 'Carte territoriale — Zone étendue'
                  : 'Carte interactive du terrain d’étude')}
            </p>
          </div>
          <p className="text-[11px] text-slate-300 truncate mt-0.5 tabular-nums">
            {usingMapboxTiles
              ? `Mapbox ${currentStyleMeta.shortName}`
              : 'OpenStreetMap (secours)'}{' '}
            · Zoom {zoom.toFixed(1)}
            {sitesWithCoordsCount > 1 ? ` · ${sitesWithCoordsCount} sites` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {sitesWithCoordsCount > 1 && (
            <button
              type="button"
              onClick={handleResetView}
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-xs font-semibold whitespace-nowrap transition"
              title="Afficher tous les sites du projet"
            >
              🗺️ {sitesWithCoordsCount} sites
            </button>
          )}

          {/* Style Switcher */}
          <div className="relative">
            <button
              type="button"
              data-map-style-toggle="true"
              onClick={() => setStyleMenuOpen((v) => !v)}
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition"
              title="Changer le style cartographique Mapbox"
            >
              <span>🎨</span>
              <span className="hidden xs:inline sm:inline">{currentStyleMeta.shortName}</span>
              <span>▾</span>
            </button>

            {styleMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-72 sm:w-88 max-w-[calc(100vw-2rem)] rounded-xl bg-white text-slate-900 shadow-2xl border border-slate-200 p-2 z-50 space-y-1.5">
                <div className="px-2 py-1 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    Fond cartographique Mapbox
                  </span>
                  <button
                    type="button"
                    onClick={() => setStyleMenuOpen(false)}
                    className="w-7 h-7 rounded-md text-slate-500 hover:bg-slate-100 flex items-center justify-center text-xs"
                    aria-label="Fermer le menu des styles"
                  >
                    ✕
                  </button>
                </div>

                {MAPBOX_STYLE_CATALOG.map((st) => {
                  const isSelected = st.id === mapStyle;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleSelectStyleOption(st.id)}
                      className={`w-full text-left rounded-lg p-2.5 transition flex items-start gap-2.5 border ${
                        isSelected
                          ? 'bg-teal-50/90 border-teal-600 ring-1 ring-teal-600'
                          : 'bg-white hover:bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-lg border flex flex-col items-center justify-center shrink-0 ${st.previewBadgeClass}`}
                      >
                        <span className="text-base leading-none">{st.icon}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-slate-900">{st.name}</span>
                          {isSelected && (
                            <span className="text-[11px] font-bold text-teal-700">✓ Actif</span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                          {st.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Network / Style Error Recovery Bar */}
      {(networkErrorBanner || allVisibleTilesFailed) && (
        <div
          data-map-error-banner="true"
          className="bg-rose-50 border-b border-rose-200 px-3 py-2 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            ⚠️{' '}
            {networkErrorBanner ||
              'Impossible de charger les tuiles cartographiques. Vérifiez votre connexion réseau.'}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-map-retry-tiles="true"
              onClick={() => {
                setNetworkErrorBanner(null);
                setTileReloadNonce((n) => n + 1);
              }}
              className="px-2.5 py-1 rounded-lg bg-rose-700 text-white font-semibold hover:bg-rose-800 transition"
            >
              🔄 Réessayer
            </button>
            {usingMapboxTiles && previousStyle !== mapStyle && (
              <button
                type="button"
                onClick={() => {
                  setNetworkErrorBanner(null);
                  setTileFallbackToOsm(false);
                  onChangeMapStyle(previousStyle);
                }}
                className="px-2.5 py-1 rounded-lg border border-rose-300 bg-white text-rose-800 font-semibold hover:bg-rose-100 transition"
              >
                ↩ Style précédent
              </button>
            )}
          </div>
        </div>
      )}

      {/* Geolocation feedback notice */}
      {geoNotice && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 text-xs text-amber-900 flex items-center justify-between gap-2">
          <span>ℹ️ {geoNotice}</span>
          <button
            type="button"
            onClick={() => setGeoNotice(null)}
            className="text-amber-800 font-semibold hover:underline"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Main Wide Horizontal Rectangular Map Viewport */}
      <div
        ref={containerRef}
        data-studio-map-viewport="true"
        data-map-zoom={zoom.toFixed(2)}
        data-map-center={`${center.lat.toFixed(5)},${center.lng.toFixed(5)}`}
        data-tiles-loaded={String(loadedVisibleCount)}
        data-tiles-total={String(visibleTiles.length)}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={(e) => handleViewportPointerEnd(e, false)}
        onPointerCancel={(e) => handleViewportPointerEnd(e, true)}
        className={`relative w-full ${
          isExpandedHeight
            ? 'h-[460px] sm:h-[540px] lg:h-[600px]'
            : 'h-[300px] sm:h-[380px] lg:h-[440px]'
        } select-none overflow-hidden bg-slate-200/90 touch-none ${
          isInteracting ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* Map Tiles Layer — max-w-none prevents Tailwind Preflight from shrinking 256px tiles on mobile! */}
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          {tiles.map((t) => {
            const state = tileStatus[t.id];
            return (
              <img
                key={t.id}
                src={t.url}
                alt=""
                draggable={false}
                decoding="async"
                referrerPolicy="no-referrer"
                onLoad={() => {
                  setTileStatus((prev) => (prev[t.id] === 'loaded' ? prev : { ...prev, [t.id]: 'loaded' }));
                  setNetworkErrorBanner((prev) => (prev ? null : prev));
                }}
                onError={() => {
                  const currentAttempt = tileRetries[t.id] || 0;
                  if (currentAttempt < 2) {
                    window.setTimeout(() => {
                      setTileRetries((prev) => ({
                        ...prev,
                        [t.id]: (prev[t.id] || 0) + 1,
                      }));
                    }, 450 * (currentAttempt + 1));
                  } else {
                    setTileStatus((prev) => ({ ...prev, [t.id]: 'error' }));
                    setNetworkErrorBanner(
                      usingMapboxTiles
                        ? `Certaines tuiles Mapbox (${currentStyleMeta.shortName}) n’ont pas pu être chargées.`
                        : 'Certaines tuiles cartographiques n’ont pas pu être chargées.'
                    );
                  }
                }}
                style={{
                  position: 'absolute',
                  left: `${t.left}px`,
                  top: `${t.top}px`,
                  width: `${scaledTilePx + 0.6}px`,
                  height: `${scaledTilePx + 0.6}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                  opacity: state === 'loaded' ? 1 : 0,
                }}
                className="pointer-events-none select-none transition-opacity duration-150"
              />
            );
          })}
        </div>

        {/* Progressive Loading Indicator — honest feedback until tiles actually finish loading */}
        {tilesStillLoading && (
          <div
            data-map-loading="true"
            className="absolute top-3 left-3 z-20 pointer-events-none rounded-lg bg-slate-900/80 text-white px-2.5 py-1 text-[11px] font-medium backdrop-blur-xs shadow-sm"
          >
            ⏳ Chargement de la carte ({loadedVisibleCount}/{visibleTiles.length})...
          </div>
        )}

        {/* Non-intrusive indicator when no punctual marker exists (e.g. extended zone or undetermined coords) */}
        {!showPrimaryMarker && !tilesStillLoading && (
          <div className="absolute top-3 left-3 z-20 pointer-events-none max-w-[70%] rounded-lg bg-white/95 border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-700 shadow-xs">
            {mode === 'extended_zone'
              ? '🌐 Zone étendue sans point GPS unique'
              : '📍 Aucun marqueur placé — touchez la carte pour fixer un point'}
          </div>
        )}

        {/* Secondary / Clustered Markers */}
        {clusteredSecondaryMarkers.map((item) => (
          <button
            key={item.key}
            type="button"
            data-map-marker="secondary"
            style={{ left: `${item.px}px`, top: `${item.py}px` }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (item.isCluster) {
                setCenter({
                  lat: item.primaryLoc.latitude!,
                  lng: item.primaryLoc.longitude!,
                });
                setZoom((z) => clampZoom(z + 2));
              } else {
                onSelectLocationIndex(item.primaryIndex);
                setSelectedPopupIndex(item.primaryIndex);
              }
            }}
            className="absolute -translate-x-1/2 -translate-y-full z-20 min-w-[36px] min-h-[36px] flex flex-col items-center justify-end cursor-pointer group focus:outline-none"
            title={
              item.isCluster
                ? `Groupe de ${item.count} sites — cliquez pour zoomer`
                : `Site #${item.primaryIndex + 1} : ${item.primaryLoc.placeName || item.primaryLoc.city || 'Lieu'}`
            }
          >
            {item.isCluster ? (
              <span className="px-2.5 py-1 rounded-full bg-slate-900 text-white text-xs font-bold shadow-md border-2 border-white">
                📍 {item.count}
              </span>
            ) : (
              <>
                <span className="px-2 py-0.5 rounded-md bg-slate-900/90 group-hover:bg-teal-700 text-white text-[11px] font-semibold shadow-sm whitespace-nowrap max-w-[160px] truncate">
                  #{item.primaryIndex + 1} {item.primaryLoc.placeName || item.primaryLoc.city || 'Site'}
                </span>
                <span className="text-xl leading-none drop-shadow">📌</span>
              </>
            )}
          </button>
        ))}

        {/* Primary Draggable Marker — ONLY rendered when genuine WGS84 coordinates exist */}
        {showPrimaryMarker && (
          <div
            data-map-marker="primary"
            style={{ left: `${markerLeft}px`, top: `${markerTop}px` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (!canEditPointOnMap) {
                setSelectedPopupIndex(activeLocIndex);
                return;
              }
              const el = containerRef.current;
              if (el) {
                try {
                  el.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }
              markerDragPointerIdRef.current = e.pointerId;
              markerDragOriginRef.current = { x: e.clientX, y: e.clientY };
              didDragMarkerRef.current = false;
              setIsInteracting(true);
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (suppressNextMarkerClickRef.current) return;
              setSelectedPopupIndex((prev) => (prev === activeLocIndex ? null : activeLocIndex));
            }}
            className={`absolute -translate-x-1/2 -translate-y-full z-30 flex flex-col items-center ${
              canEditPointOnMap ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
            }`}
            title={
              canEditPointOnMap
                ? 'Cliquez pour voir les détails ou glissez pour ajuster la position'
                : 'Cliquez pour voir les détails du lieu'
            }
          >
            <div className="px-2 py-0.5 rounded-md bg-teal-800 text-white text-[11px] font-semibold shadow-md whitespace-nowrap max-w-[200px] truncate border border-white/80">
              #{activeLocIndex + 1} {location.placeName || 'Site sélectionné'}
            </div>
            <span className="text-2xl leading-none drop-shadow-md">📍</span>
          </div>
        )}

        {/* Compact Dismissible Marker Info Popover */}
        {popupLocation && (
          <div
            data-map-popup="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-9 left-3 z-30 w-64 max-w-[calc(100%-4.5rem)] rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-lg p-3 text-xs text-slate-800"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold text-slate-900 leading-snug">
                📍 #{(selectedPopupIndex ?? 0) + 1}{' '}
                {popupLocation.placeName || popupLocation.city || 'Site sélectionné'}
              </p>
              <button
                type="button"
                onClick={() => setSelectedPopupIndex(null)}
                className="text-slate-400 hover:text-slate-700 text-xs font-bold shrink-0 px-1"
                aria-label="Fermer les détails du lieu"
              >
                ✕
              </button>
            </div>
            {popupLocation.formattedAddress && (
              <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                {popupLocation.formattedAddress}
              </p>
            )}
            {hasValidCoordinates(popupLocation) ? (
              <p className="mt-1.5 font-mono text-[11px] text-teal-800 tabular-nums">
                WGS84 : {popupLocation.latitude!.toFixed(5)}, {popupLocation.longitude!.toFixed(5)}
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-slate-500">Sans coordonnées ponctuelles</p>
            )}
          </div>
        )}

        {/* Right-Side Ergonomic Map Controls (40–44px touch targets, unobtrusive) */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-3 right-3 z-30 flex flex-col gap-1.5"
        >
          <div className="flex flex-col rounded-xl bg-white/95 backdrop-blur-xs border border-slate-300 shadow-md overflow-hidden divide-y divide-slate-200">
            <button
              type="button"
              data-map-zoom-in="true"
              onClick={() => zoomAroundScreenPoint(viewStateRef.current.zoom + 1)}
              disabled={zoom >= MAX_ZOOM}
              className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-lg font-bold text-slate-800 hover:bg-slate-100 active:bg-slate-200 disabled:opacity-40 transition"
              title="Zoomer"
              aria-label="Zoomer"
            >
              +
            </button>
            <button
              type="button"
              data-map-zoom-out="true"
              onClick={() => zoomAroundScreenPoint(viewStateRef.current.zoom - 1)}
              disabled={zoom <= MIN_ZOOM}
              className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-lg font-bold text-slate-800 hover:bg-slate-100 active:bg-slate-200 disabled:opacity-40 transition"
              title="Dézoomer"
              aria-label="Dézoomer"
            >
              −
            </button>
          </div>

          <button
            type="button"
            data-map-reset="true"
            onClick={handleResetView}
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-white/95 backdrop-blur-xs border border-slate-300 shadow-md flex items-center justify-center text-base hover:bg-slate-100 active:bg-slate-200 transition"
            title="Recentrer / Réinitialiser la vue"
            aria-label="Recentrer ou réinitialiser la vue"
          >
            🎯
          </button>

          {geolocationSupported && (
            <button
              type="button"
              data-map-geolocate="true"
              onClick={handleGeolocateUser}
              disabled={geoLocating}
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-white/95 backdrop-blur-xs border border-slate-300 shadow-md flex items-center justify-center text-base hover:bg-slate-100 active:bg-slate-200 disabled:opacity-50 transition"
              title="Centrer sur ma position actuelle"
              aria-label="Centrer sur ma position actuelle"
            >
              {geoLocating ? '⏳' : '🧭'}
            </button>
          )}

          <button
            type="button"
            data-map-expand="true"
            onClick={() => setIsExpandedHeight((v) => !v)}
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-white/95 backdrop-blur-xs border border-slate-300 shadow-md flex items-center justify-center text-sm font-bold text-slate-700 hover:bg-slate-100 active:bg-slate-200 transition"
            title={isExpandedHeight ? 'Réduire la hauteur de la carte' : 'Agrandir la carte'}
            aria-label={isExpandedHeight ? 'Réduire la hauteur de la carte' : 'Agrandir la carte'}
          >
            {isExpandedHeight ? '🗗' : '⛶'}
          </button>
        </div>

        {/* Mandatory Minimal Mapbox / OpenStreetMap Attribution (bottom-left, never obscures map) */}
        <div
          data-map-attribution="true"
          className="absolute bottom-1.5 left-2 z-20 pointer-events-none rounded bg-white/85 px-2 py-0.5 text-[10px] font-medium text-slate-700 shadow-2xs"
        >
          {usingMapboxTiles ? '© Mapbox · © OpenStreetMap' : '© OpenStreetMap contributors'}
        </div>
      </div>

      {/* Clean Footer Strip OUTSIDE the map canvas — 100% of the map stays unobstructed */}
      <div className="bg-slate-50 border-t border-slate-200 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span>
          {canEditPointOnMap
            ? '👆 Glissez pour explorer · Pincez (2 doigts) ou utilisez +/− pour zoomer · Touchez ou glissez 📍 pour ajuster.'
            : '👆 Glissez pour explorer · Pincez (2 doigts) ou utilisez +/− pour zoomer sur la zone.'}
        </span>
        <span className="font-mono text-[11px] text-slate-700 tabular-nums shrink-0">
          {showPrimaryMarker
            ? `WGS84 : ${effectivePrimaryLat!.toFixed(5)}, ${effectivePrimaryLng!.toFixed(5)}`
            : 'WGS84 : Non défini'}
        </span>
      </div>
    </div>
  );
};
