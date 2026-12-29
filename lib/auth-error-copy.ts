// Sign-in guidance is UI copy, separate from the reviewed learning dictionaries.
export const GOOGLE_SIGN_IN_FAILURE: Readonly<Record<string, string>> = {
  en: 'Google sign-in failed. Try again with the Google account you used for ImbewuField.',
  zu: 'Ukungena nge-Google kwehlulekile. Zama futhi nge-akhawunti ye-Google oyisebenzise ku-ImbewuField.',
  st: 'Ho kena ka Google ho hlolehile. Leka hape ka akhaonto ya Google eo o e sebedisitseng ho ImbewuField.',
  ts: 'Ku nghena hi Google swi tsandzile. Ringeta nakambe hi akhawunti ya Google leyi u yi tirhiseke eka ImbewuField.',
  ve: 'U dzhena nga Google zwo kundelwa. Lingedzani hafhu nga akhaunthu ya Google ye na i shumisa kha ImbewuField.',
  af: 'Google-aanmelding het misluk. Probeer weer met die Google-rekening wat jy vir ImbewuField gebruik het.',
  xh: 'Ukungena ngoGoogle akuphumelelanga. Zama kwakhona ngeakhawunti kaGoogle oyisebenzise kwi-ImbewuField.',
  tn: 'Go tsena ka Google go retetse. Leka gape ka akhaonto ya Google e o e dirisitseng mo ImbewuField.',
  nso: 'Go tsena ka Google go paletšwe. Leka gape ka akhaonte ya Google yeo o e šomišitšego go ImbewuField.',
  nr: 'Ukungena nge-Google akukaphumeleli. Linga godu nge-akhawunti ye-Google oyisebenzise ku-ImbewuField.',
  ss: 'Kungena nge-Google kwehlulekile. Yetama futsi nge-akhawunti ye-Google loyisebentise ku-ImbewuField.',
};

// Exact auth-source identities are shared by login and account recovery.
export const AUTH_ERROR_KEYS: Record<string, string> = {
  'That doesn\'t look like a valid email address.': 'loginErrorInvalidEmail',
  'This account has been disabled.': 'loginErrorAccountDisabled',
  'No account found with that email.': 'loginErrorAccountNotFound',
  'Incorrect password — try again.': 'loginErrorWrongPassword',
  'Email or password is incorrect.': 'loginErrorInvalidCredentials',
  'An account with that email already exists.': 'loginErrorEmailInUse',
  'Choose a stronger password (at least 6 characters).': 'loginErrorWeakPassword',
  'Too many attempts — wait a moment and try again.': 'loginErrorTooManyAttempts',
  'Network error — check your connection.': 'loginErrorNetwork',
  'Sign-in was cancelled.': 'loginErrorCancelled',
  'An account already exists with this email using a different sign-in method.': 'loginErrorDifferentProvider',
  'Email and password sign-in is disabled for this app. The app administrator needs to enable it.': 'loginErrorEmailDisabled',
  'Google sign-in is disabled for this app. The app administrator needs to enable it.': 'loginErrorGoogleDisabled',
  'Your browser blocked Google sign-in. Allow popups for this site and try again, or open it in Safari / Chrome.': 'loginErrorPopupBlocked',
  'This web address isn\'t authorised for Google sign-in yet. Use email + password for now.': 'loginErrorDomainNotAuthorised',
  'This browser blocks the storage Google sign-in needs — open the site in Chrome or Safari.': 'loginErrorStorageBlocked',
  'Firebase is not configured yet — running in sample mode.': 'loginErrorBackendSampleMode',
  'Firebase is not configured yet.': 'loginErrorBackendUnavailable',
  'Google sign-in won\'t open inside this in-app browser. Open imbewufield.vercel.app in Chrome or Safari, or sign in with email + password here.': 'loginErrorGoogleEmbedded',
};
