import { PermissionsAndroid } from 'react-native';

/**
 * Reading and changing are two permissions, checked apart. `expo-contacts`
 * treats them as one, so someone who only allowed reading would see no contacts.
 */
const { READ_CONTACTS, WRITE_CONTACTS } = PermissionsAndroid.PERMISSIONS;

export type Answer = 'granted' | 'denied' | 'never';

const ask = async (permission: typeof READ_CONTACTS | typeof WRITE_CONTACTS): Promise<Answer> => {
  const { GRANTED, NEVER_ASK_AGAIN } = PermissionsAndroid.RESULTS;
  const result = await PermissionsAndroid.request(permission);
  return result === GRANTED ? 'granted' : result === NEVER_ASK_AGAIN ? 'never' : 'denied';
};

export const canRead = (): Promise<boolean> => PermissionsAndroid.check(READ_CONTACTS);
export const askToRead = (): Promise<Answer> => ask(READ_CONTACTS);
/** Android usually grants this without asking once reading is allowed, so the app has to say what it does. */
export const askToWrite = (): Promise<Answer> => ask(WRITE_CONTACTS);
