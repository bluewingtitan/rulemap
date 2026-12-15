import type { Rule, Action, AiStep } from "../../../shared/rules";
import type { Mail } from "../rules";

export type Target = { owner: number; inbox: string };
export interface Rules {
  list(owner: number): Rule[];
  save(owner: number, rule: Rule, create: boolean): boolean;
  remove(owner: number, id: string): boolean;
  targets(): Target[];
  start(target: Target, validity: string, next: number): number;
  eligible(target: Target, validity: string, uid: number): Rule[];
  claim(target: Target, validity: string, uid: number, expected: Rule[]): boolean;
}
export interface Mailbox {
  validity: string;
  next: number;
  search(from: number): Promise<number[]>;
  read(uid: number): Promise<Mail | undefined>;
  apply(uid: number, actions: Action[]): Promise<void>;
  close(): void;
}

export type Judgment =
  | { kind: "noul"; probability: number }
  | { kind: "choice"; probabilities: Readonly<Record<string, number>> };

export type Judge = (step: AiStep, mail: Mail) => Promise<Judgment>;
