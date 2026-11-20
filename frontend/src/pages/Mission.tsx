import type { ReactNode } from "react";
import { Section } from "@/components/common/ui";

const BANDS: Array<[string, string, string, string]> = [
  ["Band 2", "Blue", "0.450 – 0.51 µm", "Input channel 3"],
  ["Band 3", "Green", "0.53 – 0.59 µm", "Input channel 2"],
  ["Band 4", "Red", "0.64 – 0.67 µm", "Input channel 1"],
  ["Band 5", "Near-infrared", "0.85 – 0.88 µm", "Input channel 4"],
];

function Ref({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-4">
      {children}
    </a>
  );
}

export default function Mission() {
  return (
    <div className="mx-auto max-w-3xl space-y-12">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Mission & data</h1>
        <p className="mt-3 leading-relaxed text-muted">
          StratoSense is trained on imagery from Landsat 8. This page describes the satellite, the bands the model uses,
          and the dataset, and keeps them distinct from whatever you upload.
        </p>
      </header>

      <Section title="Landsat 8">
        <p className="leading-relaxed text-muted">
          Landsat 8, a NASA and USGS mission, launched on 11 February 2013 from Vandenberg on an Atlas V rocket. It
          flies a sun-synchronous, near-polar orbit and carries the Operational Land Imager (OLI) and the Thermal
          Infrared Sensor (TIRS). Its multispectral images have 30 m pixels along a 185 km swath.
        </p>
      </Section>

      <Section title="Bands used by the model">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead className="text-muted">
              <tr>
                {["Landsat 8 band", "Name", "Wavelength", "Model input"].map((h) => (
                  <th key={h} className="py-2 pr-4 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {BANDS.map(([band, name, wl, input]) => (
                <tr key={band} className="border-t border-line">
                  <td className="py-2 pr-4">{band}</td>
                  <td className="py-2 pr-4">{name}</td>
                  <td className="py-2 pr-4 tabular-nums">{wl}</td>
                  <td className="py-2 pr-4">{input}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Visible bands show clouds as bright, whitish areas. Near-infrared helps separate clouds from some bright
          surfaces. Whether it improves accuracy for this model is measured in the RGB-versus-RGB+NIR experiment on the
          Model performance page, if that experiment has been run.
        </p>
      </Section>

      <Section title="The 38-Cloud dataset">
        <p className="leading-relaxed text-muted">
          38-Cloud contains 38 Landsat 8 scenes cut into 384 × 384 pixel patches (8,400 for training and 9,201 for
          testing) with manually labelled pixel-level cloud masks. Thin cloud and haze are labelled as cloud. The 20
          official test scenes come with complete-scene reference masks, which is how StratoSense is evaluated.
        </p>
      </Section>

      <Section title="Why cloud detection matters">
        <p className="leading-relaxed text-muted">
          Clouds hide the surface. Agriculture, water and land-cover studies usually need to know which pixels are
          cloud-free, and marking them by hand across a large scene is slow. A cloud mask lets analysts discard or
          down-weight obscured pixels automatically.
        </p>
      </Section>

      <Section title="Your uploads are a different thing">
        <p className="leading-relaxed text-muted">
          The dataset’s satellite is Landsat 8, but StratoSense never assumes that about your file. It reports the
          sensor only if the GeoTIFF states it, and otherwise shows “unknown”. The model expects Landsat-8-style 16-bit
          digital numbers, so other sensors or processing levels may give unreliable results.
        </p>
      </Section>

      <Section title="References">
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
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
