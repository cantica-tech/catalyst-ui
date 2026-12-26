import { readFileSync } from "fs";
import { join } from "path";

/**
 * What the Instances view and the Users panel may show, by each deployment's mode and who is logged in to
 * catalyst-users.
 *
 * A multi-user deployment shows only what the person logged in can see: with no one logged in, or before
 * catalyst-users has answered, it is not shown (BUG-000049-UhmQ897l). A single-user one has no catalyst-users to log
 * in to (catalyst's fw-IDENTITY-000016), so it is always shown (BUG-000088-UVqkd7cL).
 */

/** The provider a single-user criterion's `IAM/identity.json` names; catalyst always writes it so. */
const SINGLE_USER_PROVIDER = "jōshi";

/** The one person of a single-user criterion, from what its `IAM/identity.json` holds; undefined when multi-user. */
export function singleUserOf(identity: string): string | undefined {
  try {
    const pointer = JSON.parse(identity) as { provider?: unknown; signer?: { name?: unknown; username?: unknown } };
    if (typeof pointer.provider !== "string" || pointer.provider.normalize("NFC") !== SINGLE_USER_PROVIDER)
      return undefined;
    const named = [pointer.signer?.name, pointer.signer?.username].find((v) => typeof v === "string" && v !== "");
    return typeof named === "string" ? named : SINGLE_USER_PROVIDER;
  } catch {
    return undefined; // malformed: catalyst check reports it, and a login is asked for, as before
  }
}

/** `singleUserOf` a criterion on disk; undefined when it has no readable identity pointer. */
export function readSingleUser(corpusRoot: string): string | undefined {
  try {
    return singleUserOf(readFileSync(join(corpusRoot, "IAM", "identity.json"), "utf8"));
  } catch {
    return undefined;
  }
}

/** The open deployments' modes (each single-user one's person) and whether someone is logged in to catalyst-users. */
export class Visibility {
  /** Whether catalyst-users answered that someone is logged in. */
  loggedIn = false;
  /** Every open deployment: its person when single-user, undefined when multi-user. */
  private readonly people = new Map<string, string | undefined>();

  /** A deployment is open, in this mode. Answers whether that changed anything. */
  set(corpusRoot: string, person: string | undefined): boolean {
    if (this.people.has(corpusRoot) && this.people.get(corpusRoot) === person) return false;
    this.people.set(corpusRoot, person);
    return true;
  }

  /** A deployment is closed. */
  delete(corpusRoot: string): void {
    this.people.delete(corpusRoot);
  }

  /** A single-user deployment's one person; undefined for a multi-user one. */
  personOf(corpusRoot: string): string | undefined {
    return this.people.get(corpusRoot);
  }

  /** Whether anything of a deployment is shown. What belongs to none (a catalyst-users person) needs the login. */
  shows(corpusRoot: string): boolean {
    return this.loggedIn || this.people.get(corpusRoot) !== undefined;
  }

  /** Whether the Instances view shows anything but the login. */
  get showsInstances(): boolean {
    return this.loggedIn || [...this.people.values()].some((person) => person !== undefined);
  }

  /** Whether the Users panel is shown: hidden only when every open deployment is single-user, and one is open. */
  get showsUsers(): boolean {
    return this.people.size === 0 || [...this.people.values()].some((person) => person === undefined);
  }
}
