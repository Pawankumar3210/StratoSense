import { Suspense, lazy } from "react";
import { Route, Routes } from "react-router-dom";
import { Spinner } from "@/components/common/ui";
import { AppShell } from "@/components/layout/AppShell";
import About from "@/pages/About";
import Analyze from "@/pages/Analyze";
import Gallery from "@/pages/Gallery";
import Methodology from "@/pages/Methodology";
import Mission from "@/pages/Mission";
import NotFound from "@/pages/NotFound";
import Overview from "@/pages/Overview";
const Performance = lazy(() => import("@/pages/Performance"));

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Overview />} />
        <Route path="analyze" element={<Analyze />} />
        <Route path="samples" element={<Gallery />} />
        <Route
          path="performance"
          element={
            <Suspense fallback={<Spinner label="Loading…" />}>
              <Performance />
            </Suspense>
          }
        />
        <Route path="mission" element={<Mission />} />
        <Route path="methodology" element={<Methodology />} />
        <Route path="about" element={<About />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
