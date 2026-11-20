import { BookOpen, Gauge, Globe, Images, Info, ScanSearch, Satellite } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface NavItem {
  id: string;
  path: string;
  label: string;
  icon: LucideIcon;
  summary: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "overview", path: "/", label: "Overview", icon: Globe, summary: "Status of the pipeline and the project at a glance." },
  { id: "analyze", path: "/analyze", label: "Analyze", icon: ScanSearch, summary: "Run the model on a sample or your own four-band GeoTIFF and inspect the cloud mask." },
  { id: "samples", path: "/samples", label: "Sample Library", icon: Images, summary: "Real 38-Cloud patches with their reference masks." },
  { id: "performance", path: "/performance", label: "Model Performance", icon: Gauge, summary: "Measured results on the 20 official test scenes." },
  { id: "mission", path: "/mission", label: "Mission & Data", icon: Satellite, summary: "Landsat 8, the bands used, and the 38-Cloud dataset." },
  { id: "methodology", path: "/methodology", label: "Methodology", icon: BookOpen, summary: "U-Net, the loss, the metrics and the limitations." },
  { id: "about", path: "/about", label: "About", icon: Info, summary: "What StratoSense is, what it is not, and credits." },
];
