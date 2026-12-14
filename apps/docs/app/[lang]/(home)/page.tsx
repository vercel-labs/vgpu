import { holidayHeroFallback } from "@/flags";
import { HomePage } from "./home-page";

export { homeMetadata as metadata } from "./home-metadata";

export default function ReleasedHeroHomePage() {
  // This page serves checkouts without the flags secret, where the proxy does
  // not pick a variant per request.
  return (
    <HomePage heroCanvasEnabled holidayHeroEnabled={holidayHeroFallback()} />
  );
}
