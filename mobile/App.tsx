import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { openDatabaseSync } from 'expo-sqlite';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import {
  BookOpen,
  ChartNoAxesColumn,
  ChevronLeft,
  CircleUserRound,
  Layers,
  LogOut,
  MessageCircle,
  NotebookPen,
  Sprout,
} from 'lucide-react-native';
import { accountKey, auth, db, refresh } from './cloud';
import { openJournal } from './store';
import { Button, cream, green, Hills, muted, s, serif } from './ui';
import Compose from './Compose';
import FieldBook from './FieldBook';
import Learn from './learn/Learn';
import Lima from './Lima';
import { Production, Design } from './records';

const pages = {
  Journal: NotebookPen,
  Harvest: ChartNoAxesColumn,
  Plans: Layers,
  Learn: BookOpen,
  Lima: MessageCircle,
};
type Tab = keyof typeof pages;
const tabs = Object.keys(pages) as Tab[];

function Brand() {
  return (
    <View style={[s.row, { gap: 7 }]}>
      <Sprout color={green} size={27} strokeWidth={2.2} />
      <Text style={{ fontFamily: serif, fontSize: 23, color: green, letterSpacing: -0.6 }}>ImbewuField</Text>
    </View>
  );
}

function SignIn({ local }: { local: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  async function submit() {
    if (!auth || busy) return;
    wait(true);
    warn('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch {
      warn('Could not sign in. Check your connection, email and password.');
    } finally {
      wait(false);
    }
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 22, alignSelf: 'center', width: '100%', maxWidth: 540, gap: 16 }}
    >
      <Brand />
      <View
        style={{ backgroundColor: green, borderRadius: 24, minHeight: 211, padding: 23, overflow: 'hidden' }}
      >
        <Hills />
        <Text style={{ fontFamily: serif, fontSize: 36, color: cream, lineHeight: 43 }}>
          Field notes,{'\n'}even offline.
        </Text>
      </View>
      {auth ? (
        <>
          <Text style={s.h2}>Sign in to your farm</Text>
          <TextInput
            autoCapitalize="none"
            style={s.input}
            accessibilityLabel="Email address"
            placeholder="Email address"
            placeholderTextColor={muted}
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={s.input}
            secureTextEntry
            autoCapitalize="none"
            accessibilityLabel="Password"
            placeholder="Password"
            placeholderTextColor={muted}
            autoComplete="current-password"
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={submit}
          />
          {!!error && (
            <Text accessibilityRole="alert" style={s.warn}>
              {error}
            </Text>
          )}
          <Button
            title={busy ? 'Signing in…' : 'Sign in'}
            disabled={busy || !email.trim() || !password}
            onPress={submit}
          />
        </>
      ) : (
        <Text style={s.body}>This build is set up for local fieldwork. Account access is unavailable.</Text>
      )}
      <Button title="Use on this phone only" kind="light" onPress={local} disabled={busy} />
      <Text style={s.meta}>
        Local notes stay on this phone, separate from your account. Anyone using local mode on this phone can
        see them.
      </Text>
    </ScrollView>
  );
}

const storage = openDatabaseSync('imbewu-field-v1.db');
function Book({ user, exit }: { user: User | null; exit: () => void }) {
  const [journal] = useState(() =>
    openJournal(
      {
        run: (sql, ...values) => {
          storage.runSync(sql, ...values);
        },
        rows: <T,>(sql: string, ...values: (string | number)[]) => storage.getAllSync<T>(sql, ...values),
      },
      accountKey(user),
    ),
  );
  const [page, go] = useState<Tab | 'Note' | 'Account'>('Journal');
  const [busy, wait] = useState(false);
  const [error, warn] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const active = useRef(false);
  const running = useRef(false);
  const queued = useRef(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  function navigate(next: typeof page) {
    scroll.current?.scrollTo({ y: 0, animated: false });
    go(next);
  }
  async function sync() {
    if (!user || !active.current) return;
    if (running.current) {
      queued.current = true;
      return;
    }
    running.current = true;
    wait(true);
    warn(false);
    try {
      await refresh(user, journal, () => active.current);
      if (journal.total(true) > 0) queued.current = true;
    } catch {
      warn(true);
    } finally {
      running.current = false;
      wait(false);
      if (queued.current && active.current) {
        queued.current = false;
        void sync();
      }
    }
  }
  useEffect(() => {
    active.current = true;
    if (!user)
      return () => {
        active.current = false;
      };
    void sync();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sync();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && !running.current && journal.total(true)) void sync();
    }, 60000);
    return () => {
      active.current = false;
      clearInterval(timer);
      listener.remove();
    };
  }, [user, journal]);
  const props = { db: user ? db : null, uid: user?.uid ?? null };
  return (
    <View style={{ flex: 1 }}>
      <View
        style={[
          s.row,
          {
            alignSelf: 'center',
            width: '100%',
            maxWidth: 620,
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingVertical: 8,
          },
        ]}
      >
        {page === 'Account' ? (
          <Button icon={ChevronLeft} title="Journal" kind="bare" onPress={() => navigate('Journal')} />
        ) : (
          <Brand />
        )}
        {page !== 'Note' && page !== 'Account' && (
          <Pressable
            accessibilityLabel="Account"
            accessibilityRole="button"
            onPress={() => navigate('Account')}
            style={{
              width: 44,
              height: 44,
              backgroundColor: '#e5ede3',
              borderRadius: 22,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <CircleUserRound size={24} color={green} />
          </Pressable>
        )}
      </View>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 10,
          paddingBottom: 36,
          width: '100%',
          alignSelf: 'center',
          maxWidth: 620,
        }}
      >
        {page === 'Journal' && (
          <FieldBook
            journal={journal}
            busy={busy}
            error={error}
            signed={!!user}
            sync={sync}
            create={() => navigate('Note')}
          />
        )}
        {page === 'Note' && (
          <Compose
            farms={journal.farms()}
            online={!!user}
            close={() => navigate('Journal')}
            save={(entry) => {
              journal.save(entry);
              navigate('Journal');
              void sync();
            }}
          />
        )}
        {page === 'Learn' && <Learn />}
        {page === 'Plans' && <Design {...props} />}
        {page === 'Harvest' && <Production {...props} />}
        {page === 'Lima' && <Lima user={user} />}
        {page === 'Account' && (
          <View style={s.flow}>
            <Text style={s.h1}>{user ? 'Your account' : 'Local journal'}</Text>
            <Text style={s.body}>
              {user?.email ?? 'Notes here stay on this phone and are visible to anyone using local mode.'}
            </Text>
            {user && (
              <>
                <Text style={s.meta}>
                  Signing out keeps your field notes on this phone for the next time you sign in. Pending
                  notes need a connection before they are available on another phone.
                </Text>
                <Text style={s.h2}>Saved farms</Text>
                {journal.farms().map((farm) => (
                  <Text key={farm.id} style={s.body}>
                    {farm.name}
                  </Text>
                ))}
                {!journal.farms().length && <Text style={s.meta}>No saved farms loaded.</Text>}
              </>
            )}
            {logoutError && <Text style={s.warn}>Could not sign out. Please try again.</Text>}
            <Button
              icon={LogOut}
              title={user ? 'Sign out' : 'Return to sign in'}
              kind="light"
              onPress={async () => {
                if (!user || !auth) return exit();
                try {
                  await signOut(auth);
                } catch {
                  setLogoutError(true);
                }
              }}
            />
          </View>
        )}
      </ScrollView>
      {page !== 'Note' && (
        <View style={{ backgroundColor: 'white', borderTopColor: '#dfe6dc', borderTopWidth: 1 }}>
          <View
            style={{
              flexDirection: 'row',
              alignSelf: 'center',
              width: '100%',
              maxWidth: 620,
              paddingVertical: 8,
            }}
          >
            {tabs.map((tab) => {
              const Icon = pages[tab],
                selected = tab === page;
              return (
                <Pressable
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => navigate(tab)}
                  style={{ flex: 1, alignItems: 'center', gap: 4 }}
                >
                  <View
                    style={{
                      borderRadius: 18,
                      backgroundColor: selected ? '#deeedd' : 'transparent',
                      paddingHorizontal: 14,
                      paddingVertical: 5,
                    }}
                  >
                    <Icon color={selected ? green : muted} size={22} />
                  </View>
                  <Text
                    style={{
                      fontSize: 12,
                      color: selected ? green : muted,
                      fontWeight: selected ? '700' : '500',
                    }}
                  >
                    {tab}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(auth ? undefined : null);
  const [local, useLocal] = useState(false);
  useEffect(
    () =>
      auth
        ? onAuthStateChanged(auth, (u) => {
            useLocal(false);
            setUser(u);
          })
        : undefined,
    [],
  );
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: cream }}>
        <StatusBar barStyle="dark-content" />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {user === undefined ? (
            <ActivityIndicator accessibilityLabel="Opening your journal" color={green} />
          ) : user || local ? (
            <Book key={accountKey(user)} user={user} exit={() => useLocal(false)} />
          ) : (
            <SignIn local={() => useLocal(true)} />
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
