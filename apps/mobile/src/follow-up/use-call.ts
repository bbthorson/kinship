import { useCallback } from 'react';
import { telUrl } from '../contacts/format';
import { openUrl } from '../ui/button';
import { useNoteReachedOut } from './provider';

/** Opens the dialer with a number. The user still has to press call there. */
export function useCall(): (contact: { id: string }, number: string) => void {
  const note = useNoteReachedOut();
  return useCallback((contact, number) => void openUrl(telUrl(number)).then((ok) => ok && note(contact.id, 'call')), [note]);
}
