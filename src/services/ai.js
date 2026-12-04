import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';

// Both calls go through Cloud Functions, which hold the Gemini key server-side
// and reject anyone who is not signed in. The Firebase SDK attaches the user's
// ID token automatically.

// Parses the transcript with Gemini AND adds the items to the signed-in user's
// list on the server. Returns the items that were added (with their new ids).
export const interpretVoiceCommand = async (transcript, lang, now) => {
  const call = httpsCallable(functions, 'interpretVoiceCommand');
  const { data } = await call({ transcript, lang, now });
  return Array.isArray(data?.items) ? data.items : [];
};

export const categorizeItem = async (name) => {
  const call = httpsCallable(functions, 'categorizeItem');
  const { data } = await call({ name });
  return data;
};
