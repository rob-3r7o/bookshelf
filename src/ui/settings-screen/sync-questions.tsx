// What syncing has to ask before it goes on (plans/sync/screens.md): panels in the account page. An
// answer goes back with the very question that was shown (logic/sync/sync-store.ts).
import { Box, Button, Paper, Typography } from '@mui/material';
import { useId, useState, type ReactNode, type Ref } from 'react';
import { tm } from '../../core/i18n/merge';
import { ts } from '../../core/i18n/sync';
import type { Choice as Take, Question } from '../../logic/sync/exchange';
import type { SyncAnswer, SyncOutcome } from '../../logic/sync/sync-store';
import { isolate } from '../common/rtl';
import { Lines } from './backup-result';
import { Choice } from './merge-dialog';
import { goalText } from './merge-text';
import { outcomeText } from './sync-text';
import { useShowMore } from './use-show-more';
import { buttonSx, rowSx } from './waiting-sx';

type Of<K extends SyncOutcome['kind'], O = SyncOutcome> = O extends { kind: infer Kinds }
  ? K extends Kinds
    ? O
    : never
  : never;

interface Props {
  outcome: SyncOutcome;
  /** It was answered, but what it was about had changed. */
  askedAgain: boolean;
  /** Something runs: the answer waits. */
  waiting: boolean;
  /** What becomes of the safety copy that is there now. */
  copyNote: string | null;
  onAnswer: (answer: SyncAnswer) => void;
  onNotNow: () => void;
  onCompare: () => void;
  /** The button that opens the preview, which gives the focus back to it. */
  compareRef: Ref<HTMLButtonElement>;
  /** Asks once more before the library online is replaced. */
  onReplace: (question: Question) => void;
}

/** Null for an outcome that asks nothing. */
export function SyncQuestion(props: Props) {
  const { outcome } = props;
  switch (outcome.kind) {
    case 'joining':
      return (
        <Panel
          {...props}
          action={ts('bookshelf_sync_compare')}
          actionRef={props.compareRef}
          onAction={props.onCompare}
        >
          <Typography variant="body2">{ts('bookshelf_sync_join_how')}</Typography>
        </Panel>
      );
    case 'after-restore':
    case 'ask-generation':
      if (outcome.kind === 'after-restore' && outcome.question.number === 0)
        return <NothingOnline {...props} outcome={outcome} />;
      // Another question starts with its own first choice.
      return outcome.kind === 'ask-generation' && !outcome.unsent ? (
        <OnlyTheCopy {...props} outcome={outcome} />
      ) : (
        <WhichLibrary key={JSON.stringify(outcome)} {...props} outcome={outcome} />
      );
    case 'ask-leaving':
      return <LeavingBooks {...props} outcome={outcome} />;
    case 'ask-goals':
      return <Goals {...props} outcome={outcome} />;
    default:
      return null;
  }
}

function Panel({
  outcome,
  askedAgain,
  waiting,
  onNotNow,
  action,
  actionRef,
  onAction,
  children,
}: Props & {
  action: string;
  actionRef?: Ref<HTMLButtonElement>;
  onAction: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <Paper
      variant="outlined"
      component="section"
      aria-labelledby={titleId}
      data-testid="sync-question"
      sx={{ p: 2, mt: 2 }}
    >
      <Typography id={titleId} component="h4" sx={{ fontWeight: 'bold', mb: 1 }}>
        {outcomeText(outcome)}
      </Typography>
      {askedAgain && (
        <Typography variant="body2" sx={{ fontWeight: 'bold', mb: 1 }}>
          {ts('bookshelf_sync_again')}
        </Typography>
      )}
      {children}
      <Box sx={rowSx}>
        <Button
          ref={actionRef}
          variant="contained"
          aria-disabled={waiting || undefined}
          onClick={() => {
            if (!waiting) onAction();
          }}
          sx={buttonSx}
        >
          {action}
        </Button>
        <Button onClick={onNotNow} sx={buttonSx}>
          {ts('bookshelf_sync_not_now')}
        </Button>
      </Box>
    </Paper>
  );
}

const explained = (name: string, how: string) => (
  <Box component="span" sx={{ display: 'block', py: 0.75 }}>
    {name}
    <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
      {how}
    </Typography>
  </Box>
);

/** After a restore, here or on another device. What loses nothing is chosen at first. */
function WhichLibrary({
  outcome,
  ...props
}: Props & { outcome: Of<'after-restore'> | Of<'ask-generation'> }) {
  const { question } = outcome;
  const [take, setTake] = useState<Take>('add');
  const both = [
    ['add', explained(ts('bookshelf_sync_take_add'), ts('bookshelf_sync_take_add_how'))],
    ['online', explained(ts('bookshelf_sync_take_online'), ts('bookshelf_sync_take_online_how'))],
  ] as const;
  const options =
    outcome.kind === 'after-restore'
      ? ([
          ...both,
          ['mine', explained(ts('bookshelf_sync_take_mine'), ts('bookshelf_sync_take_mine_how'))],
        ] as const)
      : outcome.unsent === 'unknown'
        ? both
        : ([
            [
              'add',
              explained(ts('bookshelf_sync_unsent_add'), ts('bookshelf_sync_unsent_add_how')),
            ],
            [
              'online',
              explained(ts('bookshelf_sync_unsent_drop'), ts('bookshelf_sync_unsent_drop_how')),
            ],
          ] as const);
  return (
    <Panel
      {...props}
      outcome={outcome}
      action={ts('bookshelf_sync_continue')}
      onAction={() =>
        take === 'mine' ? props.onReplace(question) : props.onAnswer({ choice: { question, take } })
      }
    >
      <Choice
        label={outcomeText(outcome)}
        hideLabel
        value={take}
        options={options}
        onChange={(value) => setTake(value as Take)}
      />
      {/* "Both" makes one too, and says so in its preview. */}
      {props.copyNote !== null && (take === 'online' || outcome.kind === 'ask-generation') && (
        <Typography variant="body2" sx={{ fontWeight: 'bold', mt: 1 }}>
          {props.copyNote}
        </Typography>
      )}
    </Panel>
  );
}

/** After a restore, with nothing online yet: only whether the library goes there. */
function NothingOnline({ outcome, ...props }: Props & { outcome: Of<'after-restore'> }) {
  return (
    <Panel
      {...props}
      outcome={outcome}
      action={ts('bookshelf_sync_restored_send')}
      onAction={() => props.onAnswer({ choice: { question: outcome.question, take: 'add' } })}
    >
      <Typography variant="body2">{ts('bookshelf_sync_restored_empty_how')}</Typography>
    </Panel>
  );
}

/** Replaced on another device, and nothing here is unsent: only the safety copy is at stake. */
function OnlyTheCopy({ outcome, ...props }: Props & { outcome: Of<'ask-generation'> }) {
  return (
    <Panel
      {...props}
      outcome={outcome}
      action={ts('bookshelf_sync_continue')}
      onAction={() => props.onAnswer({ choice: { question: outcome.question, take: 'online' } })}
    >
      <Typography variant="body2">{ts('bookshelf_sync_replaced_only_how')}</Typography>
      <Typography variant="body2" sx={{ fontWeight: 'bold', mt: 1 }}>
        {props.copyNote ?? ts('bookshelf_sync_replaces_copy')}
      </Typography>
    </Panel>
  );
}

function LeavingBooks({ outcome, ...props }: Props & { outcome: Of<'ask-leaving'> }) {
  const { books } = outcome;
  const { shown, list, more } = useShowMore<HTMLUListElement>();
  return (
    <Panel
      {...props}
      outcome={outcome}
      action={ts('bookshelf_sync_leaving_agree')}
      onAction={() => props.onAnswer({ mayLeave: books })}
    >
      <Typography variant="body2">{ts('bookshelf_sync_leaving_how')}</Typography>
      {props.copyNote !== null && (
        <Typography variant="body2" sx={{ fontWeight: 'bold', mt: 1 }}>
          {props.copyNote}
        </Typography>
      )}
      <Lines>
        <ul ref={list} style={{ margin: '8px 0', paddingInlineStart: 24 }}>
          {books.slice(0, shown).map(({ uuid, title, gone }) => (
            <Typography component="li" tabIndex={-1} variant="body2" key={uuid}>
              {isolate(title)} (
              {ts(gone ? 'bookshelf_sync_leaving_gone' : 'bookshelf_sync_leaving_trash')})
            </Typography>
          ))}
        </ul>
      </Lines>
      {books.length > shown && (
        <Button onClick={more} sx={buttonSx}>
          {tm('bookshelf_merge_show_more', [books.length - shown])}
        </Button>
      )}
    </Panel>
  );
}

function Goals({ outcome, ...props }: Props & { outcome: Of<'ask-goals'> }) {
  const { questions } = outcome;
  const [prefer, setPrefer] = useState<'mine' | 'theirs'>('mine');
  const all = (side: 'mine' | 'theirs') => questions.map((q) => goalText(q[side])).join(', ');
  return (
    <Panel
      {...props}
      outcome={outcome}
      action={ts('bookshelf_sync_continue')}
      onAction={() => props.onAnswer({ goals: { prefer, questions } })}
    >
      <Choice
        label={outcomeText(outcome)}
        hideLabel
        value={prefer}
        options={[
          ['mine', tm('bookshelf_merge_goals_mine', [all('mine')])],
          ['theirs', ts('bookshelf_sync_join_goals_theirs', [all('theirs')])],
        ]}
        onChange={(value) => setPrefer(value === 'mine' ? 'mine' : 'theirs')}
      />
    </Panel>
  );
}
