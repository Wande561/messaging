import { AppNav } from "@/components/AppNav";
import { NearbyPlaces } from "@/components/NearbyPlaces";

export default function Discover() {
  return <div className="discover-page"><AppNav /><main className="discover-shell"><header className="hub-page-heading"><h1>Discover</h1></header><NearbyPlaces /></main></div>;
}
