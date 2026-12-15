import { RunError } from "../application/runErrors.ts";
import { APIConnectionError, APITimeoutError, choice, noul, type TypeSafeClient } from "@typesafe-ai/sdk";
import type { Judge } from "../application/ports/rules";

export function typeSafeJudge(client: () => TypeSafeClient): Judge {
  const evaluate: Judge = async (step, mail) => {
    const state = {
      sender: mail.sender, recipients: mail.receiver,
      subject: mail.subject[0] ?? "", body: mail.body[0] ?? "",
    };
    if (step.kind === "noul") {
      const result = await client().systemOne({
        state, questions: { [step.attribute]: noul(step.statement) },
      });
      const answer = result.answers[step.attribute];
      if (answer?.type !== "noul") throw new RunError("Missing Noul result");
      return { kind: "noul", probability: answer.noul };
    }
    const result = await client().systemOne({
      state, questions: { category: choice(step.question, step.criteria) },
    });
    const answer = result.answers.category;
    if (answer?.type !== "choice") throw new RunError("Missing Choice result");
    return { kind: "choice", probabilities: answer.probabilities };
  };
  return async (step, mail) => {
    try {
      return await evaluate(step, mail);
    } catch (error) {
      if (error instanceof APITimeoutError) throw new RunError("AI request timed out");
      if (error instanceof APIConnectionError) throw new RunError("AI connection failed");
      throw error;
    }
  };
}
