// Phone UI kit. Every colour and size comes from theme.gen.ts (generated from the web's tokens.css).
import type { Check, PanelType, Photo } from '@renteknik/domain';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Camera, ChevronRight, ImagePlus, Inbox, type LucideIcon } from 'lucide-react-native';
import { router, type Href } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Animated, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { backend, q, uriOf, useQuery } from './data';
import { dark, light, size, type } from './theme.gen';

// ---------- theme ----------
export type Colours = typeof light;
const make = (c: Colours) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.canvas },
  pad: { padding: size.margin, gap: size.gap, paddingBottom: size.capture * 2 },
  h1: { ...type.h1, color: c.ink },
  h2: { ...type.h2, color: c.ink },
  body: { ...type.body, color: c.ink },
  label: { ...type.label, color: c.ink2 },
  cap: { ...type.caption, color: c.ink2 },
  card: { backgroundColor: c.surface, borderRadius: size.rCard, padding: size.padCard, gap: size.s3, ...elevation(c, 1) },
  stat: { ...type.stat, color: c.ink },
  statCard: { flex: 1, minWidth: size.tile, backgroundColor: c.surface, borderRadius: size.rInner, padding: size.s3, gap: size.s1, ...elevation(c, 1) },
  iconTile: { width: size.iconBtn, height: size.iconBtn, borderRadius: size.rIcon, alignItems: 'center', justifyContent: 'center' },
  hero: { backgroundColor: c.ink, borderRadius: size.rCard, padding: size.s5, gap: size.s3, overflow: 'hidden', ...elevation(c, 2) },
  heroTitle: { ...type.h1, color: c.onInk },
  heroSub: { ...type.caption, color: c.ink3 },
  bar: { height: size.gaugeH, borderRadius: size.rPill, backgroundColor: c.surfaceSunken, overflow: 'hidden', flexDirection: 'row' },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: size.s3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: size.s3, minHeight: size.tap, paddingVertical: size.s2, paddingHorizontal: size.s2, marginHorizontal: -size.s2, borderRadius: size.rInner },
  rowOn: { backgroundColor: c.surfaceSunken },
  grow: { flex: 1, gap: size.s1 },
  chev: { ...type.h2, color: c.ink3 },
  btn: { minHeight: size.btnMd, borderRadius: size.rPill, paddingHorizontal: size.s4, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceSunken, flexDirection: 'row', gap: size.s2 },
  btnLg: { minHeight: size.btnLg, paddingHorizontal: size.s5 },
  btnPrimary: { backgroundColor: c.ink },
  btnDanger: { backgroundColor: c.danger },
  btnGhost: { backgroundColor: 'transparent' },
  btnText: { ...type.label, color: c.ink },
  btnTextOn: { color: c.onInk },
  dim: { opacity: 0.55 },
  chip: { height: size.chipH, borderRadius: size.rPill, paddingHorizontal: size.s3, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: size.s1, backgroundColor: c.surfaceSunken },
  chipOn: { backgroundColor: c.ink },
  chipText: { ...type.label, color: c.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: size.s2 },
  input: { ...type.body, color: c.ink, backgroundColor: c.surfaceSunken, borderRadius: size.rInner, minHeight: size.tap, paddingHorizontal: size.s4 },
  inputBad: { borderWidth: size.focus, borderColor: c.danger },
  multi: { minHeight: size.tile, paddingTop: size.s3, textAlignVertical: 'top' },
  numRow: { flexDirection: 'row', alignItems: 'center', gap: size.s2 },
  field: { gap: size.s1 },
  seg: { flexDirection: 'row', backgroundColor: c.surfaceSunken, borderRadius: size.rPill, padding: size.s1 },
  segBtn: { flex: 1, minHeight: size.chipH, borderRadius: size.rPill, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: size.s1 },
  segOn: { backgroundColor: c.surface, ...elevation(c, 1) },
  dot: { width: size.dot, height: size.dot, borderRadius: size.dot },
  tile: { width: size.tile, height: size.tile, borderRadius: size.rInner, backgroundColor: c.surfaceSunken, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileSm: { width: size.tileSm, height: size.tileSm, borderRadius: size.rIcon },
  badge: { position: 'absolute', right: size.s1, bottom: size.s1, width: size.dot, height: size.dot, borderRadius: size.dot, backgroundColor: c.warn },
  empty: { alignItems: 'center', gap: size.s2, paddingVertical: size.s6 },
  scrim: { flex: 1, backgroundColor: c.scrim, justifyContent: 'flex-end' },
  sheet: { ...elevation(c, 2), backgroundColor: c.surface, borderTopLeftRadius: size.rCard, borderTopRightRadius: size.rCard, padding: size.padCard, gap: size.s3 },
  viewer: { flex: 1, backgroundColor: c.viewerBg },
  onViewer: { ...type.label, color: c.onViewer },
});
type S = ReturnType<typeof make>;
/** --shadow-card (1) and --shadow-pop (2), as native shadows. */
function elevation(c: Colours, level: 1 | 2) {
  return level === 1
    ? { shadowColor: c.shadowInk, shadowOpacity: 0.06, shadowRadius: size.s1, shadowOffset: { width: 0, height: size.line }, elevation: 1 }
    : { shadowColor: c.shadowInk, shadowOpacity: 0.12, shadowRadius: size.s6, shadowOffset: { width: 0, height: size.s2 }, elevation: 6 };
}
const Theme = createContext<{ c: Colours; s: S }>({ c: light, s: make(light) });
export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const v = useMemo(() => { const c = scheme === 'dark' ? dark : light; return { c, s: make(c) }; }, [scheme]);
  return <Theme.Provider value={v}>{children}</Theme.Provider>;
}
export const useTheme = () => useContext(Theme);

// ---------- layout ----------
export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const { s } = useTheme();
  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      {footer}
    </KeyboardAvoidingView>
  );
}
/** Fades and lifts its content in once, when first shown. */
export function Appear({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: object }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 260, delay, useNativeDriver: true }).start(); }, [v, delay]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [size.s2, 0] }) }] }]}>{children}</Animated.View>;
}
export function Card({ title, icon, action, children }: { title?: string; icon?: LucideIcon; action?: ReactNode; children?: ReactNode }) {
  const { s, c } = useTheme();
  const Icon = icon;
  return (
    <Appear style={s.card}>
      {(title || action) && (
        <View style={s.cardHead}>
          <View style={[s.numRow, { flex: 1 }]}>{Icon && <Icon size={size.icon} color={c.ink2} strokeWidth={1.75} />}{title ? <Text style={[s.h2, { flexShrink: 1 }]}>{title}</Text> : null}</View>
          {action}
        </View>
      )}
      {children}
    </Appear>
  );
}
/** Coloured rounded square holding an icon (list rows, stat cards). */
export function IconTile({ icon: Icon, tint }: { icon: LucideIcon; tint?: string }) {
  const { s, c } = useTheme();
  const t = tint ?? c.accent;
  return <View style={[s.iconTile, { backgroundColor: t + '1F' }]}><Icon size={size.icon} color={t} strokeWidth={1.75} /></View>;
}
/** Big-number tile: "Numbers first" (DESIGN principle 2). */
export function Stat({ value, label, icon, tint, onPress }: { value: string | number; label: string; icon?: LucideIcon; tint?: string; onPress?: () => void }) {
  const { s } = useTheme();
  return (
    <Press onPress={onPress} disabled={!onPress} style={s.statCard} label={`${value} ${label}`}>
      {icon && <IconTile icon={icon} tint={tint} />}
      <Text style={s.stat} adjustsFontSizeToFit numberOfLines={1}>{value}</Text>
      <Text style={s.cap}>{label}</Text>
    </Press>
  );
}
/** Stacked progress bar; parts are [count, colour]. */
export function Bar({ parts }: { parts: [number, string][] }) {
  const { s } = useTheme();
  return <View style={s.bar}>{parts.map(([n, col], i) => n > 0 && <View key={i} style={{ flexGrow: n, backgroundColor: col }} />)}</View>;
}
/** Black identity card at the top of a screen, with the logo's teal and orange as a corner mark. */
export function Hero({ title, sub, kicker, children }: { title: string; sub?: string; kicker?: string; children?: ReactNode }) {
  const { s, c } = useTheme();
  return (
    <Appear style={s.hero}>
      <View style={{ position: 'absolute', right: -size.s7, top: -size.s7, width: size.tile * 1.5, height: size.tile * 1.5, borderRadius: size.rPill, backgroundColor: c.logoA, opacity: 0.55 }} />
      <View style={{ position: 'absolute', right: size.s6, top: size.s8, width: size.s8, height: size.s8, borderRadius: size.rPill, backgroundColor: c.logoB, opacity: 0.9 }} />
      {!!kicker && <Text style={[s.label, { color: c.logoB }]}>{kicker}</Text>}
      <Text style={s.heroTitle} numberOfLines={2}>{title}</Text>
      {!!sub && <Text style={s.heroSub}>{sub}</Text>}
      {children}
    </Appear>
  );
}
/** Pressable with a spring press-in and a light haptic tick. */
export function Press({ onPress, disabled, style, children, label, role = 'button' }: { onPress?: () => void; disabled?: boolean; style?: object | object[]; children: ReactNode; label?: string; role?: 'button' | 'link' | 'tab' | 'radio' }) {
  const v = useRef(new Animated.Value(1)).current;
  const to = (n: number) => Animated.spring(v, { toValue: n, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Pressable onPress={onPress && (() => { void Haptics.selectionAsync(); onPress(); })} disabled={disabled} onPressIn={() => to(0.96)} onPressOut={() => to(1)}
      accessibilityRole={role} accessibilityLabel={label}>
      <Animated.View style={[style, { transform: [{ scale: v }] }]}>{children}</Animated.View>
    </Pressable>
  );
}
export function Row({ href, onPress, left, icon, tint, title, sub, right }: { href?: Href; onPress?: () => void; left?: ReactNode; icon?: LucideIcon; tint?: string; title: string; sub?: string; right?: ReactNode }) {
  const { s, c } = useTheme();
  const go = href ? () => router.push(href) : onPress;
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && s.rowOn]} onPress={go && (() => { void Haptics.selectionAsync(); go(); })} accessibilityRole="button">
      {icon ? <IconTile icon={icon} tint={tint} /> : left}
      <View style={s.grow}><Text style={[s.body, { fontWeight: type.label.fontWeight }]} numberOfLines={1}>{title}</Text>{!!sub && <Text style={s.cap} numberOfLines={2}>{sub}</Text>}</View>
      {right}
      {go && <ChevronRight size={size.icon} color={c.ink3} strokeWidth={1.75} />}
    </Pressable>
  );
}
export function Btn({ label, onPress, kind, large, disabled, icon: Icon }: { label: string; onPress: () => void; kind?: 'primary' | 'danger' | 'ghost' | 'accent'; large?: boolean; disabled?: boolean; icon?: LucideIcon }) {
  const { s, c } = useTheme();
  const on = kind === 'primary' || kind === 'danger' || kind === 'accent';
  return (
    <Press onPress={onPress} disabled={disabled} label={label}
      style={[s.btn, large && s.btnLg, kind === 'primary' && s.btnPrimary, kind === 'danger' && s.btnDanger, kind === 'accent' && { backgroundColor: c.accent }, kind === 'ghost' && s.btnGhost, disabled && s.dim]}>
      {Icon && <Icon size={size.icon} color={kind === 'accent' ? c.onAccent : on ? c.onInk : c.ink} strokeWidth={1.75} />}
      <Text style={[s.btnText, on && s.btnTextOn, kind === 'accent' && { color: c.onAccent }]}>{label}</Text>
    </Press>
  );
}
export function Chip({ label, tone }: { label: string; tone?: 'warn' | 'ok' | 'muted' | 'accent' | 'danger' }) {
  const { s, c } = useTheme();
  const color = tone === 'warn' ? c.warn : tone === 'ok' ? c.ok : tone === 'accent' ? c.accent : tone === 'danger' ? c.danger : c.ink2;
  return <View style={[s.chip, tone && tone !== 'muted' && { backgroundColor: color + '1F' }]}><View style={[s.dot, { backgroundColor: color }]} /><Text style={[s.label, { color: tone && tone !== 'muted' ? color : c.ink2 }]}>{label}</Text></View>;
}
export function Empty({ title, text, children, icon: Icon = Inbox }: { title: string; text: string; children?: ReactNode; icon?: LucideIcon }) {
  const { s, c } = useTheme();
  return <View style={s.empty}><View style={[s.iconTile, { width: size.iconLg + size.s4, height: size.iconLg + size.s4, borderRadius: size.rPill, backgroundColor: c.accentSoft }]}><Icon size={size.iconLg / 2} color={c.accent} strokeWidth={1.75} /></View><Text style={s.h2}>{title}</Text><Text style={[s.cap, { textAlign: 'center' }]}>{text}</Text>{children}</View>;
}

/** Native confirm for destructive actions. */
export const confirm = (title: string, text: string, action: string, go: () => void) =>
  Alert.alert(title, text, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: go }]);
export const toast = (msg: string) => Alert.alert(msg);

// ---------- fields ----------
/** Saves on blur / Done — one write per edit, not per keystroke. */
export function TextField({ label, value, onCommit, placeholder, multiline, required }: {
  label: string; value: string; onCommit: (v: string) => void; placeholder?: string; multiline?: boolean; required?: boolean;
}) {
  const { s, c } = useTheme();
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => { if (v !== value && (!required || v.trim())) onCommit(v); else if (required && !v.trim()) setV(value); };
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={[s.input, multiline && s.multi]} value={v} onChangeText={setV} onBlur={commit} onSubmitEditing={commit} placeholder={placeholder}
        placeholderTextColor={c.ink3} multiline={multiline} returnKeyType={multiline ? 'default' : 'done'} accessibilityLabel={label} />
    </View>
  );
}

export function NumberField({ label, value, unit, presets = [], check, onCommit }: {
  label: string; value: number | null; unit: string; presets?: readonly number[]; check: (v: number | null) => Check; onCommit: (v: number | null) => void;
}) {
  const { s, c } = useTheme();
  const [v, setV] = useState(value?.toString() ?? '');
  useEffect(() => setV(value?.toString() ?? ''), [value]);
  const parsed = v.trim() === '' ? null : Number(v);
  const r = Number.isNaN(parsed) ? ({ ok: false, error: 'Numbers only' } as const) : check(parsed);
  const commit = (n: number | null) => { if (n !== value && check(n).ok) onCommit(n); };
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={s.numRow}>
        <TextInput style={[s.input, { flex: 1 }, !r.ok && s.inputBad]} value={v} onChangeText={setV} keyboardType="number-pad" returnKeyType="done"
          onBlur={() => r.ok && commit(parsed)} onSubmitEditing={() => r.ok && commit(parsed)} accessibilityLabel={label} placeholderTextColor={c.ink3} />
        <Text style={s.label}>{unit}</Text>
      </View>
      {!r.ok && <Text style={[s.cap, { color: c.danger }]}>{r.error}</Text>}
      {r.ok && r.warn && <Text style={s.cap}>{r.warn}</Text>}
      {!!presets.length && (
        <View style={s.wrap}>
          {presets.map((p) => (
            <Pressable key={p} style={[s.chip, value === p && s.chipOn]} onPress={() => { setV(String(p)); commit(p); }}>
              <Text style={[s.chipText, value === p && s.btnTextOn]}>{p} {unit}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export const TYPE_LABEL: Record<PanelType, string> = { main: 'Main', submain: 'Sub-main', panel: 'Panel', unset: 'Not set' };
export const typeColour = (c: Colours, t: PanelType) => ({ main: c.typeMain, submain: c.typeSubmain, panel: c.typePanel, unset: c.typeUnset })[t];

export function TypeTag({ type: t }: { type: PanelType }) {
  const { s, c } = useTheme();
  return <View style={[s.numRow, { gap: size.s1 }]}><View style={[s.dot, { backgroundColor: typeColour(c, t) }]} /><Text style={s.cap}>{TYPE_LABEL[t]}</Text></View>;
}

export function Segmented({ value, onChange }: { value: PanelType; onChange: (v: PanelType) => void }) {
  const { s, c } = useTheme();
  return (
    <View style={s.seg} accessibilityRole="radiogroup">
      {(['main', 'submain', 'panel', 'unset'] as const).map((t) => (
        <Pressable key={t} style={[s.segBtn, value === t && s.segOn]} onPress={() => { void Haptics.selectionAsync(); onChange(t); }} accessibilityRole="radio" accessibilityState={{ checked: value === t }}>
          <View style={[s.dot, { backgroundColor: typeColour(c, t) }]} /><Text style={s.cap}>{TYPE_LABEL[t]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Field that opens a list to pick from (the web's <select>). */
export function Picker({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const { s } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <Pressable style={[s.input, { justifyContent: 'center' }]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label}>
        <Text style={s.body}>{options.find(([v]) => v === value)?.[1] ?? '—'}</Text>
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <FlatList data={options} keyExtractor={([v]) => v} style={{ maxHeight: size.contentMax / 3 }}
          renderItem={({ item: [v, l] }) => <Row title={l} right={v === value ? <Chip label="Selected" tone="ok" /> : undefined} onPress={() => { onChange(v); setOpen(false); }} />} />
      </Sheet>
    </View>
  );
}

export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const { s } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={s.scrim} onPress={onClose}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <SafeAreaView edges={['bottom']} style={{ gap: size.s3 }}>
              <View style={s.cardHead}><Text style={s.h2}>{title}</Text><Btn label="Close" kind="ghost" onPress={onClose} /></View>
              {children}
            </SafeAreaView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** "Add zone / panel" and similar one-field prompts. */
export function NameSheet({ visible, title, label, onSave, onClose }: { visible: boolean; title: string; label: string; onSave: (name: string) => void; onClose: () => void }) {
  const { s, c } = useTheme();
  const [v, setV] = useState('');
  const save = () => { if (v.trim()) { onSave(v.trim()); setV(''); onClose(); } };
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} autoFocus value={v} onChangeText={setV} maxLength={80} onSubmitEditing={save} returnKeyType="done" placeholderTextColor={c.ink3} accessibilityLabel={label} />
      <Btn label="Add" kind="primary" large disabled={!v.trim()} onPress={save} />
    </Sheet>
  );
}

// ---------- photos ----------
const urls = new Map<string, Promise<string>>();
/** On-device bytes first (works offline), then the uploaded file. */
export function usePhotoSrc(p: Photo, kind: 'preview' | 'original'): string | null {
  const row = useQuery(() => q.blob(p.id), [p.id]);
  const local = kind === 'preview' ? uriOf(row?.preview) ?? uriOf(row?.original) : uriOf(row?.original) ?? uriOf(row?.preview);
  const id = kind === 'preview' ? p.previewAssetId ?? p.assetId : p.assetId ?? p.previewAssetId;
  const [remote, setRemote] = useState<string | null>(null);
  useEffect(() => {
    if (local || !id) return;
    let alive = true;
    if (!urls.has(id)) urls.set(id, backend.assetUrl(id).catch((e) => { urls.delete(id); throw e; }));
    urls.get(id)!.then((u) => alive && setRemote(u), () => {});
    return () => { alive = false; };
  }, [local, id]);
  return local ?? remote;
}

export function Thumb({ photo, small, onPress }: { photo: Photo; small?: boolean; onPress?: () => void }) {
  const { s } = useTheme();
  const src = usePhotoSrc(photo, 'preview');
  const unsent = !photo.assetId;
  return (
    <Pressable onPress={onPress} style={[s.tile, small && s.tileSm]} accessibilityRole="imagebutton" accessibilityLabel="Open photo">
      {src ? <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : <Text style={s.cap}>…</Text>}
      {unsent && <View style={s.badge} />}
    </Pressable>
  );
}

export function PhotoStrip({ photos, onOpen, onCamera, onLibrary }: { photos: Photo[]; onOpen: (i: number) => void; onCamera: () => void; onLibrary: () => void }) {
  const { s } = useTheme();
  return (
    <View style={s.wrap}>
      {photos.map((p, i) => <Thumb key={p.id} photo={p} onPress={() => onOpen(i)} />)}
      <PhotoAdd icon={Camera} label="Camera" onPress={onCamera} accent />
      <PhotoAdd icon={ImagePlus} label="Library" onPress={onLibrary} />
    </View>
  );
}

function PhotoAdd({ icon: Icon, label, onPress, accent }: { icon: LucideIcon; label: string; onPress: () => void; accent?: boolean }) {
  const { s, c } = useTheme();
  return (
    <Press style={[s.tile, { gap: size.s1 }, accent && { backgroundColor: c.accentSoft }]} onPress={onPress} label={label}>
      <Icon size={size.icon} color={accent ? c.accent : c.ink2} strokeWidth={1.75} /><Text style={[s.label, accent && { color: c.accent }]}>{label}</Text>
    </Press>
  );
}

function Full({ photo }: { photo: Photo }) {
  const { width, height } = useWindowDimensions();
  const src = usePhotoSrc(photo, 'original');
  // ponytail: pinch-zoom via ScrollView works on iOS only; add a gesture library if Android needs zoom.
  return (
    <ScrollView style={{ width, height }} maximumZoomScale={4} minimumZoomScale={1} centerContent>
      {src && <Image source={{ uri: src }} style={{ width, height }} contentFit="contain" />}
    </ScrollView>
  );
}

export function Viewer({ photos, start, onClose, onDelete }: { photos: Photo[]; start: number; onClose: () => void; onDelete: (p: Photo) => void }) {
  const { s } = useTheme();
  const { width } = useWindowDimensions();
  const [i, setI] = useState(start);
  const p = photos[i];
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <SafeAreaView style={s.viewer}>
        <View style={[s.cardHead, { padding: size.s3 }]}>
          <Btn label="Close" kind="ghost" onPress={onClose} />
          <Text style={s.onViewer}>{i + 1} / {photos.length}</Text>
          <Btn label="Delete" kind="ghost" onPress={() => p && confirm('Delete photo?', 'It disappears from every device.', 'Delete', () => { onDelete(p); onClose(); })} />
        </View>
        <FlatList data={photos} horizontal pagingEnabled initialScrollIndex={start} keyExtractor={(x) => x.id}
          getItemLayout={(_, n) => ({ length: width, offset: width * n, index: n })}
          onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => <Full photo={item} />} />
        {p && <Text style={[s.onViewer, { padding: size.s3 }]}>{p.assetId ? 'Uploaded' : 'Waiting to upload'} · {p.width ? `${p.width}×${p.height}` : ''}</Text>}
      </SafeAreaView>
    </Modal>
  );
}
