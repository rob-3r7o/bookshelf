// The Worker behind the site: it only holds the Durable Object and answers nobody else.
import { DurableObject } from 'cloudflare:workers';
import type { DirectoryApi, NewAttempt, Person } from '../server/protocol.ts';
import { DirectoryCore } from './directory-core.ts';

export class Directory extends DurableObject implements DirectoryApi {
  private readonly core: DirectoryCore;

  constructor(state: DurableObjectState, env: object) {
    super(state, env);
    this.core = new DirectoryCore((query, ...values) =>
      state.storage.sql.exec(query, ...values).toArray(),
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

  deleteAccount(tokenHash: string, accountId: string) {
    return Promise.resolve(this.core.deleteAccount(tokenHash, accountId));
  }

  override async alarm() {
    this.core.sweep();
    await this.planSweep();
  }

  private async planSweep() {
    const next = this.core.nextSweep();
    if (next === null) return;
    // Setting it is a write: only when it has to be earlier.
    const planned = await this.ctx.storage.getAlarm();
    if (planned === null || planned > next + 1000) await this.ctx.storage.setAlarm(next + 1000);
  }
}

export default {
  fetch: () => new Response(null, { status: 404 }),
};
