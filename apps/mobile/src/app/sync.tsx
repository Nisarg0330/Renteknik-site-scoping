import { CloudAlert, CloudCheck, CloudOff, CloudUpload, RefreshCw, RotateCcw } from 'lucide-react-native';
import { Text } from 'react-native';
import { retryFailed, syncOnce, useEngine, useSyncCounts, useSyncStatus } from '../data';
import { Btn, Card, Chip, Row, Screen, useTheme } from '../ui';

export default function Sync() {
  const { s } = useTheme();
  const e = useEngine();
  const c = useSyncCounts();
  const st = useSyncStatus();
  const when = e.lastPullAt ? new Date(e.lastPullAt).toLocaleTimeString() : 'not yet';
  return (
    <Screen>
      <Card icon={st.kind === 'synced' ? CloudCheck : st.kind === 'offline' ? CloudOff : st.kind === 'issue' ? CloudAlert : CloudUpload} title={st.kind === 'synced' ? 'Everything is saved' : st.kind === 'offline' ? 'Offline' : st.kind === 'issue' ? 'Needs attention' : 'Syncing'}>
        <Text style={s.cap}>{e.online ? 'Online' : 'No connection — work carries on; it uploads when you’re back online.'}</Text>
        <Text style={s.cap}>Last update from the server: {when}</Text>
        <Text style={s.cap}>Changes waiting to send: {c.outbox} · Photos waiting to upload: {c.waiting}</Text>
        {e.lastError && <Text style={s.cap}>Last error: {e.lastError}</Text>}
        <Btn label="Sync now" icon={RefreshCw} kind="accent" onPress={() => void syncOnce()} />
      </Card>
      {(c.failed > 0 || c.poisoned > 0) && (
        <Card title="Sync issues" icon={CloudAlert} action={<Btn label="Retry all" icon={RotateCcw} kind="primary" onPress={() => void retryFailed()} />}>
          {c.poisoned > 0 && <Text style={s.cap}>{c.poisoned} changes were refused by the server (usually a permission). Retry, or ask the owner.</Text>}
          {c.failedRows.map((r) => <Row key={r.photoId} title={r.kind === 'doc' ? 'Document' : 'Photo'} sub={r.error ?? 'Upload failed'} right={<Chip label={`${r.attempts} tries`} tone="warn" />} />)}
        </Card>
      )}
    </Screen>
  );
}
