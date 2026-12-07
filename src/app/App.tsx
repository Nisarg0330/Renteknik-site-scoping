import { Shell } from './Shell';
import { AuthGate } from './SignIn';
import { useRoute, type Route } from './router';
import { Placeholder, Settings, Sync } from '../screens/screens';
import { Import } from '../screens/import';
import { Help } from '../screens/help';
import { Dashboard, SiteScreen, Sites } from '../screens/sites';
import { ItemScreen, PanelScreen, ZoneScreen } from '../screens/capture';
import { ExportScreen, HierarchyScreen } from '../screens/office';
import { PlatformCheck } from '../screens/PlatformCheck';

const TITLES: Record<Route['name'], string> = {
  dashboard: 'Dashboard', sites: 'Sites', site: 'Site', hierarchy: 'Hierarchy', export: 'Export', zone: 'Zone',
  panel: 'Panel', item: 'Item', import: 'Import', sync: 'Sync', settings: 'Settings', help: 'Help', platform: 'Platform check',
};

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'dashboard': return <Dashboard />;
    case 'sites': return <Sites />;
    case 'site': return <SiteScreen siteId={route.siteId} tab={route.tab} />;
    case 'hierarchy': return <HierarchyScreen siteId={route.siteId} />;
    case 'export': return <ExportScreen siteId={route.siteId} />;
    case 'zone': return <ZoneScreen siteId={route.siteId} zoneId={route.zoneId} />;
    case 'panel': return <PanelScreen siteId={route.siteId} panelId={route.panelId} />;
    case 'item': return <ItemScreen siteId={route.siteId} itemId={route.itemId} />;
    case 'import': return <Import />;
    case 'help': return <Help />;
    case 'sync': return <Sync />;
    case 'settings': return <Settings />;
    case 'platform': return <PlatformCheck />;
    default: return <Placeholder route={route} />;
  }
}

export function App() {
  const route = useRoute();
  return <AuthGate><Shell route={route} title={TITLES[route.name]}><Screen route={route} /></Shell></AuthGate>;
}
