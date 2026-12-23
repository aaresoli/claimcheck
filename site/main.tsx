import { hydrateRoot } from "react-dom/client";
import { SitePage, type SiteData } from "./page";
import "./site.css";

const data = JSON.parse(document.getElementById("data")!.textContent!) as SiteData;
hydrateRoot(document.getElementById("app")!, <SitePage {...data} />);
