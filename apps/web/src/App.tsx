import { CtaBand } from './components/CtaBand';
import { Developers } from './components/Developers';
import { Features } from './components/Features';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { HowItWorks } from './components/HowItWorks';
import { Workspace } from './components/Workspace';
import { useApiHealth } from './lib/useApiHealth';

export default function App() {
  const health = useApiHealth();
  const maxSizeBytes = health.state === 'online' ? health.health.maxSizeBytes : undefined;

  return (
    <div className="min-h-screen bg-white font-sans text-ink">
      <Header health={health} />
      <main>
        <Hero />
        <Features />
        <HowItWorks />
        <Developers />
        <Workspace maxSizeBytes={maxSizeBytes} />
        <CtaBand />
      </main>
      <Footer health={health} />
    </div>
  );
}
