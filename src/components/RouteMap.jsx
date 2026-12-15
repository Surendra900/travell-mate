import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Map,
  MapPinOff,
  Navigation,
  WifiOff,
  Maximize2,
  GitCommit,
  TrainFront,
  Plane,
  BusFront,
  Layers
} from 'lucide-react';
import { resolveMapEndpoints } from '../utils/routeMapResolver';
import { getTransitHubGuide, transitHubDirectory } from '../data/transitHubData';
export { resolveMapEndpoints, getTransitHubGuide, transitHubDirectory };

const segmentColors = {
  Train: '#22d3ee', // Cyan
  Flight: '#f97316', // Orange
  Bus: '#a3e635' // Lime
};

import { escapeHtml } from '../utils/sanitize.js';
export { escapeHtml };

export default function RouteMap({ plan = {} }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [tileError, setTileError] = useState(false);
  const [selectedJunctionInfo, setSelectedJunctionInfo] = useState(null);

  const route = useMemo(() => resolveMapEndpoints(plan), [plan.from, plan.to, plan.routeCombo, plan.transportMode]);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      setTileError(false);
    };
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    setTileError(false);
  }, [plan.from, plan.to, plan.routeCombo]);

  useEffect(() => {
    if (!online || tileError || !route || !mapContainerRef.current) return undefined;

    // Destroy prior map instance if exists
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false
    }).setView([22.5, 78.9], 5);

    mapInstanceRef.current = map;

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
    }).addTo(map);

    let loadedTiles = 0;
    let failedTiles = 0;
    tileLayer.on('tileloadstart', (ev) => {
      if (ev?.tile) ev.tile.alt = '';
    });
    tileLayer.on('tileload', () => {
      loadedTiles += 1;
    });
    tileLayer.on('tileerror', () => {
      failedTiles += 1;
      if (loadedTiles === 0 && failedTiles >= 1) {
        try { map.removeLayer(tileLayer); } catch {}
        setTileError(true);
      }
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    const latLngs = route.points.map(([lat, lng]) => L.latLng(lat, lng));

    // Markers
    route.points.forEach(([lat, lng], index) => {
      const isStart = index === 0;
      const isEnd = index === route.points.length - 1;
      const isJunction = !isStart && !isEnd;

      const place = route.places[index];
      const markerColor = isStart ? '#22d3ee' : isEnd ? '#10b981' : '#f59e0b';
      const markerRadius = isJunction ? 10 : 8;

      const marker = L.circleMarker([lat, lng], {
        radius: markerRadius,
        color: '#ffffff',
        weight: 2.5,
        fillColor: markerColor,
        fillOpacity: 1
      });

      const popupContent = document.createElement('div');
      popupContent.className = 'text-xs text-slate-900 font-sans p-1 max-w-[200px]';
      popupContent.innerHTML = `
        <div style="font-weight: 800; font-size: 13px; color: #0f172a; margin-bottom: 2px;">
          ${escapeHtml(route.labels[index])}
        </div>
        <div style="font-size: 11px; color: #475569; margin-bottom: 4px;">
          ${escapeHtml(place?.station || place?.city || 'Transit Node')}
        </div>
        ${
          isJunction && route.junctionHub
            ? `
          <div style="background: #fef3c7; border: 1px solid #fde68a; border-radius: 6px; padding: 4px 6px; font-size: 10px; color: #92400e; margin-top: 4px;">
            <b>Transfer Hub Tip:</b> ${escapeHtml(route.junctionHub.trainTransferTip || 'Direct platform ramp access.')}
          </div>
          <div style="font-size: 10px; color: #64748b; margin-top: 4px;">
            Bus terminal: ${escapeHtml(route.junctionHub.busTerminalDistanceKm || '2')} km (Auto: ${escapeHtml(route.junctionHub.busAutoFare || '₹50-₹80')})
          </div>
        `
            : ''
        }
      `;

      marker.bindPopup(popupContent);
      marker.bindTooltip(escapeHtml(route.labels[index]), {
        permanent: false,
        direction: 'top',
        className: 'rounded px-2 py-0.5 text-xs font-bold'
      });

      if (isJunction) {
        marker.on('click', () => {
          setSelectedJunctionInfo(route.junctionHub);
        });
      }

      marker.addTo(layer);
    });

    // Draw route polylines
    route.combo.sequence.forEach((mode, index) => {
      if (index >= latLngs.length - 1) return;
      const fromPoint = latLngs[index];
      const toPoint = latLngs[index + 1];

      L.polyline([fromPoint, toPoint], {
        color: segmentColors[mode] || '#22d3ee',
        weight: 4.5,
        opacity: 0.9,
        dashArray: mode === 'Flight' ? '8 8' : mode === 'Bus' ? '4 6' : undefined
      }).addTo(layer);
    });

    // Fit map bounds
    map.fitBounds(L.latLngBounds(latLngs).pad(0.35), { animate: false });

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [online, tileError, route]);

  function handleZoomFit() {
    if (!mapInstanceRef.current || !route) return;
    const latLngs = route.points.map(([lat, lng]) => L.latLng(lat, lng));
    mapInstanceRef.current.fitBounds(L.latLngBounds(latLngs).pad(0.35));
  }

  function handleFocusJunction() {
    if (!mapInstanceRef.current || !route || route.points.length < 3) return;
    const junctionPoint = route.points[1];
    mapInstanceRef.current.setView([junctionPoint[0], junctionPoint[1]], 9, { animate: true });
    if (route.junctionHub) {
      setSelectedJunctionInfo(route.junctionHub);
    }
  }

  return (
    <section
      className="rounded-lg border border-gray-200 bg-white p-5 shadow-xs transition-all sm:p-6 text-gray-900"
      data-testid="interactive-route-map"
      aria-label="Interactive Route Map"
    >
      {/* Header */}
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#15803D]">
              Interactive Route Map
            </span>
            <span className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-[10px] text-gray-600">
              Leaflet &middot; OpenStreetMap
            </span>
          </div>
          <h3 className="text-xl font-black text-gray-900 sm:text-2xl">
            {route?.unavailableReason
              ? route.unavailableReason
              : (route ? `${route.labels[0]} to ${route.labels.at(-1)}` : 'India Transit Corridor Visualizer')}
          </h3>
        </div>

        {/* View Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="map-zoom-fit"
            onClick={handleZoomFit}
            className="flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50 shadow-xs"
            title="Zoom to Fit Full Route"
          >
            <Maximize2 size={13} />
            <span>Fit Route</span>
          </button>
          {route?.points.length > 2 && (
            <button
              type="button"
              data-testid="map-focus-junction"
              onClick={handleFocusJunction}
              className="flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 shadow-xs"
              title="Focus on Intermediate Junction"
            >
              <GitCommit size={13} />
              <span>Junction Focus</span>
            </button>
          )}
        </div>
      </div>

      {/* Map Canvas / Offline state */}
      {!route ? (
        <div className="grid h-[280px] place-items-center rounded-lg border border-gray-200 bg-gray-50 p-6 text-center text-gray-600">
          <div>
            <MapPinOff className="mx-auto mb-3 h-8 w-8 text-gray-400" />
            <b className="text-base text-gray-800">Select two supported transit cities to view route map.</b>
            <p className="mt-1 text-xs text-gray-500">
              TravelMate renders verified transit lines across Indian rail, air, and road trunk networks.
            </p>
          </div>
        </div>
      ) : online && !tileError ? (
        <div className="relative">
          <div
            ref={mapContainerRef}
            style={{ touchAction: 'pan-y' }}
            className="h-[340px] w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-100 shadow-inner"
            aria-label="Interactive Leaflet route map"
            data-testid="leaflet-map-canvas"
          />

          {/* Quick Legend Overlay */}
          <div className="absolute bottom-3 left-3 z-[400] max-w-[calc(100%-24px)] flex flex-wrap gap-1.5 rounded-lg border border-gray-200 bg-white/95 p-2 shadow-xs backdrop-blur-xs">
            <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-600" /> Train Line
            </span>
            <span className="flex items-center gap-1 text-[11px] font-bold text-orange-600">
              <span className="h-2 w-2 rounded-full bg-orange-500" /> Flight Path
            </span>
            <span className="flex items-center gap-1 text-[11px] font-bold text-sky-700">
              <span className="h-2 w-2 rounded-full bg-sky-600" /> Bus / Highway
            </span>
            <span className="flex items-center gap-1 text-[11px] font-bold text-amber-700">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> Junction Transfer
            </span>
          </div>
        </div>
      ) : (
        <div className="grid h-[280px] place-items-center rounded-lg border border-gray-200 bg-gray-50 p-6 text-center text-gray-600">
          <div>
            <WifiOff className="mx-auto mb-3 h-8 w-8 text-gray-400" />
            <b className="text-base text-gray-800">Map tiles require network access.</b>
            <p className="mt-1 text-xs text-gray-500">
              Your offline itinerary snapshot and timetable remain accessible without signal.
            </p>
          </div>
        </div>
      )}

      {/* Junction Guidance Highlight Card if present */}
      {route?.junctionHub && (
        <div
          data-testid="map-junction-card"
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-amber-950 shadow-xs"
        >
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-amber-100 border border-amber-200 px-2 py-0.5 text-xs font-bold text-amber-900">
                TRANSIT HUB
              </span>
              <h4 className="font-extrabold text-gray-900 text-sm sm:text-base">
                {route.junctionHub.stationName || `${route.junctionCity} Junction`}
              </h4>
            </div>
            <span className="text-xs text-amber-800 font-semibold">
              Safety Score: {route.junctionHub.safetyScore || 98}/100 &middot; {route.junctionHub.platforms || 8} Platforms
            </span>
          </div>
          <p className="mt-2 text-xs text-amber-900 leading-relaxed">
            {route.junctionHub.trainTransferTip}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-gray-700">
            <span className="rounded-md border border-gray-200 bg-white px-2 py-1">
              Terminal: {route.junctionHub.busTerminalName} ({route.junctionHub.busTerminalDistanceKm} km)
            </span>
            <span className="rounded-md border border-gray-200 bg-white px-2 py-1">
              Auto Fare: {route.junctionHub.busAutoFare}
            </span>
            <span className="rounded-md border border-gray-200 bg-white px-2 py-1">
              Airport: {route.junctionHub.airportDistanceKm} km ({route.junctionHub.airportTaxiFare})
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
