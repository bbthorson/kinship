import { z } from 'zod';

export const DidSchema = z.string().regex(/^did:[a-z]+:[a-zA-Z0-9._:%-]+$/, 'not a DID');
