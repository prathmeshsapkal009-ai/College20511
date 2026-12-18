import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Box, ChevronLeft, Store } from "lucide-react";
import Lf from "leaflet";
import "leaflet/dist/leaflet.css";
import { distance, free, trust } from "../data.mjs";
import { localPartName } from "../lib/partLanguage";
import { estimateRoute } from "../sync";

function Preview({ part }: { part: any }) {
  if (part.photo) return <img className="pic" src={part.photo} />;
  if (part.k >= 0 && part.k < 9) {
    return <div className="pic" style={{ backgroundPosition: (part.k % 3) * 50 + "% " + Math.floor(part.k / 3) * 50 + "%" }} />;
  }
  return <Box />;
}

export default function SupplierMap({
  biz, inv, user, profile, lang, onBack, canGoBack,
}: any) {
  const [radius, setRadius] = useState(5);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [mapReload, setMapReload] = useState(0);
  const [routes, setRoutes] = useState<Record<number, any>>({});
  const mapElement = useRef<HTMLDivElement | null>(null);
  const suppliers = useMemo(() => biz
    .map((b: any, i: number) => {
      const stock = inv.filter((a: any) => a.s === i && !a.deleted && a.share && free(a) > 0);
      const featured = stock[0] || inv.find((a: any) => a.s === i && !a.deleted);
      return {
        b, i, stock, featured,
        units: stock.reduce((total: number, item: any) => total + free(item), 0),
        distanceKm: distance(user, b),
        active: b.status === "Verified" && stock.length > 0,
      };
    })
    .filter((supplier: any) => supplier.b.role !== 0 && supplier.b.status === "Verified")
    .sort((a: any, b: any) => a.distanceKm - b.distanceKm), [biz, inv, user]);
  const nearby = suppliers.filter((supplier: any) => supplier.distanceKm <= radius);
  const supplierKey = suppliers.map((supplier: any) => [supplier.i, supplier.b.lat, supplier.b.lng, supplier.active, supplier.units].join(":"),).join("|");

  useEffect(() => {
    let cancelled = false;
    const candidates = nearby.filter((supplier: any) => !routes[supplier.i]);
    if (!candidates.length) return;
    Promise.all(candidates.map(async (supplier: any) => {
      try {
        const route = await estimateRoute({ from_lat: user.lat, from_lng: user.lng, to_lat: supplier.b.lat, to_lng: supplier.b.lng });
        return [supplier.i, route] as const;
      } catch {
        return [supplier.i, { distanceKm: supplier.distanceKm, durationMin: null, source: "straight-line distance" }] as const;
      }
    })).then((entries) => {
      if (!cancelled) setRoutes((current) => ({ ...current, ...Object.fromEntries(entries) }));
    });
    return () => { cancelled = true; };
  }, [radius, supplierKey, user.lat, user.lng]);

  const inRadius = nearby.filter((supplier: any) => !routes[supplier.i] || routes[supplier.i].distanceKm <= radius);
  const visibleKey = inRadius.map((supplier: any) => supplier.i + ":" + (routes[supplier.i]?.distanceKm || "")).join("|");
  const routeText = (supplier: any) => {
    const route = routes[supplier.i];
    if (!route) return supplier.distanceKm.toFixed(1) + " km direct · checking road route";
    const label = route.source === "road route" ? " km by road" : " km estimated";
    return route.distanceKm.toFixed(1) + label + (route.durationMin ? " · " + route.durationMin + " min travel" : " · direct-distance fallback");
  };

  useEffect(() => {
    if (!mapElement.current) return;
    let map: any;
    try {
      setMapUnavailable(false);
      map = Lf.map(mapElement.current, { zoomControl: false }).setView([user.lat, user.lng], radius <= 2 ? 13 : radius <= 5 ? 12 : 11);
      Lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors" })
        .on("tileerror", () => setMapUnavailable(true)).on("load", () => setMapUnavailable(false)).addTo(map);
      Lf.control.zoom({ position: "bottomright" }).addTo(map);
      [2, 5, 10].filter((ring) => ring <= radius).forEach((ring) => Lf.circle([user.lat, user.lng], {
        radius: ring * 1000, color: "#447bb8", weight: ring === radius ? 1.4 : 1,
        opacity: ring === radius ? 0.75 : 0.5, dashArray: "5 6", fillColor: "#5b9be7",
        fillOpacity: ring === radius ? 0.07 : 0.025, interactive: false,
      }).addTo(map));
      Lf.marker([user.lat, user.lng], { icon: Lf.divIcon({ className: "origin-map-marker", html: '<span class="origin-pin" title="Your factory"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V8l5 3V8l5 3V5l6 4v10H4Z"/><path d="M8 19v-4h3v4M15 13h1M15 16h1"/></svg></span>', iconSize: [42, 42], iconAnchor: [21, 21] }) })
        .bindTooltip("Your factory · search origin", { direction: "top", offset: [0, -17] }).addTo(map);
      inRadius.forEach(({ b, i, units, active, distanceKm }: any) => {
        const text = document.createElement("div"), name = document.createElement("b"), detail = document.createElement("small");
        name.textContent = b.name;
        detail.textContent = active ? units + " public units · " + (routes[i]?.durationMin ? routes[i].durationMin + " min road travel" : distanceKm.toFixed(1) + " km") : "No public stock shown";
        text.append(name, detail);
        const zone = !active ? "empty" : distanceKm <= 2 ? "near" : distanceKm <= 5 ? "mid" : "far";
        Lf.marker([b.lat, b.lng], { icon: Lf.divIcon({ className: "spare-map-marker", html: `<span class="spare-pin ${zone}"><i></i></span>`, iconSize: [24, 31], iconAnchor: [12, 28] }) })
          .bindTooltip(text).on("click", () => profile(i)).addTo(map);
      });
    } catch {
      setMapUnavailable(true);
    }
    return () => map?.remove();
  }, [radius, visibleKey, user.lat, user.lng, mapReload]);

  return <>
    <section className="map-overview">
      <div className="between">
        <div><h3>Locate a spare near your factory</h3><p>Distance rings use direct range. Supplier cards show road distance and travel time when routing is available.</p></div>
        <div className="map-tools">
          {canGoBack && <button className="page-nav" onClick={onBack}><ChevronLeft /> Back</button>}
          <button className="page-nav" onClick={() => { setRadius(5); setMapReload((version) => version + 1); }}>{mapUnavailable ? "Retry map" : "Reset view"}</button>
          <div className="map-legend"><span><i className="near" /> Within 2 km</span><span><i className="mid" /> Within 5 km</span><span><i className="far" /> Up to 10 km</span><span><i className="empty" /> Check stock</span></div>
        </div>
      </div>
      <div className="map-radius-controls" aria-label="Search radius">
        {[2, 5, 10].map((km) => <button key={km} className={radius === km ? "selected" : ""} onClick={() => setRadius(km)} aria-pressed={radius === km}>{km} km radius</button>)}
        <small>{inRadius.length} verified suppliers in this delivery area</small>
      </div>
      <div className="map-supplier-list">
        {inRadius.slice(0, 6).map((supplier: any) => <button className="map-supplier-card" key={supplier.i} onClick={() => profile(supplier.i)}>
          {supplier.featured ? <Preview part={supplier.featured} /> : <span className="supplier-image-placeholder"><Store /></span>}
          <span className="map-supplier-body"><b>{supplier.b.name}</b><small>{supplier.featured ? localPartName(supplier.featured.name, lang) + " · " + supplier.featured.model : "No listed part image"}</small><small>{routeText(supplier)} · {supplier.units || 0} public units</small></span>
          <span className={"tag " + (supplier.active ? "green" : "orange")}>{supplier.active ? "In stock" : "Check stock"}</span>
        </button>)}
        {!inRadius.length && <p>No verified suppliers in this range. Try a larger radius.</p>}
      </div>
    </section>
    <section className="map-canvas"><div className="map-stage"><div ref={mapElement} className="supplier-map" style={{ height: 430, zIndex: 0 }} /><div className="map-grid-overlay" aria-hidden="true" /><div className="map-origin-label"><span /> Your factory</div>{mapUnavailable && <div className="map-fallback" role="status"><img src="/supplier-map-preview.svg" alt="Supplier locations around your factory" /><p>Map tiles are unavailable. Supplier locations remain available in the list below.</p></div>}</div><p>Road travel estimates are cached for 30 minutes. Confirm final delivery commitments with the supplier.</p></section>
    <section><div className="scroll"><table><thead><tr><th>Supplier</th><th>Representative stock</th><th>Area</th><th>Road route</th><th>Public units</th><th>Trust</th><th>Action</th></tr></thead><tbody>{inRadius.map((supplier: any) => <tr key={supplier.i}><td>{supplier.b.name}</td><td>{supplier.featured ? <div className="row"><Preview part={supplier.featured} /><div><b>{localPartName(supplier.featured.name, lang)}</b><small>{supplier.featured.brand} · {supplier.featured.model}</small></div></div> : "No listed stock"}</td><td>{supplier.b.area}</td><td>{routeText(supplier)}</td><td>{supplier.units}</td><td>{trust(supplier.b) ?? "New"}</td><td><button className="link" onClick={() => profile(supplier.i)}>View supplier <ArrowRight /></button></td></tr>)}</tbody></table>{!inRadius.length && <p>No matching records.</p>}</div></section>
  </>;
}
