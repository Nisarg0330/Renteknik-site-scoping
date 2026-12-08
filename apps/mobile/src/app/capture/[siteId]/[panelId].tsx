// B1 on the phone: the camera stays open; every shot is the next numbered item with that photo.
// ponytail: expo-camera (runs in Expo Go). M3 swaps in VisionCamera (needs a development build) if
// shutter-to-ready on older phones misses the 1 s target.
import { itemLabel, type Item, type Photo } from '@renteknik/domain';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as repo from '../../../data';
import { keep, q, useQuery } from '../../../data';
import { size } from '../../../theme.gen';
import { Btn, Thumb, useTheme } from '../../../ui';

export default function Capture() {
  const { siteId, panelId } = useLocalSearchParams<{ siteId: string; panelId: string }>();
  const { s, c } = useTheme();
  const [perm, ask] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const panel = useQuery(() => q.panel(panelId), [panelId]);
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<{ item: Item; photo: Photo }[]>([]);
  const close = () => (router.canGoBack() ? router.back() : router.replace(`/sites/${siteId}/panels/${panelId}`));

  if (!perm) return <View style={s.viewer} />;
  if (!perm.granted) return (
    <SafeAreaView style={[s.viewer, s.pad, { justifyContent: 'center' }]}>
      <Text style={[s.onViewer, { textAlign: 'center' }]}>The camera shoots each breaker as the next item.</Text>
      <Btn label={perm.canAskAgain ? 'Allow camera' : 'Camera is off in Settings'} kind="primary" large onPress={() => void ask()} />
      <Btn label="Back" kind="ghost" onPress={close} />
    </SafeAreaView>
  );

  const shoot = async () => {
    if (!cam.current || !panel || busy) return;
    setBusy(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 1, exif: false, imageType: 'jpg', shutterSound: false });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const shot = await keep({ uri: pic.uri, mimeType: 'image/jpeg' });
      const fresh = (await q.panel(panelId)) ?? panel;
      const r = await repo.createItemFromPhoto(fresh, shot);
      setRecent((x) => [r, ...x].slice(0, 5));
    } finally {
      setBusy(false);
    }
  };
  const undo = () => {
    const [last, ...rest] = recent;
    if (!last || !panel) return;
    void repo.deleteItem(panel, last.item.id);
    setRecent(rest);
  };
  const last = recent[0];

  return (
    <View style={s.viewer}>
      <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" mode="picture" enableTorch={torch} animateShutter />
      <SafeAreaView style={{ flex: 1, justifyContent: 'space-between' }}>
        <View style={[s.cardHead, { padding: size.s3 }]}>
          <Btn label="Done" kind="primary" onPress={close} />
          <Text style={s.onViewer}>{panel?.name ?? ''}</Text>
          <Btn label={torch ? 'Torch on' : 'Torch'} kind={torch ? 'primary' : undefined} onPress={() => setTorch((t) => !t)} />
        </View>
        <View style={{ gap: size.s3, padding: size.s4 }}>
          <View style={[s.numRow, { minHeight: size.tileSm }]}>
            {recent.map((r) => <Thumb key={r.photo.id} photo={r.photo} small />)}
          </View>
          <View style={s.cardHead}>
            <View style={{ flex: 1 }}>
              {last ? <Text style={s.onViewer}>{itemLabel(last.item)} added</Text> : <Text style={s.onViewer}>One photo = the next numbered item</Text>}
            </View>
            <Pressable onPress={() => void shoot()} disabled={busy} accessibilityRole="button" accessibilityLabel="Photo → new item"
              style={({ pressed }) => [{ width: size.capture, height: size.capture, borderRadius: size.capture, backgroundColor: c.flash, borderWidth: size.ring * 1.5, borderColor: c.onViewer }, (pressed || busy) && s.dim]} />
            <View style={{ flex: 1, alignItems: 'flex-end' }}>{last && <Btn label="Undo" onPress={undo} />}</View>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
