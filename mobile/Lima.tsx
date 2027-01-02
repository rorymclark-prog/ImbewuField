import React, { useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { MessageCircle, Send } from 'lucide-react-native';
import type { User } from 'firebase/auth';
import { auth } from './cloud';
import { Button, green, s } from './ui';

export default function Lima({ user }: { user: User | null }) {
  const [question, write] = useState('');
  const [reply, show] = useState('');
  const [busy, wait] = useState(false);
  const [enabled, toggle] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function ask() {
    if (!user || auth?.currentUser !== user || !enabled || request.current || !question.trim()) return;
    wait(true);
    show('');
    const controller = new AbortController();
    request.current = controller;
    try {
      const token = await user.getIdToken();
      if (auth.currentUser !== user || controller.signal.aborted) return;
      const res = await fetch('https://imbewufield.vercel.app/api/chat', {
        method: 'POST',
        signal: controller.signal,
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: question.trim() }],
          adviceContext: { mode: 'general-help' },
        }),
      });
      if (!res.ok || res.headers.get('X-Imbewu-Advice-Mode') !== 'general-help') throw Error();
      const text = await res.text();
      if (!text.trim()) throw Error();
      if (auth.currentUser === user && !controller.signal.aborted) show(text);
    } catch {
      if (!controller.signal.aborted)
        show(
          'No answer received. Check your connection and account allowance. A request may already have used credit.',
        );
    } finally {
      request.current = null;
      wait(false);
    }
  }
  return (
    <View style={s.flow}>
      <MessageCircle size={34} color={green} />
      <Text style={s.h1}>Ask Lima</Text>
      <Text style={s.body}>
        Get help using ImbewuField. Ask about the app or privacy settings. Leave personal information and farm
        details out of your question.
      </Text>
      {!user ? (
        <Text style={s.meta}>Sign in to use Lima. You need an internet connection.</Text>
      ) : (
        <>
          <Text style={s.meta}>
            Only your question is sent to Lima. Field notes, photos and locations stay out of the
            conversation. Each question may use your AI allowance.
          </Text>
          {!enabled ? (
            <Button title="Enable Lima for this visit" onPress={() => toggle(true)} />
          ) : (
            <>
              <TextInput
                style={[s.input, { minHeight: 108, textAlignVertical: 'top' }]}
                maxLength={1000}
                multiline
                editable={!busy}
                value={question}
                onChangeText={write}
                accessibilityLabel="Question for Lima"
                placeholder="How do I use the app?"
                placeholderTextColor="#657669"
              />
              <Button
                title={busy ? 'Asking…' : 'Send question'}
                icon={Send}
                onPress={ask}
                disabled={busy || !question.trim()}
              />
              {!!reply && (
                <View style={s.card}>
                  <Text selectable style={s.body}>
                    {reply}
                  </Text>
                </View>
              )}
              <Button
                kind="bare"
                title="Turn off and clear"
                onPress={() => {
                  request.current?.abort();
                  toggle(false);
                  write('');
                  show('');
                }}
              />
            </>
          )}
        </>
      )}
    </View>
  );
}
