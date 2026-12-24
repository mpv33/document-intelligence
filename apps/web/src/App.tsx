import { useEffect } from 'react';
import { CtaBand } from './components/CtaBand';
import { DeveloperConsole } from './components/DeveloperConsole';
import { DeveloperDocs } from './components/DeveloperDocs';
import { Developers } from './components/Developers';
import { DevelopersPage, UseCases } from './components/DevelopersPage';
import { Features } from './components/Features';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { Review } from './components/Review';
import { Workspace } from './components/Workspace';
import { WorkspacePreview } from './components/WorkspacePreview';
import { parseWorkspaceRoute, useLinkInterception, usePath } from './lib/router';
import { useApiHealth } from './lib/useApiHealth';

const SITE_TITLE = 'Document Intelligence · Raw JSON, custom fields, and AI audits for any document';

export default function App() {
  const health = useApiHealth();
  const path = usePath();
  const workspaceRoute = parseWorkspaceRoute(path);
  const onDeveloper = path === '/developer' || path === '/developer/';
  const onDocs = path === '/docs' || path === '/docs/';
  const onDevelopers = path === '/developers' || path === '/developers/';
  const onLanding = !workspaceRoute && !onDeveloper && !onDocs && !onDevelopers;
  useLinkInterception();

  useEffect(() => {
    if (onLanding) document.title = SITE_TITLE;
    else if (workspaceRoute?.isDemo) document.title = 'Interactive demo · Document Intelligence';
    else if (onDeveloper) document.title = 'Developer console · Document Intelligence';
    else if (onDocs) document.title = 'Developer docs · Document Intelligence';
    else if (onDevelopers) document.title = 'Developers · Document Intelligence';
  }, [onLanding, workspaceRoute?.isDemo, onDeveloper, onDocs, onDevelopers]);

  if (workspaceRoute) {
    return <Workspace route={workspaceRoute} health={health} />;
  }

  if (onDeveloper) {
    return <DeveloperConsole health={health} />;
  }

  if (onDocs) {
    return <DeveloperDocs health={health} />;
  }

  if (onDevelopers) {
    return <DevelopersPage health={health} />;
  }

  return (
    <div className="min-h-screen bg-white font-sans text-ink">
      <Header health={health} />
      <main>
        <Hero />
        <Features />
        <WorkspacePreview />
        <Review />
        <UseCases />
        <Developers />
        <CtaBand />
      </main>
      <Footer health={health} />
    </div>
  );
}
