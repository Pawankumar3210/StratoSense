import { Orbit, Radio, Satellite } from "lucide-react";
import type { ReactNode } from "react";
import { PageHeader, Section, Stat } from "@/components/common/ui";

const BANDS: Array<[string, string, string, string]> = [
  ["Band 2", "Blue", "0.450 – 0.51 µm", "Input channel 3"],
  ["Band 3", "Green", "0.53 – 0.59 µm", "Input channel 2"],
  ["Band 4", "Red", "0.64 – 0.67 µm", "Input channel 1"],
  ["Band 5", "Near-infrared", "0.85 – 0.88 µm", "Input channel 4"],
];

function Ref({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="ss-link">
      {children}
    </a>
  );
}

export default function Mission() {
  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Mission brief / Earth observation"
        title="Mission & data"
        description="StratoSense is trained on imagery from Landsat 8. This page describes the satellite, the bands the model uses, and the dataset, and keeps them distinct from whatever you upload."
        aside={
          <div className="flex items-center gap-2 rounded-xl border border-line bg-[rgb(255_255_255/0.02)] px-3 py-2">
            <Satellite size={15} className="text-accent" aria-hidden />
            <span className="ss-mono text-[10px] uppercase tracking-[0.14em] text-muted">LC08 / OLI / TIRS</span>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Launch" value="2013" note="11 February" />
        <Stat label="Orbit" value="Sun-sync" note="near-polar" tone="muted" />
        <Stat label="Resolution" value="30 m" note="multispectral" />
        <Stat label="Swath" value="185 km" note="per scene" tone="muted" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Section title="Landsat 8" eyebrow="Platform">
          <p className="leading-relaxed text-muted">
            Landsat 8, a NASA and USGS mission, launched on 11 February 2013 from Vandenberg on an Atlas V rocket. It
            flies a sun-synchronous, near-polar orbit and carries the Operational Land Imager (OLI) and the Thermal
            Infrared Sensor (TIRS). Its multispectral images have 30 m pixels along a 185 km swath.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-line bg-[rgb(255_255_255/0.02)] p-3">
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-dim"><Orbit size={12} aria-hidden /> Orbit</div>
              <div className="mt-1.5 text-sm">Sun-synchronous · near-polar</div>
            </div>
            <div className="rounded-xl border border-line bg-[rgb(255_255_255/0.02)] p-3">
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-dim"><Radio size={12} aria-hidden /> Instruments</div>
              <div className="mt-1.5 text-sm">OLI · TIRS</div>
            </div>
          </div>
        </Section>

        <Section title="The 38-Cloud dataset" eyebrow="Corpus">
          <p className="leading-relaxed text-muted">
            38-Cloud contains 38 Landsat 8 scenes cut into 384 × 384 pixel patches (8,400 for training and 9,201 for
            testing) with manually labelled pixel-level cloud masks. Thin cloud and haze are labelled as cloud. The 20
            official test scenes come with complete-scene reference masks, which is how StratoSense is evaluated.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div className="ss-stat !p-3">
              <div className="ss-stat-value !text-xl">38</div>
              <div className="ss-stat-label">Scenes</div>
            </div>
            <div className="ss-stat !p-3">
              <div className="ss-stat-value !text-xl">17.6k</div>
              <div className="ss-stat-label">Patches</div>
            </div>
          </div>
        </Section>
      </div>

      <Section title="Bands used by the model" eyebrow="Spectral input">
        <div className="overflow-x-auto">
          <table className="ss-table min-w-[30rem]">
            <thead>
              <tr>
                {["Landsat 8 band", "Name", "Wavelength", "Model input"].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {BANDS.map(([band, name, wl, input]) => (
                <tr key={band}>
                  <td>{band}</td>
                  <td className="font-medium">{name}</td>
                  <td>{wl}</td>
                  <td className="text-muted">{input}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          Visible bands show clouds as bright, whitish areas. Near-infrared helps separate clouds from some bright
          surfaces. Whether it improves accuracy for this model is measured in the RGB-versus-RGB+NIR experiment on the
          Model performance page, if that experiment has been run.
        </p>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Why cloud detection matters" eyebrow="Application">
          <p className="leading-relaxed text-muted">
            Clouds hide the surface. Agriculture, water and land-cover studies usually need to know which pixels are
            cloud-free, and marking them by hand across a large scene is slow. A cloud mask lets analysts discard or
            down-weight obscured pixels automatically.
          </p>
        </Section>

        <Section title="Your uploads are a different thing" eyebrow="Input contract">
          <p className="leading-relaxed text-muted">
            The dataset’s satellite is Landsat 8, but StratoSense never assumes that about your file. It reports the
            sensor only if the GeoTIFF states it, and otherwise shows “unknown”. The model expects Landsat-8-style 16-bit
            digital numbers, so other sensors or processing levels may give unreliable results.
          </p>
        </Section>
      </div>

      <Section title="References" eyebrow="Sources">
        <ul className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <li>
            <Ref href="https://www.usgs.gov/landsat-missions/landsat-8">USGS: Landsat 8</Ref> (mission, OLI and TIRS bands)
          </li>
          <li>
            <Ref href="https://landsat.gsfc.nasa.gov/">NASA Landsat Science</Ref>
          </li>
          <li>
            <Ref href="https://github.com/SorourMo/38-Cloud-A-Cloud-Segmentation-Dataset">38-Cloud dataset repository</Ref>{" "}
            (Apache 2.0)
          </li>
          <li>
            S. Mohajerani and P. Saeedi, “Cloud-Net: An End-To-End Cloud Detection Algorithm for Landsat 8 Imagery,”
            IGARSS 2019, <Ref href="https://doi.org/10.1109/IGARSS.2019.8898776">doi:10.1109/IGARSS.2019.8898776</Ref>
          </li>
          <li>
            S. Mohajerani, T. A. Krammer and P. Saeedi, “A Cloud Detection Algorithm for Remote Sensing Images Using Fully
            Convolutional Neural Networks,” MMSP 2018,{" "}
            <Ref href="https://doi.org/10.1109/MMSP.2018.8547095">doi:10.1109/MMSP.2018.8547095</Ref>
          </li>
        </ul>
      </Section>
    </div>
  );
}
