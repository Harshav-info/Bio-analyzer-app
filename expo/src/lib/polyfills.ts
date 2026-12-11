// Web: intentionally empty.
// Browsers already provide a spec-compliant URL implementation. Loading
// react-native-url-polyfill on web would replace it and break
// URL.createObjectURL, which the document picker and file exports rely on.
export {};
