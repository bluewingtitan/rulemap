import { choice, noul, type TypeSafeClient } from "@typesafe-ai/sdk";
import type { Judge } from "../application/ports/rules";

export function typeSafeJudge(client: () => TypeSafeClient): Judge {
  return async (step, mail) => {
    const state = {
      sender: mail.sender, recipients: mail.receiver,
      subject: mail.subject[0] ?? "", body: mail.body[0] ?? "",
    };
    if (step.kind === "noul") {
      const result = await client().systemOne({
        state, questions: { [step.attribute]: noul(step.statement) },
      });
      const answer = result.answers[step.attribute];
      if (answer?.type !== "noul") throw new Error("Missing Noul result");
      return { kind: "noul", probability: answer.noul };
    }
    const result = await client().systemOne({
      state, questions: { category: choice(step.question, step.criteria) },
    });
    const answer = result.answers.category;
    if (answer?.type !== "choice") throw new Error("Missing Choice result");
    return { kind: "choice", probabilities: answer.probabilities };
  };
}
