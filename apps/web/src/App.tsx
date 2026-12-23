import { useEffect } from 'react';
import { CtaBand } from './components/CtaBand';
import { Developers } from './components/Developers';
import { Features } from './components/Features';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { HowItWorks } from './components/HowItWorks';
import { Workspace } from './components/Workspace';
import { WorkspacePreview } from './components/WorkspacePreview';
import { parseWorkspaceRoute, useLinkInterception, usePath } from './lib/router';
import { useApiHealth } from './lib/useApiHealth';

const SITE_TITLE = 'Document Intelligence · Structured data from any document';

export default function App() {
  const health = useApiHealth();
  const path = usePath();
  const workspaceRoute = parseWorkspaceRoute(path);
  const onLanding = !workspaceRoute;
  useLinkInterception();

  useEffect(() => {
    if (onLanding) document.title = SITE_TITLE;
  }, [onLanding]);

  if (workspaceRoute) {
    return <Workspace route={workspaceRoute} health={health} />;
  }

  return (
    <div className="min-h-screen bg-white font-sans text-ink">
      <Header health={health} />
      <main>
        <Hero />
        <Features />
        <HowItWorks />
        <Developers />
        <WorkspacePreview />
        <CtaBand />
      </main>
      <Footer health={health} />
    </div>
  );
}
