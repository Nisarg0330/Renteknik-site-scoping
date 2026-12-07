import { Camera, CheckCircle2, CloudOff, Download, FolderInput, Laptop, Printer, Smartphone, Wifi } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button, Card } from '../components/ui';

// Phase 5 onboarding: the one-page guide, printable on letter paper.

const Step = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) => (
  <div className="step"><Icon aria-hidden /><div><b>{title}</b><div className="cap">{children}</div></div></div>
);

export function Help() {
  return (
    <>
      <div className="head">
        <div><h1>Getting started</h1><p>Everything a technician or the office needs, on one page.</p></div>
        <Button icon={Printer} className="desk" onClick={() => print()}>Print guide</Button>
      </div>

      <Card tone="accent" title="The two rules">
        <ol className="rules">
          <li><b>Open the app before you go into the basement.</b> It can't start without a connection, but once open it keeps working offline.</li>
          <li><b>Synced before you leave.</b> Photos upload when you have signal. Keep the app open until the badge says Synced; iPhones don't upload in the background.</li>
        </ol>
      </Card>

      <div className="grid guide">
        <Card title="Install">
          <Step icon={Smartphone} title="iPhone">Open the app link in Safari › Share › Add to Home Screen. Then Settings › Camera › Formats › Most Compatible.</Step>
          <Step icon={Smartphone} title="Android">Open the link in Chrome › ⋮ › Add to Home screen.</Step>
          <Step icon={Laptop} title="Laptop">Open the link in Chrome, Edge or Safari and bookmark it. Import and export work best here.</Step>
        </Card>

        <Card title="On site (phone)">
          <Step icon={CheckCircle2} title="1. New site">Client and site name. Add a zone for each area: Basement, Roof, Unit 2.</Step>
          <Step icon={CheckCircle2} title="2. Add the panel">Name it as labelled: MDP, LP-2A. Take a photo of the panel and its nameplate.</Step>
          <Step icon={Camera} title="3. One photo per breaker">Tap the big shutter. Each photo becomes the next item — Item 1, Item 2… No typing. Undo if you miss.</Step>
          <Step icon={CheckCircle2} title="4. Fill in later">Type, rating, voltage, breaker amps and names can wait for the office.</Step>
        </Card>

        <Card title="Sync">
          <Step icon={Wifi} title="Synced">Everything is in the cloud and on every device.</Step>
          <Step icon={CloudOff} title="Waiting · N">N photos are only on this phone. Stay connected with the app open.</Step>
          <Step icon={CloudOff} title="Sync issue">Open Sync to see what failed and tap Retry.</Step>
        </Card>

        <Card title="In the office (laptop)">
          <Step icon={CheckCircle2} title="Hierarchy">Set each panel's type, Fed from, A and V on one screen. Fix the issues listed.</Step>
          <Step icon={Download} title="Export">Excel + photos (.zip). Save it to the client's SharePoint folder.</Step>
          <Step icon={FolderInput} title="Import an old site">Import › drop the site folder. Check the preview, then Import site. Keep the tab open until Synced.</Step>
        </Card>
      </div>
      <p className="cap no-print"><a href="#/dev/platform">Platform check</a> · for testing a new device</p>
    </>
  );
}
