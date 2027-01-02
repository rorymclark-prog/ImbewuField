import React, { useState } from 'react';
import { Alert, Image, Pressable, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Location from 'expo-location';
import { randomUUID } from 'expo-crypto';
import { Camera, Check, LocateFixed, Image as Gallery, Trash2 } from 'lucide-react-native';
import { categories, photoLimit, type Entry, type Farm, type Point } from './field.ts';
import { Button, green, s } from './ui';

async function resize(asset: ImagePicker.ImagePickerAsset) {
  // Re-encode without the original EXIF location. GPS is a separate choice.
  const context = ImageManipulator.manipulate(asset.uri);
  const max = Math.min(960, Math.max(asset.width, asset.height));
  if (max > 0) context.resize(asset.width >= asset.height ? { width: max } : { height: max });
  const image = await context.renderAsync();
  try {
    for (const compress of [0.72, 0.48, 0.28]) {
      const result = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
      if (result.base64 && result.base64.length <= photoLimit) return result.base64;
    }
    throw Error('Photo too large');
  } finally {
    image.release();
    context.release();
  }
}

export default function Compose({
  farms,
  save,
  close,
  online,
}: {
  farms: Farm[];
  save: (e: Entry) => void;
  close: () => void;
  online: boolean;
}) {
  const [farm, pick] = useState<Farm | null>(null);
  const [category, choose] = useState<Entry['category']>('other');
  const [note, write] = useState('');
  const [gps, pin] = useState<Point | null>(null);
  const [jpeg, attach] = useState<string | null>(null);
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const [id] = useState(() => randomUUID());
  async function photo(camera: boolean) {
    wait(true);
    warn('');
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        warn('Camera access is off. Choose an existing photo or allow the camera in Settings.');
        return;
      }
      const result = await (camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)({
        mediaTypes: ['images'],
        exif: false,
      });
      if (!result.canceled) attach(await resize(result.assets[0]));
    } catch {
      warn('Could not attach the photo. Try a smaller picture or save a text note.');
    } finally {
      wait(false);
    }
  }
  async function locate() {
    wait(true);
    warn('');
    try {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) {
        warn('Location access is off. You can save without a position.');
        return;
      }
      // A missing satellite fix should never trap the farmer on this screen.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const fix = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('GPS timeout')), 20000);
      });
      const { coords } = await Promise.race([fix, deadline]).finally(() => clearTimeout(timer));
      pin({ lat: coords.latitude, lon: coords.longitude });
    } catch {
      warn('Could not get GPS. Try outside or save without a position.');
    } finally {
      wait(false);
    }
  }
  function submit() {
    try {
      save({ id, farm, category, note: note.trim(), time: Date.now(), gps, jpeg });
    } catch {
      warn('This note has not been saved. Check free space and try again.');
    }
  }
  function cancel() {
    if (!note && !gps && !jpeg) return close();
    Alert.alert('Discard this note?', 'Your unsaved changes will be lost.', [
      { text: 'Keep writing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: close },
    ]);
  }
  return (
    <View style={s.flow}>
      <Text style={s.h1}>New field note</Text>
      {farms.length > 0 && (
        <>
          <Text style={s.label}>Where?</Text>
          <View style={s.wrap}>
            {[null, ...farms].map((f) => (
              <Button
                key={JSON.stringify(f?.id ?? null)}
                title={f?.name ?? 'No farm'}
                kind={f?.id === farm?.id ? 'primary' : 'light'}
                onPress={() => pick(f)}
              />
            ))}
          </View>
        </>
      )}
      <Text style={s.label}>Activity</Text>
      <View style={s.wrap}>
        {(Object.keys(categories) as Entry['category'][]).map((c) => (
          <Pressable
            key={c}
            accessibilityRole="radio"
            accessibilityState={{ checked: category === c }}
            onPress={() => choose(c)}
            style={{
              backgroundColor: c === category ? green : '#e6eee6',
              borderRadius: 24,
              paddingHorizontal: 14,
              minHeight: 44,
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontWeight: '500', fontSize: 15, color: c === category ? 'white' : green }}>
              {categories[c]}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        style={[s.input, { minHeight: 122, textAlignVertical: 'top' }]}
        accessibilityLabel="Field note"
        placeholderTextColor="#657669"
        placeholder="What did you notice or do?"
        multiline
        maxLength={2000}
        value={note}
        onChangeText={write}
      />
      {jpeg ? (
        <>
          <Image
            accessibilityLabel="Attached photo"
            source={{ uri: 'data:image/jpeg;base64,' + jpeg }}
            style={{ width: '100%', height: 216, borderRadius: 14, backgroundColor: '#eef1eb' }}
            resizeMode="contain"
          />
          <Button title="Remove photo" kind="light" onPress={() => attach(null)} icon={Trash2} />
        </>
      ) : (
        <View style={s.wrap}>
          <Button title="Camera" icon={Camera} kind="light" disabled={busy} onPress={() => photo(true)} />
          <Button title="Photos" icon={Gallery} kind="light" disabled={busy} onPress={() => photo(false)} />
        </View>
      )}
      {gps && (
        <Text style={s.meta}>
          {gps.lat.toFixed(5)}, {gps.lon.toFixed(5)}
        </Text>
      )}
      <Button
        title={gps ? 'Remove position' : 'Add current GPS position'}
        icon={LocateFixed}
        kind="light"
        disabled={busy}
        onPress={() => (gps ? pin(null) : locate())}
      />
      {error && (
        <Text accessibilityRole="alert" style={s.warn}>
          {error}
        </Text>
      )}
      <Text style={s.meta}>
        {online
          ? 'Saved on this phone first. The note and any photo or GPS position sync to your private account when connected.'
          : 'Saved only on this phone. Signing in later will not upload local notes.'}
      </Text>
      <Button
        title={busy ? 'Please wait…' : 'Save note'}
        icon={Check}
        disabled={busy || !(jpeg || note.trim())}
        onPress={submit}
      />
      <Button title="Cancel" kind="bare" onPress={cancel} />
    </View>
  );
}
