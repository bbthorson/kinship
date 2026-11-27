import { z } from 'zod';

/**
 * Decks ship with the app; records only reference `deck/card` ids. So keep ids
 * stable. A card's wording can change, but an id once shipped is never
 * reused for a different question.
 *
 * Kinds:
 * - talk: an open prompt to discuss together. Nothing is recorded but "done".
 * - reveal: each writes an answer, sealed until both have answered.
 * - guess: each picks their own answer and guesses the other's, sealed until
 *   both have answered, then scored.
 */
const IdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);

export const CardSchema = z.discriminatedUnion('kind', [
  z.object({ id: IdSchema, kind: z.literal('talk'), prompt: z.string().min(1) }),
  z.object({ id: IdSchema, kind: z.literal('reveal'), prompt: z.string().min(1) }),
  z.object({
    id: IdSchema,
    kind: z.literal('guess'),
    prompt: z.string().min(1),
    options: z.array(z.string().min(1)).min(2).max(6),
  }),
]);
export type Card = z.infer<typeof CardSchema>;

export const DeckSchema = z.object({
  id: IdSchema,
  title: z.string().min(1),
  blurb: z.string().min(1),
  cards: z.array(CardSchema).min(1),
});
export type Deck = z.infer<typeof DeckSchema>;

const raw: Deck[] = [
  {
    id: 'inner-world',
    title: 'Inner world',
    blurb: 'What goes on inside each of you.',
    cards: [
      { id: 'free-saturday', kind: 'guess', prompt: 'A free Saturday with no plans. What do you reach for first?', options: ['Sleeping in', 'Getting outside', 'Seeing friends', 'A project at home'] },
      { id: 'compliment', kind: 'guess', prompt: 'Which compliment lands hardest for you?', options: ["That I'm thoughtful", "That I'm capable", "That I'm funny", 'That I look good'] },
      { id: 'stress-helps', kind: 'guess', prompt: "When you're stressed, what helps most?", options: ['Space to myself', 'A long hug', 'Talking it through', 'A good distraction'] },
      { id: 'get-better', kind: 'guess', prompt: 'Which of these would you most like to get better at?', options: ['Saying no', 'Asking for help', 'Resting without guilt', "Starting before I'm ready"] },
      { id: 'quietly-proud', kind: 'reveal', prompt: "What's something you've been quietly proud of lately?" },
      { id: 'carrying', kind: 'reveal', prompt: "What's a worry you've been carrying that I might not know about?" },
      { id: 'needed-as-kid', kind: 'talk', prompt: 'What did you need more of as a kid, and do you still look for it now?' },
      { id: 'shaped-you', kind: 'talk', prompt: 'Who, apart from me, has shaped how you see the world the most?' },
    ],
  },
  {
    id: 'everyday-us',
    title: 'Everyday us',
    blurb: 'The small, ordinary stuff that adds up.',
    cards: [
      { id: 'best-morning', kind: 'guess', prompt: "What's your ideal start to a weekday morning with me?", options: ['Quiet coffee together', 'A quick hug and go', 'Talking through the day', 'Our own routines'] },
      { id: 'hard-day', kind: 'guess', prompt: 'After a hard day, what do you want from me first?', options: ['Ask me about it', 'Feed me', 'Let me be for a bit', 'Make me laugh'] },
      { id: 'shown-love', kind: 'guess', prompt: 'On an ordinary day, how do you most like to be shown love?', options: ['Kind words', 'A hand on my back', 'You doing a task for me', 'Time with no phones'] },
      { id: 'small-thing', kind: 'reveal', prompt: "What's a small thing I do that makes your day better?" },
      { id: 'trade-chore', kind: 'reveal', prompt: "Which chore would you happily trade away forever, and what would you take on instead?" },
      { id: 'doesnt-matter', kind: 'reveal', prompt: "What's something we bicker about that doesn't actually matter to you?" },
      { id: 'looked-after', kind: 'talk', prompt: 'When did you last feel really looked after by me?' },
      { id: 'keep-ritual', kind: 'talk', prompt: "What's a little ritual of ours you'd want to keep for decades?" },
    ],
  },
  {
    id: 'dreams-ahead',
    title: 'Dreams ahead',
    blurb: 'Where you each want to go.',
    cards: [
      { id: 'pick-trip', kind: 'guess', prompt: 'Pick the trip.', options: ["A city we've never seen", 'A cabin with no signal', 'A beach and a stack of books', 'Somewhere near family'] },
      { id: 'money-year', kind: 'guess', prompt: 'If money stopped mattering for a year, what would you do first?', options: ['Travel', 'Learn something new', 'Build something', 'Give a lot of it away'] },
      { id: 'milestone', kind: 'guess', prompt: 'Which milestone feels most exciting right now?', options: ['A home of our own', 'A big trip', 'A change of work', 'Something with family'] },
      { id: 'ten-years', kind: 'reveal', prompt: 'Where do you picture us living in ten years?' },
      { id: 'lost-dream', kind: 'reveal', prompt: "What's a dream you let go of that you might want back?" },
      { id: 'growing-old', kind: 'reveal', prompt: "Describe one scene of us growing old together." },
      { id: 'ordinary-tuesday', kind: 'talk', prompt: 'What would a perfect ordinary Tuesday look like five years from now?' },
      { id: 'try-this-year', kind: 'talk', prompt: "What's something you'd like us to try together this year?" },
    ],
  },
  {
    id: 'way-back',
    title: 'Way back when',
    blurb: 'Where you each came from, and where you began.',
    cards: [
      { id: 'first-months', kind: 'guess', prompt: 'Which part of our first months together do you think about most?', options: ['Our first date', 'Our first trip', 'Our first real argument', 'A quiet night in'] },
      { id: 'at-school', kind: 'guess', prompt: 'What kind of kid were you at school?', options: ['The quiet one', 'The class clown', 'Always in trouble', "The teacher's favourite"] },
      { id: 'want-to-be', kind: 'reveal', prompt: 'What did you want to be when you were ten?' },
      { id: 'first-noticed', kind: 'reveal', prompt: 'What did you first notice about me?' },
      { id: 'teen-song', kind: 'reveal', prompt: "What's a song that takes you straight back to being a teenager?" },
      { id: 'traditions', kind: 'talk', prompt: "What's a family tradition you'd want to keep, and one you'd happily drop?" },
      { id: 'surprised-self', kind: 'talk', prompt: "Tell me about a time you surprised yourself." },
      { id: 'home-smell', kind: 'talk', prompt: 'What smell or sound means "home" from when you were growing up?' },
    ],
  },
];

export const DECKS: readonly Deck[] = z.array(DeckSchema).parse(raw);

export function findCard(deckId: string, cardId: string): { deck: Deck; card: Card } | undefined {
  const deck = DECKS.find((d) => d.id === deckId);
  const card = deck?.cards.find((c) => c.id === cardId);
  return deck && card ? { deck, card } : undefined;
}
