import { Section } from "@/components/common/ui";

export default function About() {
  return (
    <div className="mx-auto max-w-3xl space-y-12">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">About StratoSense</h1>
        <p className="mt-3 leading-relaxed text-muted">
          StratoSense is an Earth-observation project that applies deep-learning semantic segmentation to multispectral
          satellite imagery. It detects cloud-covered pixels in four-band Landsat-8-style images and estimates cloud
          coverage, with results you can inspect, compare and export.
        </p>
      </header>
      <Section title="What it does and does not do">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
          <li>It segments clouds in uploaded four-band GeoTIFFs and in 38-Cloud samples.</li>
          <li>It does not forecast weather, track satellites in real time, or replace professional meteorological systems.</li>
          <li>Coverage numbers are model predictions; see the Methodology page for limitations.</li>
          <li>Uploads and results are stored temporarily on the server and deleted automatically. There are no accounts.</li>
        </ul>
      </Section>
      <Section title="Credits and sources">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
          <li>Training data: 38-Cloud by S. Mohajerani and P. Saeedi (Apache 2.0).</li>
          <li>
            Globe texture: an equirectangular Blue Marble Earth image distributed with the MIT-licensed three-globe
            package; the Blue Marble imagery originates from NASA Earth Observatory. Confirm provenance on NASA’s Visible
            Earth site before redistributing.
          </li>
          <li>Typeface: IBM Plex Sans (SIL Open Font License). 3D rendering with Three.js and React Three Fiber.</li>
          <li>Team members and course details are listed in the repository README.</li>
        </ul>
      </Section>
    </div>
  );
}
