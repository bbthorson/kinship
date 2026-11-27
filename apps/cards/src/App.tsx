import { useCallback, useEffect, useRef, useState } from 'react';
import { DECKS } from './decks';
import {
  deriveGame,
  drawCard,
  type GameState,
  type GuessAnswer,
  loveMapScore,
  markDone,
  nextCard,
  revealReady,
  type RevealAnswer,
  type Round,
  submitAnswer,
} from './game';
import type { PairStore, SecretStore } from './store';

interface Props {
  store: PairStore;
  secrets: SecretStore;
  names: Record<string, string>;
  dev?: { as: string; reset: () => void };
}

function useGame(store: PairStore, secrets: SecretStore) {
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = useRef(false);

  const reload = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      let game = await deriveGame(store, await store.list());
      // Reveal my sealed answers as soon as my partner has sealed theirs.
      if (game.pendingReveals.length && (await revealReady(store, secrets, game.pendingReveals)) > 0) {
        game = await deriveGame(store, await store.list());
      }
      setState(game);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      loading.current = false;
    }
  }, [store, secrets]);

  useEffect(() => {
    void reload();
    return store.watch(() => void reload());
  }, [store, reload]);

  return { state, error, reload };
}

export function App({ store, secrets, names, dev }: Props) {
  const { state, error, reload } = useGame(store, secrets);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const me = names[store.self] ?? 'You';
  const partner = names[store.partner] ?? 'your partner';

  const act = async (f: () => Promise<unknown>) => {
    await f();
    await reload();
  };

  const draw = (deckId: string) =>
    act(async () => {
      const card = state && nextCard(deckId, state.rounds);
      if (!card) return;
      const ref = await drawCard(store, deckId, card.id);
      setOpenKey(`${ref.author} ${ref.rkey}`);
    });

  const rounds = state?.rounds ?? [];
  const open = rounds.find((r) => r.key === openKey);
  const yourTurn = rounds.filter((r) => !r.done && r.status === 'answer');
  const inPlay = rounds.filter((r) => !r.done && r.status !== 'answer');
  const done = rounds.filter((r) => r.done);
  const score = loveMapScore(rounds);

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>Between Us</h1>
          <p className="muted">
            {me} &amp; {partner}
          </p>
        </div>
        {score.total > 0 && (
          <div className="score" title="Guess cards where each of you picked the other's answer">
            <span className="score-n">
              {score.mine}/{score.total}
            </span>
            <span className="muted small">you know {partner}</span>
            <span className="score-n">
              {score.theirs}/{score.total}
            </span>
            <span className="muted small">{partner} knows you</span>
          </div>
        )}
      </header>

      {error && <p className="error">{error}</p>}

      {open ? (
        <RoundView key={open.key} round={open} me={me} partner={partner} onClose={() => setOpenKey(null)}
          onAnswer={(a) => act(() => submitAnswer(store, secrets, open, a))}
          onDone={() => act(async () => { await markDone(store, open); setOpenKey(null); })} />
      ) : (
        <>
          {yourTurn.length > 0 && (
            <section>
              <h2>Your turn</h2>
              <RoundList rounds={yourTurn} partner={partner} onOpen={setOpenKey} />
            </section>
          )}

          <section>
            <h2>Draw a card</h2>
            <div className="decks">
              {DECKS.map((d) => {
                const left = d.cards.length - rounds.filter((r) => r.deckId === d.id).length;
                return (
                  <button key={d.id} className="deck" disabled={!state || left === 0} onClick={() => void draw(d.id)}>
                    <span className="deck-title">{d.title}</span>
                    <span className="muted small">{d.blurb}</span>
                    <span className="small deck-left">{left === 0 ? 'All drawn' : `${left} left`}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {inPlay.length > 0 && (
            <section>
              <h2>In play</h2>
              <RoundList rounds={inPlay} partner={partner} onOpen={setOpenKey} />
            </section>
          )}
          {done.length > 0 && (
            <section>
              <h2>Talked about</h2>
              <RoundList rounds={done} partner={partner} onOpen={setOpenKey} />
            </section>
          )}
        </>
      )}

      {dev && (
        <footer className="dev small">
          Dev transport. Playing as <b>{me}</b>. Open{' '}
          <a href={`?as=${dev.as === 'alice' ? 'bob' : 'alice'}`} target="_blank" rel="noreferrer">
            {partner}'s view
          </a>{' '}
          in another tab.{' '}
          <button className="link" onClick={() => { dev.reset(); setOpenKey(null); void reload(); }}>
            Reset
          </button>
        </footer>
      )}
    </div>
  );
}

const STATUS_LABEL = (r: Round, partner: string): string => {
  if (r.done) return 'Done';
  switch (r.status) {
    case 'talk': return 'Talk about it';
    case 'answer': return r.partnerAnswered ? `${partner} answered` : 'Answer';
    case 'waiting': return `Waiting for ${partner}`;
    case 'revealing': return 'Revealing…';
    case 'revealed': return 'Revealed';
  }
};

function RoundList({ rounds, partner, onOpen }: { rounds: Round[]; partner: string; onOpen: (k: string) => void }) {
  return (
    <ul className="rounds">
      {rounds.map((r) => (
        <li key={r.key}>
          <button className="round-row" onClick={() => onOpen(r.key)}>
            <span className="kind">{r.card.kind}</span>
            <span className="round-prompt">{r.card.prompt}</span>
            <span className={`status status-${r.done ? 'done' : r.status}`}>{STATUS_LABEL(r, partner)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

interface RoundViewProps {
  round: Round;
  me: string;
  partner: string;
  onClose: () => void;
  onAnswer: (a: GuessAnswer | RevealAnswer) => Promise<void>;
  onDone: () => Promise<void>;
}

function RoundView({ round, me, partner, onClose, onAnswer, onDone }: RoundViewProps) {
  const { card } = round;
  const [self, setSelf] = useState<number | null>(null);
  const [guess, setGuess] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try { await f(); } finally { setBusy(false); }
  };
  const deck = DECKS.find((d) => d.id === round.deckId);

  return (
    <section className="round">
      <button className="link back" onClick={onClose}>← All cards</button>
      <div className="card-face">
        <span className="muted small">{deck?.title} · {card.kind}</span>
        <p className="prompt">{card.prompt}</p>
      </div>

      {card.kind === 'talk' && <p className="muted">Put the phones down and talk it through together.</p>}

      {card.kind === 'guess' && round.status === 'answer' && (
        <>
          <Options label="Your answer" options={card.options} value={self} onChange={setSelf} />
          <Options label={`And what will ${partner} pick?`} options={card.options} value={guess} onChange={setGuess} />
          <button className="primary" disabled={busy || self === null || guess === null}
            onClick={() => self !== null && guess !== null && void run(() => onAnswer({ self, guess }))}>
            Seal my answers
          </button>
          <SealNote partner={partner} />
        </>
      )}

      {card.kind === 'reveal' && round.status === 'answer' && (
        <>
          <label className="field">
            <span>Your answer</span>
            <textarea rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button className="primary" disabled={busy || !text.trim()} onClick={() => void run(() => onAnswer({ text: text.trim() }))}>
            Seal my answer
          </button>
          <SealNote partner={partner} />
        </>
      )}

      {round.status === 'waiting' && (
        <p className="sealed">Sealed. {partner} sees your answer once they've answered too, and you'll see theirs.</p>
      )}
      {round.status === 'revealing' && (
        <p className="sealed">You've both answered. Answers appear as each of your devices reveals its own.</p>
      )}

      {round.status === 'revealed' && card.kind === 'guess' && round.mine && round.theirs && 'self' in round.mine && 'self' in round.theirs && (
        <div className="reveal">
          <GuessResult who={me} picked={card.options[round.mine.self]} guesser={partner} guessed={card.options[round.theirs.guess]} right={round.score?.theyGotIt} />
          <GuessResult who={partner} picked={card.options[round.theirs.self]} guesser={me} guessed={card.options[round.mine.guess]} right={round.score?.iGotIt} />
        </div>
      )}
      {round.status === 'revealed' && card.kind === 'reveal' && round.mine && round.theirs && 'text' in round.mine && 'text' in round.theirs && (
        <div className="reveal">
          <figure><figcaption>{me}</figcaption><blockquote>{round.mine.text}</blockquote></figure>
          <figure><figcaption>{partner}</figcaption><blockquote>{round.theirs.text}</blockquote></figure>
        </div>
      )}

      {!round.done && (round.status === 'talk' || round.status === 'revealed') && (
        <button className="primary" disabled={busy} onClick={() => void run(onDone)}>We talked about it</button>
      )}
    </section>
  );
}

function SealNote({ partner }: { partner: string }) {
  return <p className="muted small">{partner} won't see your answer until they've sealed theirs. Once sealed, an answer can't be changed.</p>;
}

function Options({ label, options, value, onChange }: { label: string; options: string[]; value: number | null; onChange: (i: number) => void }) {
  return (
    <fieldset className="options">
      <legend>{label}</legend>
      {options.map((o, i) => (
        <button key={o} type="button" className={`option ${value === i ? 'chosen' : ''}`} aria-pressed={value === i} onClick={() => onChange(i)}>
          {o}
        </button>
      ))}
    </fieldset>
  );
}

function GuessResult({ who, picked, guesser, guessed, right }: { who: string; picked?: string; guesser: string; guessed?: string; right?: boolean }) {
  return (
    <div className={`result ${right ? 'right' : 'wrong'}`}>
      <p><b>{who}</b> picked <b>{picked}</b></p>
      <p className="small">{guesser} guessed {guessed} {right ? '✓' : '✗'}</p>
    </div>
  );
}
