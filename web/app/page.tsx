import { DepthField } from "@/components/depth-field";
import { Experience } from "@/components/dive/experience";
import { SiteNav } from "@/components/site-nav";
import { SmoothScroll } from "@/components/smooth-scroll";

export default function Home() {
  return (
    <SmoothScroll>
      <div aria-hidden="true" className="grid-bg pointer-events-none fixed inset-0 -z-10" />
      <DepthField />
      <SiteNav />
      <main>
        <Experience />
      </main>
    </SmoothScroll>
  );
}
