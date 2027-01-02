# ImbewuField for Android and iPhone

React Native and Expo render native screens. `app.json` configures both platforms and the permissions used by the field journal. The native project has a separate lockfile, compiler and tests. The Next.js deployment does not ship the mobile app.

## Run locally

From `mobile/` with Node 24, run `npm ci`. Start with `npx expo start --localhost` and an SDK 58 compatible simulator client. For a connected phone, use `npx expo start` on a trusted network. Use `npm run ios` or `npm run android` with the respective native toolchain for development builds. Expo generates the platform projects locally.

Without Firebase configuration, choose **Use on this phone only**. Local notes can be read by anyone using local mode on that device. They never migrate into a signed-in account. For account builds, set the three public Firebase client values in `.env.local` using `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID` and `EXPO_PUBLIC_FIREBASE_APP_ID`. Use the same Firebase project as the web app. Never include a service account, signing key, provider key or password. The Lima general help action contacts the hosted ImbewuField service only after the user enables it and sends a question. Test it only with an authorised account and allowance.

## Checks

From `mobile/` run:

```sh
npx tsc --noEmit
npm test
npm run course:check
git diff --check
npm run bundle
```

With Firebase CLI and Java 21 available, run the following from the repository root. This uses the checked-in Firestore rules and an isolated demo project.

```sh
firebase emulators:exec --only firestore --project demo-imbewufield-native "node --test mobile/tests/journal.emulator.ts"
```

Run the repository checks in AGENTS.md as well. A successful export only compiles the JavaScript bundles. For an installable internal build, configure the Expo project and signing identities, confirm the application identifiers and set the public Firebase values for the target environment. The `preview` profile in `eas.json` selects internal distribution. Use `eas build --profile preview --platform android` for an APK and `eas build --profile preview --platform ios` for registered iPhones after authorising the source upload. No build automatically submits to a store.

## Test on both platforms

1. Use a test account with saved farms. Check the names against the web app. In airplane mode create a weather observation with a photo and optional GPS. With permissions denied, a text note should still save.
2. Force quit and reopen in airplane mode. Expand the saved note. Check the photo, position and farm. Close and reopen local mode separately. There must be no account records in it.
3. Reconnect and tap **Sync now**. Interrupt a transfer and retry. Open the same account on a second device and confirm one copy. Check that a different account cannot see the farm, thumbnail or text.
4. Check that a harvest matches the saved quantity and unit on the web. Compare a saved plan with its Studio source. The mobile drawing is a read-only schematic.
5. Open an introductory lesson offline, switch between English and isiZulu, and try a practice question. Only the introductory module is bundled. Translations retain the review status of their source. Regenerate after approved source changes with `node learn/generate-course.mjs`.

## Data boundaries

SQLite stores each immutable note with its compressed JPEG and optional GPS point in one row. The key includes the Firebase project and UID, or a separate local profile. Authentication persistence uses the device secure store. Signing out hides account rows and retains pending work. The journal database relies on device storage protection. An unsynced or local-only note can be lost when the app is removed.

The app reads saved places from `user_map_data/{uid}/data/places`. Each signed-in field note gets its own `mobile_note_v1_<uuid>` document under the same owner's data collection. A transaction checks for an identical existing entry before acknowledging a retry. Page through new entries by server commit time and document ID. Advance the per-account cursor only after local storage succeeds. Browser journal data remains separate. Plans and harvests use the existing cloud formats. No native action writes a garden layout.

## Remaining release work

Test account switching, revocation and storage failures on physical phones. Validate Android camera recovery after process recreation, offline app restarts, location permissions, low storage and device backup behaviour. Confirm production signing, store privacy disclosures and application identifiers before distribution. The full curriculum and media downloads, Studio editing, financial records and site-specific Lima advice still need native integration.
