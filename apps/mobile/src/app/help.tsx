// Phase 5 onboarding, phone version of the one-page guide.
import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Card, Screen, useTheme } from '../ui';

function Step({ title, children }: { title: string; children: ReactNode }) {
  const { s } = useTheme();
  return <View style={{ marginBottom: s.pad.padding / 2 }}><Text style={s.label}>{title}</Text><Text style={s.cap}>{children}</Text></View>;
}

export default function Help() {
  const { s } = useTheme();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Getting started' }} />
      <Card title="The two rules">
        <Step title="1. Sign in before you go into the basement.">Once signed in, the app keeps working offline: sites, panels and photos are saved on the phone.</Step>
        <Step title="2. Synced before you leave.">Photos upload when you have signal. Keep the app open until the badge says Synced; phones don't upload reliably in the background.</Step>
      </Card>
      <Card title="On site">
        <Step title="New site">Client and site name. Add a zone for each area: Basement, Roof, Unit 2.</Step>
        <Step title="Add the panel">Name it as labelled: MDP, LP-2A. Take a photo of the panel and its nameplate.</Step>
        <Step title="One photo per breaker">Tap Shoot, then the big shutter. Each photo becomes the next item — Item 1, Item 2… No typing. Undo if you miss.</Step>
        <Step title="Fill in later">Type, rating, voltage, breaker amps and names can wait.</Step>
      </Card>
      <Card title="Sync">
        <Step title="Synced">Everything is in the cloud and on every device.</Step>
        <Step title="Waiting · N">N photos are only on this phone. Stay connected with the app open.</Step>
        <Step title="Sync issue">Open Sync to see what failed and tap Retry.</Step>
      </Card>
      <Card title="Wrapping up">
        <Step title="Hierarchy">Set each panel's type, Fed from, A and V. Fix the issues listed.</Step>
        <Step title="Export">Excel + photos (.zip), then save it from the share sheet to the client's SharePoint folder.</Step>
        <Step title="Import an old site">On the laptop app: Import › drop the site folder.</Step>
      </Card>
    </Screen>
  );
}
