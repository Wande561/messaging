import { useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import { isVisitablePlace } from "@/lib/nearby";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Place = { id: number; name: string; distance: number; lat: number; lon: number; image?: string; description?: string };
type WikiPage = { pageid: number; title: string; thumbnail?: { source: string }; description?: string };
const AREAS = [
  { name: "Cape Town", lat: -33.9249, lon: 18.4241 },
  { name: "Johannesburg", lat: -26.2041, lon: 28.0473 },
  { name: "Durban", lat: -29.8587, lon: 31.0218 },
  { name: "Pretoria", lat: -25.7479, lon: 28.2293 },
  { name: "Gqeberha", lat: -33.9608, lon: 25.6022 },
  { name: "Bloemfontein", lat: -29.0852, lon: 26.1596 },
];
const api = "https://en.wikipedia.org/w/api.php";

export function NearbyPlaces({ limit = 18 }: { limit?: number }) {
  const [places, setPlaces] = useState<Place[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "choose" | "error">("loading");
  const [label, setLabel] = useState("near you");
  const [message, setMessage] = useState("");
  const request = useRef(0);
  const started = useRef(false);
  const placesRef = useRef<Place[]>([]);

  async function loadPlaces(lat: number, lon: number, area: string) {
    const current = ++request.current;
    setState("loading"); setMessage(""); setLabel(area);
    try {
      const params = new URLSearchParams({ action: "query", generator: "geosearch", ggscoord: `${lat.toFixed(4)}|${lon.toFixed(4)}`, ggsradius: "10000", ggslimit: "50", prop: "coordinates|pageimages|description", piprop: "thumbnail", pithumbsize: "700", format: "json", origin: "*" });
      const response = await fetch(`${api}?${params}`, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error("Search unavailable");
      const data = await response.json() as { query?: { pages?: Record<string, WikiPage & { coordinates?: Array<{ lat: number; lon: number; dist?: number }> }> } };
      const rad = Math.PI / 180;
      const found = Object.values(data.query?.pages ?? {}).flatMap((page): Place[] => {
        const coord = page.coordinates?.[0];
        if (!coord || !page.thumbnail || !isVisitablePlace(page.title, page.description)) return [];
        const a = Math.sin((coord.lat - lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(coord.lat * rad) * Math.sin((coord.lon - lon) * rad / 2) ** 2;
        const distance = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return distance <= 10 ? [{ id: page.pageid, name: page.title, lat: coord.lat, lon: coord.lon, distance, image: page.thumbnail.source, description: page.description }] : [];
      }).sort((a, b) => a.distance - b.distance).slice(0, limit);
      if (current !== request.current) return;
      placesRef.current = found;
      setPlaces(found); setState("ready");
    } catch {
      if (current !== request.current) return;
      setPlaces([]); setMessage("We couldn’t load recommendations right now. Please try again or choose an area."); setState("error");
    }
  }

  function useLocation() {
    if (!navigator.geolocation) { setMessage("Choose an area to see places nearby."); setState("choose"); return; }
    const current = ++request.current;
    setState("loading"); setMessage("");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (current === request.current) void loadPlaces(coords.latitude, coords.longitude, "near you");
    }, () => {
      if (current === request.current) {
        setMessage("Location is not available. Showing Cape Town instead. Choose an area to change it.");
        setState(placesRef.current.length ? "ready" : "choose");
      }
    }, { timeout: 10000, maximumAge: 300000, enableHighAccuracy: false });
  }
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      // Load a default area straight away so pictures show without waiting
      // on a location permission prompt. "Use my location" refines it.
      void loadPlaces(-33.9249, 18.4241, "Cape Town");
    }
  }, []);

  return <section className="nearby">
    <div className="nearby-intro"><h2>Places {label}</h2><p>Restaurants, entertainment and attractions within 10 km.</p></div>
    <div className="nearby-controls">
      <div className="nearby-area-picker">
        <span id="nearby-area-label">Choose an area</span>
        <Select value={AREAS.some((area) => area.name === label) ? label : "location"} onValueChange={(value) => { if (value === "location") { useLocation(); return; } const area = AREAS.find((entry) => entry.name === value); if (area) void loadPlaces(area.lat, area.lon, area.name); }}>
          <SelectTrigger className="nearby-area-trigger" aria-labelledby="nearby-area-label"><SelectValue /></SelectTrigger>
          <SelectContent className="nearby-area-menu" position="popper" sideOffset={7}>
            <SelectItem className="nearby-area-option" value="location">Your location</SelectItem>
            {AREAS.map((area) => <SelectItem className="nearby-area-option" value={area.name} key={area.name}>{area.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <button type="button" className="nearby-locate" onClick={useLocation} disabled={state === "loading"}><LocateFixed size={17} /> Use my location</button>
    </div>
    {message && <p className="nearby-notice" role="status">{message}</p>}
    {state === "loading" && <div className="nearby-empty" role="status">Finding places nearby…</div>}
    {state === "ready" && (places.length === 0 ? <div className="nearby-empty"><p>No matching places with photos found within 10 km. Try another area.</p></div> : <><p className="nearby-count">Places within 10 km · nearest first</p><div className="nearby-grid">{places.map((place) => <article className="nearby-card" key={place.id}><div className="nearby-photo"><img src={place.image} alt={place.name} loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} /><span>Photo unavailable</span></div><div className="nearby-card-body"><h3>{place.name}</h3>{place.description && <p className="nearby-description">{place.description}</p>}<p><MapPin size={14} /> {place.distance < 1 ? `${Math.round(place.distance * 1000)} m` : `${place.distance.toFixed(1)} km`} away</p><div className="nearby-links"><a href={`https://en.wikipedia.org/?curid=${place.id}`} target="_blank" rel="noreferrer">Explore and photo credit ↗</a><a href={`https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lon}#map=16/${place.lat}/${place.lon}`} target="_blank" rel="noreferrer">View on map ↗</a></div></div></article>)}</div></>)}
    <p className="nearby-credit">Places and photos from <a href="https://www.wikipedia.org/" target="_blank" rel="noreferrer">Wikipedia</a>. Location is sent to Wikipedia to find nearby places. Select a place for photo credits and licensing.</p>
  </section>;
}
