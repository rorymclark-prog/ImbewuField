import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore/lite';
import {
  dateLabel,
  dateMillis,
  productionDraft,
  recordUnits,
  storedQuantity,
  unitLabel,
  type RecordUnit,
} from './production-data';
import { plotPlan, readPlans, type Plan, type PlanFeature } from './plan-data';

type Props = { db: Firestore | null; uid: string | null };
type Load<T> = { state: 'loading' | 'error' } | { state: 'ready'; data: T };
type Harvest = {
  id: string;
  product: string;
  loggedAt: number;
  createdAt: number;
  quantity: ReturnType<typeof storedQuantity>;
};

const forest = '#173f32';
const muted = '#4d6659';
const outline = '#d7dfd1';

function Action({
  label,
  onPress,
  main,
  disabled,
}: {
  label: string;
  onPress: () => void;
  main?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        main && styles.actionMain,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={[styles.actionText, main && styles.actionMainText]}>{label}</Text>
    </Pressable>
  );
}

function Message({ text }: { text: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.body}>{text}</Text>
    </View>
  );
}

function LoadMessage({
  status,
  label,
  retry,
}: {
  status: 'loading' | 'error';
  label: string;
  retry: () => void;
}) {
  return status === 'loading' ? (
    <View style={styles.card}>
      <ActivityIndicator accessibilityLabel={`Loading ${label}`} color={forest} />
    </View>
  ) : (
    <View style={styles.card}>
      <Text style={styles.body}>Couldn’t load {label}. Check your connection and try again.</Text>
      <Action label="Try again" onPress={retry} />
    </View>
  );
}

function Header({
  title,
  description,
  refresh,
}: {
  title: string;
  description: string;
  refresh?: () => void;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.body}>{description}</Text>
      </View>
      {refresh && <Action label="Refresh" onPress={refresh} />}
    </View>
  );
}

function Chip({ name, selected, onPress }: { name: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.actionText, selected && styles.actionMainText]}>{name}</Text>
    </Pressable>
  );
}

type Attempt = {
  id: string;
  draft: NonNullable<ReturnType<typeof productionDraft>>;
  loggedAt: string;
  sent?: boolean;
};
function HarvestForm({ db, uid, onSaved }: { db: Firestore; uid: string; onSaved: () => void }) {
  const [product, setProduct] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<RecordUnit>('kg');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const mounted = useRef(false);
  const savingNow = useRef(false);
  const pending = useRef<Attempt | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function finish() {
    pending.current = null;
    setProduct('');
    setQuantity('');
    setMessage('Harvest saved.');
    onSaved();
  }

  async function save() {
    if (savingNow.current) return;
    const draft = productionDraft(product, quantity, unit);
    if (!draft) {
      setMessage('Enter a product and a positive quantity. Use whole numbers for eggs and items.');
      return;
    }
    const logs = collection(db, 'production_logs');
    let attempt = pending.current;
    if (
      !attempt ||
      attempt.draft.crop !== draft.crop ||
      attempt.draft.quantity !== draft.quantity ||
      attempt.draft.unit !== draft.unit
    ) {
      attempt = { id: doc(logs).id, draft, loggedAt: new Date().toISOString() };
      pending.current = attempt;
    }
    savingNow.current = true;
    setSaving(true);
    setMessage('');
    try {
      const row = doc(logs, attempt.id);
      // A dropped acknowledgement can leave an existing row. The owner-scoped query can
      // safely distinguish it from a missing row, which Firestore denies as a direct read.
      if (attempt.sent) {
        const previous = await getDocs(
          query(logs, where('profile_id', '==', uid), where(documentId(), '==', row.id)),
        );
        if (!mounted.current) return;
        if (!previous.empty) {
          finish();
          return;
        }
      }
      const current = await getDoc(doc(db, 'profiles', uid));
      if (!mounted.current) return;
      if (!current.exists()) {
        setMessage('Your account profile is missing. Open your ImbewuField profile before saving a harvest.');
        return;
      }
      const orgId: unknown = current.data().org_id;
      if (orgId != null && typeof orgId !== 'string') {
        setMessage('Your account profile could not be verified.');
        return;
      }
      attempt.sent = true;
      await setDoc(
        row,
        {
          ...attempt.draft,
          logged_at: attempt.loggedAt,
          profile_id: uid,
          org_id: orgId ?? null,
          created_at: serverTimestamp(),
        },
        { merge: true },
      );
      if (mounted.current) finish();
    } catch {
      if (mounted.current)
        setMessage('Couldn’t confirm the save. Check your connection and retry with the same details.');
    } finally {
      savingNow.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.subtitle}>
        Log a harvest
      </Text>
      <Text style={styles.label}>Product</Text>
      <TextInput
        accessibilityLabel="Product"
        value={product}
        editable={!saving}
        onChangeText={setProduct}
        style={styles.input}
        autoCapitalize="sentences"
        returnKeyType="next"
      />
      <Text style={styles.label}>Quantity</Text>
      <TextInput
        accessibilityLabel="Quantity"
        value={quantity}
        editable={!saving}
        onChangeText={setQuantity}
        style={styles.input}
        inputMode="decimal"
      />
      <Text style={styles.label}>Unit</Text>
      <View pointerEvents={saving ? 'none' : 'auto'} style={styles.chips}>
        {recordUnits.map((option) => (
          <Chip
            key={option}
            name={unitLabel(option)}
            selected={unit === option}
            onPress={() => setUnit(option)}
          />
        ))}
      </View>
      {message !== '' && (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {message}
        </Text>
      )}
      <Action
        label={saving ? 'Saving…' : 'Save harvest'}
        main
        disabled={saving}
        onPress={() => {
          void save();
        }}
      />
    </View>
  );
}

export function Production({ db, uid }: Props) {
  const [load, setLoad] = useState<Load<Harvest[]>>({ state: 'loading' });
  const [revision, setRevision] = useState(0);
  const retry = () => setRevision((value) => value + 1);
  useEffect(() => {
    if (!db || !uid) return;
    let active = true;
    setLoad({ state: 'loading' });
    // The owner constraint is required by Firestore. Sorting here keeps older rows without
    // created_at visible too, since Firestore orderBy would exclude missing fields.
    getDocs(query(collection(db, 'production_logs'), where('profile_id', '==', uid)))
      .then((snapshot) => {
        const data = snapshot.docs.flatMap((entry) => {
          const row = entry.data();
          if (row.profile_id !== uid) return [];
          return [
            {
              id: entry.id,
              product:
                typeof row.crop === 'string' && row.crop.trim() ? row.crop : 'Product name unavailable',
              loggedAt: dateMillis(row.logged_at),
              createdAt: dateMillis(row.created_at),
              quantity: storedQuantity(row),
            },
          ];
        });
        data.sort((a, b) => (b.loggedAt || b.createdAt) - (a.loggedAt || a.createdAt));
        if (active) setLoad({ state: 'ready', data });
      })
      .catch(() => {
        if (active) setLoad({ state: 'error' });
      });
    return () => {
      active = false;
    };
  }, [db, uid, revision]);

  return (
    <View style={styles.screen}>
      <Header
        title="Production"
        description="Record what you harvest and check your harvest history."
        refresh={db && uid ? retry : undefined}
      />
      {!db || !uid ? (
        <Message
          text={!uid ? 'Sign in to record and view your harvests.' : 'Account storage is unavailable.'}
        />
      ) : (
        <>
          <HarvestForm db={db} uid={uid} onSaved={retry} />
          <Text accessibilityRole="header" style={styles.subtitle}>
            Harvest history
          </Text>
          {load.state !== 'ready' ? (
            <LoadMessage status={load.state} label="your harvests" retry={retry} />
          ) : load.data.length > 0 ? (
            <View style={styles.card}>
              {load.data.map((harvest) => (
                <View key={harvest.id} style={styles.harvestRow}>
                  <View style={styles.harvestDetails}>
                    <Text style={styles.label}>{harvest.product}</Text>
                    <Text style={styles.body}>
                      {dateLabel(harvest.loggedAt) ?? 'Harvest date unavailable'}
                    </Text>
                  </View>
                  <Text style={styles.amount}>
                    {harvest.quantity
                      ? `${harvest.quantity.quantity.toLocaleString('en-ZA', { maximumSignificantDigits: 21 })} ${unitLabel(harvest.quantity.unit)}`
                      : 'Quantity unavailable'}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Message text="You haven’t recorded any harvests yet." />
          )}
        </>
      )}
    </View>
  );
}

const categoryColors: Record<string, string> = {
  'Property boundary': forest,
  Boundary: forest,
  Water: '#306a88',
  'Water body': '#306a88',
  Pond: '#306a88',
  Pipe: '#306a88',
  Drip: '#306a88',
  Greywater: '#66538a',
  Swale: '#4b8283',
  Fence: '#694d60',
  Access: '#805e3b',
  Path: '#805e3b',
  Driveway: '#805e3b',
  Bedpath: '#805e3b',
  House: '#7f5135',
  Roof: '#7f5135',
  Structure: '#7f5135',
  Cultivation: '#718747',
  'Tree belt': '#548051',
  Windbreak: '#548051',
  'Zone 0': '#a7554c',
  'Zone 1': '#aa6039',
  'Zone 2': '#93803e',
  'Zone 3': '#59834a',
  'Zone 4': '#3c6b8c',
  'Zone 5': '#655787',
};
const ink = (feature: PlanFeature) => categoryColors[feature.category] ?? '#487457';

function PlanDrawing({
  plan,
  selected,
  onSelect,
}: {
  plan: Plan;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const plot = useMemo(() => plotPlan(plan), [plan]);
  if (!plot) return null;
  const priority = { polygon: 0, line: 1, point: 2 };
  const features = [...plot.features].sort((a, b) => priority[a.type] - priority[b.type]);
  return (
    <View style={styles.map}>
      <Svg
        width="100%"
        height={290}
        viewBox={`0 0 ${plot.width} ${plot.height}`}
        preserveAspectRatio="xMidYMid meet"
      >
        {features.map((feature) => {
          const color = ink(feature);
          const strokeWidth = feature.key === selected ? 3.2 : 1.6;
          const onPress = () => onSelect(feature.key);
          if (feature.type === 'point') {
            const [x, y] = feature.paths[0][0];
            return (
              <Circle
                key={feature.key}
                cx={x}
                cy={y}
                r={feature.key === selected ? 6 : 4}
                fill={color}
                stroke="#faf8f1"
                strokeWidth={1}
                onPress={onPress}
              />
            );
          }
          if (feature.type === 'line') {
            return (
              <Polyline
                key={feature.key}
                points={feature.paths[0].map((point) => point.join(',')).join(' ')}
                fill="none"
                stroke={color}
                strokeWidth={strokeWidth + 0.6}
                strokeLinejoin="round"
                strokeLinecap="round"
                onPress={onPress}
              />
            );
          }
          const path = feature.paths
            .map((ring) => `M${ring.map((point) => point.join(',')).join(' L')} Z`)
            .join(' ');
          const boundary = feature.category === 'Boundary' || feature.category === 'Property boundary';
          return (
            <Path
              key={feature.key}
              d={path}
              fillRule="evenodd"
              fill={boundary ? 'none' : color}
              fillOpacity={feature.key === selected ? 0.35 : 0.19}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray={boundary ? '5 4' : undefined}
              onPress={onPress}
            />
          );
        })}
      </Svg>
    </View>
  );
}

function DesignDetails({ plan }: { plan: Plan }) {
  const [selected, setSelected] = useState<string | null>(null);
  const hasMarkers = plan.features.some((feature) => feature.type === 'point');
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.subtitle}>
        {plan.title}
      </Text>
      <Text style={styles.body}>
        {plan.source}
        {plan.updatedAt ? ` · Updated ${dateLabel(plan.updatedAt)}` : ''}
      </Text>
      <PlanDrawing plan={plan} selected={selected} onSelect={setSelected} />
      {hasMarkers && <Text style={styles.body}>Dots show the positions of placed elements.</Text>}
      {plan.summary && <Text style={styles.body}>{plan.summary}</Text>}
      {plan.features.length > 0 && (
        <Text accessibilityRole="header" style={styles.label}>
          Plan features
        </Text>
      )}
      {plan.features.map((feature) => {
        const active = selected === feature.key;
        const details = [
          feature.category !== feature.label ? feature.category : '',
          feature.status,
          feature.measurement,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <Pressable
            key={feature.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => setSelected(active ? null : feature.key)}
            style={[styles.featureRow, active && styles.featureRowSelected]}
          >
            <View style={[styles.featureColor, { backgroundColor: ink(feature) }]} />
            <View style={styles.harvestDetails}>
              <Text style={styles.label}>{feature.label}</Text>
              {details !== '' && <Text style={styles.body}>{details}</Text>}
              {active && feature.note && <Text style={styles.body}>{feature.note}</Text>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Design({ db, uid }: Props) {
  const [load, setLoad] = useState<Load<Plan[]>>({ state: 'loading' });
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const retry = () => setRevision((value) => value + 1);
  useEffect(() => {
    if (!db || !uid) return;
    let active = true;
    setLoad({ state: 'loading' });
    const dataDoc = (key: string) => getDoc(doc(db, 'user_map_data', uid, 'data', key));
    Promise.all([dataDoc('design_canvas'), dataDoc('design'), dataDoc('deleted_sites'), dataDoc('places')])
      .then(([canvas, legacy, deleted, places]) => {
        if (!active) return;
        const data = readPlans(
          canvas.data()?.designCanvasJson,
          legacy.data()?.designJson,
          deleted.data(),
          places.data(),
        );
        setLoad({ state: 'ready', data });
      })
      .catch(() => {
        if (active) setLoad({ state: 'error' });
      });
    return () => {
      active = false;
    };
  }, [db, uid, revision]);
  const plan =
    load.state === 'ready' ? (load.data.find((value) => value.key === selected) ?? load.data[0]) : undefined;

  return (
    <View style={styles.screen}>
      <Header
        title="Garden design"
        description="View garden plans saved to your ImbewuField account."
        refresh={db && uid ? retry : undefined}
      />
      {!db || !uid ? (
        <Message
          text={!uid ? 'Sign in to view your saved garden plans.' : 'Account storage is unavailable.'}
        />
      ) : load.state !== 'ready' ? (
        <LoadMessage status={load.state} label="your garden plans" retry={retry} />
      ) : !plan ? (
        <Message text="There are no garden plans saved to this account yet." />
      ) : (
        <>
          {load.data.length > 1 && (
            <View style={styles.chips}>
              {load.data.map((value) => (
                <Chip
                  key={value.key}
                  name={`${value.title} · ${value.source}`}
                  selected={value.key === plan.key}
                  onPress={() => setSelected(value.key)}
                />
              ))}
            </View>
          )}
          <DesignDetails key={plan.key} plan={plan} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 18, paddingBottom: 28 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headerText: { flex: 1, gap: 6 },
  title: { color: forest, fontSize: 28, fontWeight: '700' },
  subtitle: { color: forest, fontSize: 19, fontWeight: '700' },
  body: { color: muted, fontSize: 14, lineHeight: 21 },
  label: { color: forest, fontSize: 15, fontWeight: '600' },
  amount: { color: forest, fontSize: 15, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  card: {
    backgroundColor: '#fffefa',
    borderWidth: 1,
    borderColor: outline,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  action: {
    borderWidth: 1,
    borderColor: outline,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 13,
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  actionMain: { backgroundColor: forest, borderColor: forest },
  actionText: { color: forest, fontSize: 14, fontWeight: '600' },
  actionMainText: { color: '#ffffff' },
  dimmed: { opacity: 0.6 },
  input: {
    color: forest,
    backgroundColor: '#faf8f1',
    borderWidth: 1,
    borderColor: outline,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    minHeight: 46,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: 'center',
    borderColor: outline,
    borderWidth: 1,
    borderRadius: 22,
  },
  chipSelected: { backgroundColor: forest, borderColor: forest },
  harvestRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: outline,
  },
  harvestDetails: { flex: 1, gap: 2 },
  map: {
    backgroundColor: '#f1f3ea',
    borderColor: outline,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  featureRow: {
    flexDirection: 'row',
    minHeight: 44,
    gap: 10,
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: outline,
  },
  featureRowSelected: { borderColor: forest, backgroundColor: '#edf2e8' },
  featureColor: { width: 10, height: 10, borderRadius: 3 },
});
