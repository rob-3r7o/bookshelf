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

  async startAttempt(attempt: NewAttempt, address: string) {
    const answer = this.core.startAttempt(attempt, address);
    await this.planSweep();
    return answer;
  }

  claimAttempt(stateHash: string) {
    return Promise.resolve(this.core.claimAttempt(stateHash));
  }

  signIn(person: Person, tokenHash: string) {
    return Promise.resolve(this.core.signIn(person, tokenHash));
  }

  async waitForCode(stateHash: string, person: Person, codeHash: string) {
    this.core.waitForCode(stateHash, person, codeHash);
    await this.planSweep();
  }

  redeemCode(secretHash: string, codeHash: string, tokenHash: string) {
    return Promise.resolve(this.core.redeemCode(secretHash, codeHash, tokenHash));
  }

  session(tokenHash: string) {
    return Promise.resolve(this.core.session(tokenHash));
  }

  signOut(tokenHash: string, everywhere: boolean) {
    return Promise.resolve(this.core.signOut(tokenHash, everywhere));
  }

  override async alarm() {
    this.core.sweep();
    await this.planSweep();
  }

  private async planSweep() {
    const next = this.core.nextSweep();
    if (next !== null) await this.ctx.storage.setAlarm(next + 1000);
  }
}

export default {
  fetch: () => new Response(null, { status: 404 }),
};
