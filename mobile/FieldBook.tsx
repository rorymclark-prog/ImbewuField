import React, { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import {
  CloudCheck,
  CloudUpload,
  MapPin,
  Plus,
  RefreshCw,
  NotebookPen,
  ChevronDown,
  ChevronUp,
} from 'lucide-react-native';
import { Button, Hills, green, s, serif } from './ui';
import { categories, type Row } from './field.ts';
import type { Journal } from './store';

function Note({ entry, signed }: { entry: Row; signed: boolean }) {
  const [expanded, expand] = useState(false);
  const date = new Date(entry.time);
  return (
    <Pressable
      style={s.card}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      onPress={() => expand(!expanded)}
    >
      <View style={s.row}>
        <Text style={[s.label, { flex: 1, color: green }]}>{categories[entry.category]}</Text>
        <Text style={s.meta}>
          {date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
        </Text>
        {expanded ? <ChevronUp color={green} size={16} /> : <ChevronDown color={green} size={16} />}
      </View>
      <View style={s.row}>
        {!!entry.note && (
          <Text style={[s.body, { flex: 1 }]} numberOfLines={expanded ? undefined : 3}>
            {entry.note}
          </Text>
        )}
        {entry.jpeg && !expanded && (
          <Image
            source={{ uri: 'data:image/jpeg;base64,' + entry.jpeg }}
            accessibilityLabel="Field photo"
            style={{ width: 68, height: 68, borderRadius: 10 }}
          />
        )}
      </View>
      {entry.jpeg && expanded && (
        <Image
          source={{ uri: 'data:image/jpeg;base64,' + entry.jpeg }}
          accessibilityLabel="Field photo"
          resizeMode="contain"
          style={{ width: '100%', height: 245, borderRadius: 10 }}
        />
      )}
      {entry.farm && <Text style={s.meta}>{entry.farm.name}</Text>}
      <View style={s.wrap}>
        {entry.gps && (
          <View style={s.row}>
            <MapPin size={15} color={green} />
            <Text style={s.meta}>
              {expanded ? entry.gps.lat.toFixed(5) + ', ' + entry.gps.lon.toFixed(5) : 'GPS'}
            </Text>
          </View>
        )}
        {signed &&
          (entry.sent ? <CloudCheck size={18} color={green} /> : <CloudUpload size={18} color={green} />)}
        <Text style={s.meta}>{signed ? (entry.sent ? 'Synced' : 'Waiting to sync') : 'On this phone'}</Text>
      </View>
    </Pressable>
  );
}

export default function FieldBook({
  journal,
  signed,
  busy,
  error,
  sync,
  create,
}: {
  journal: Journal;
  signed: boolean;
  busy: boolean;
  error: boolean;
  sync: () => void;
  create: () => void;
}) {
  const [limit, more] = useState(12);
  const entries = journal.read(false, limit);
  const total = journal.total(),
    pending = journal.total(true);
  return (
    <View style={s.flow}>
      <View
        style={{
          backgroundColor: green,
          borderRadius: 24,
          overflow: 'hidden',
          padding: 22,
          minHeight: 205,
          gap: 8,
        }}
      >
        <Hills />
        <Text style={[s.label, { color: '#c3dac4' }]}>
          {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        </Text>
        <Text
          style={{ fontFamily: serif, fontSize: 35, letterSpacing: -1, color: 'white', marginBottom: 15 }}
        >
          Field journal
        </Text>
        <View style={{ alignSelf: 'flex-start' }}>
          <Button title="New note" icon={Plus} kind="gold" onPress={create} />
        </View>
      </View>
      {signed ? (
        <View style={s.row}>
          <Text style={[s.meta, { flex: 1 }]}>
            {pending
              ? pending + ' waiting to sync'
              : busy
                ? 'Checking for updates…'
                : error
                  ? 'Sync incomplete'
                  : 'No pending notes'}
          </Text>
          <Button
            title={busy ? 'Syncing…' : 'Sync now'}
            kind="bare"
            icon={RefreshCw}
            disabled={busy}
            onPress={sync}
          />
        </View>
      ) : (
        <Text style={s.meta}>Local journal · Notes stay on this phone.</Text>
      )}
      {error && (
        <Text accessibilityRole="alert" style={s.warn}>
          Could not finish syncing. Your saved notes are still here. Check your connection and try again.
        </Text>
      )}
      {total > 0 ? (
        <>
          <Text style={s.h2}>Recent notes</Text>
          {entries.map((entry) => (
            <Note key={entry.id} entry={entry} signed={signed} />
          ))}
          {total > entries.length && (
            <Button title="Show earlier notes" kind="light" onPress={() => more(limit + 12)} />
          )}
        </>
      ) : (
        <View style={[s.card, { padding: 24 }]}>
          <NotebookPen color={green} size={28} />
          <Text style={s.h2}>Your first observation</Text>
          <Text style={s.body}>
            Tap New note to record what you see. Add a photo or mark your position, even without signal.
          </Text>
          {signed && !journal.farms().length && (
            <Text style={s.meta}>
              No saved farms on this phone yet. Sync to load your farms or save a note without one.
            </Text>
          )}
        </View>
      )}
    </View>
  );
}
