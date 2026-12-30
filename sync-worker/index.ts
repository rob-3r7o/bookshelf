// The Worker behind the site: it only holds the Durable Objects and answers nobody else.
import { DurableObject } from 'cloudflare:workers';
import type { DirectoryApi, NewAttempt, Person } from '../server/protocol.ts';
import { readCheckedBundle } from '../server/cover-bundle.ts';
import type { CoversPut, LibraryApi, Save } from '../server/sync-protocol.ts';
import { DirectoryCore } from './directory-core.ts';
import { LibraryCore } from './library-core.ts';

interface WorkerEnv {
  DIRECTORY: DurableObjectNamespace<Directory>;
  LIBRARY: DurableObjectNamespace<Library>;
}

export class Directory extends DurableObject<WorkerEnv> implements DirectoryApi {
  private readonly core: DirectoryCore;

  constructor(state: DurableObjectState, env: WorkerEnv) {
    super(state, env);
    // Its beginning is one transaction: accounts from before get their numbers all or not at all.
    this.core = state.storage.transactionSync(
      () =>
        new DirectoryCore((query, ...values) => state.storage.sql.exec(query, ...values).toArray()),
    );
  }

  health() {
    return Promise.resolve(this.core.health());
  }

  async startAttempt(attempt: NewAttempt, addressHash: string) {
    const answer = this.core.startAttempt(attempt, addressHash);
    if (answer === 'ok') await this.planSweep();
    return answer;
  }

  claimAttempt(stateHash: string) {
    return Promise.resolve(this.core.claimAttempt(stateHash));
  }

  signIn(sub: string, tokenHash: string, room: number) {
    return Promise.resolve(this.core.signIn(sub, tokenHash, room));
  }

  async waitForCode(stateHash: string, person: Person, codeHash: string) {
    const kept = this.core.waitForCode(stateHash, person, codeHash);
    await this.planSweep();
    return kept;
  }

  redeemCode(secretHash: string, mark: string, codeHash: string, handleHash: string) {
    return Promise.resolve(this.core.redeemCode(secretHash, mark, codeHash, handleHash));
  }

  confirm(secretHash: string, handleHash: string, tokenHash: string, room: number) {
    return Promise.resolve(this.core.confirm(secretHash, handleHash, tokenHash, room));
  }

  session(tokenHash: string) {
    return Promise.resolve(this.core.session(tokenHash));
  }

  signOut(tokenHash: string, accountId: string, everywhere: boolean) {
    return Promise.resolve(this.core.signOut(tokenHash, accountId, everywhere));
  }

  async deleteAccount(tokenHash: string, accountId: string) {
    const answer = this.ctx.storage.transactionSync(() =>
      this.core.deleteAccount(tokenHash, accountId),
    );
    if (answer === 'deleted') {
      // The alarm first: should this object stop in the middle, it goes on from there.
      await this.planSweep();
      await this.emptyLibraries();
    }
    return answer;
  }

  override async alarm() {
    // First the next one, in case this one fails altogether: Cloudflare gives up after six tries.
    await this.ctx.storage.setAlarm(Date.now() + 3_600_000);
    await this.tidy();
    if (this.core.nextSweep() === null) await this.ctx.storage.deleteAlarm();
  }

  /** What the alarm does; the Worker's own clock asks for it too, should an alarm ever be lost. */
  async tidy() {
    this.core.sweep();
    await this.emptyLibraries();
    await this.planSweep();
  }

  private async emptyLibraries() {
    for (const accountId of this.core.dueDeletions()) {
      try {
        await this.env.LIBRARY.getByName(accountId).close();
        this.core.deletionDone(accountId);
      } catch (error) {
        console.error(
          'A library could not be emptied',
          error instanceof Error ? error.message : '',
        );
        this.core.deletionFailed(accountId);
      }
    }
  }

  private async planSweep() {
    const next = this.core.nextSweep();
    if (next === null) return;
    // Setting it is a write: only when it has to be earlier.
    const planned = await this.ctx.storage.getAlarm();
    if (planned === null || planned > next + 1000) await this.ctx.storage.setAlarm(next + 1000);
  }
}

export class Library extends DurableObject implements LibraryApi {
  private readonly core: LibraryCore;

  constructor(state: DurableObjectState, env: object) {
    super(state, env);
    this.core = new LibraryCore((query, ...values) =>
      state.storage.sql.exec(query, ...values).toArray(),
    );
  }

  health() {
    return this.whole(() => this.core.health());
  }

  join() {
    return this.whole(() => this.core.join());
  }

  head(device: string) {
    return this.whole(() => this.core.head(device));
  }

  copies() {
    return this.whole(() => this.core.copies());
  }

  copy(number: number) {
    return this.whole(() => this.core.copy(number));
  }

  save(save: Save, bytes: ArrayBuffer) {
    return this.whole(() => this.core.save(save, bytes));
  }

  covers(epoch: number) {
    return this.whole(() => this.core.covers(epoch));
  }

  fetchCovers(epoch: number, uuids: string[]) {
    return this.whole(() => this.core.fetchCovers(epoch, uuids));
  }

  async putCovers(put: CoversPut, bundle: ArrayBuffer) {
    // The digests take waiting: before the transaction, in which everything is looked at anew.
    const covers = await readCheckedBundle(new Uint8Array(bundle));
    return this.whole(() => this.core.takeCovers(put, covers));
  }

  async clearCovers(epoch: number, id: string) {
    const answer = this.ctx.storage.transactionSync(() => this.core.clearCovers(epoch, id));
    // Nothing waits before this, so both are kept or neither: no picture stays that nobody deletes.
    if (this.core.hasLeftover()) await this.ctx.storage.setAlarm(Date.now());
    return answer;
  }

  /** Goes on deleting covers that are out of reach already. */
  override async alarm() {
    // First the next one, in case this one fails altogether: Cloudflare gives up after six tries.
    await this.ctx.storage.setAlarm(Date.now() + 3_600_000);
    await this.whole(() => this.core.deleteSome());
    if (this.core.hasLeftover()) await this.ctx.storage.setAlarm(Date.now());
    else await this.ctx.storage.deleteAlarm();
  }

  /** Answers when everything is gone: only then the Directory's job is done. If not, it asks again. */
  async close() {
    await this.whole(() => this.core.close());
    while (this.core.hasLeftover()) await this.whole(() => this.core.deleteSome());
    await this.ctx.storage.deleteAlarm();
  }

  /** All of it or, when something fails (no room), nothing. */
  private whole<T>(work: () => T): Promise<T> {
    return Promise.resolve(this.ctx.storage.transactionSync(work));
  }
}

export default {
  fetch: () => new Response(null, { status: 404 }),
  scheduled: (_event, env) => env.DIRECTORY.getByName('directory').tidy(),
} satisfies ExportedHandler<WorkerEnv>;
