# Concept: Rules

Each rule is targeted to one or more inboxes of a user. The rule engine will periodically check inboxes with active rules targeting them. On new mails, the rule engine will trigger the linked rules accordingly.

## Basic anatomy

A rule is essentially a decision tree. It uses a node-based editor using vue flow (npm install @xyflow/vue).

It has an entry node ("On new mail received"), which can be connected to a single next processing node. Each node output can only lead to a single node, but multiple outputs can lead into the same input. If not easily possible, add a "Merge" node for merging multiple outputs together to a single string of execution.

A processing node is either an action, a filter, a noul or a choice.

Action: does something with a mail - e.g. delete, move to a different folder, star, mark, ... - all reasonable valid actions that exist standardized in IMAP. They have one node output (serial).

Filter: filters are boolean checks towards the mail: `<Headers/Subject/Body/Sender/Receiver/Inbox/Folder> <DOES/DOESNOT> <CONTAIN/MATCH> ${CUSTOM TEXT}`. They have two node outputs (true/false).

Noul: These use System One AI Models Noul mode (between 0 and 1, how true is this statement). The input is the statement (e.g. "Is this a spam mail"), the noul attribute name (e.g. "is_spam") and a minimum probability (which has to be met to actually consider either output valid). Three outputs (true/false/unsure).

Choice: These use System One Ai Models Choice mode (from these options, which applies most likely)? The input is the question (e.g. "Which of these cathegories are the best fit for this mail?"), the criteria (a map of name -> criteria, e.g. {"spam": "Spam mail: unwanted, irrelevant, uninformational or dangerous content", "newsletter": "Newsletters: reoccuring, informational content"}) and a minimum probability (e.g. 0.8). Outputs are the defined criteria plus a "unsure" output if no criteria had a probability above the minimum. Only the highest ranking criteria is chosen as output if multiple are above he minimum probability.

## Multiple rules on one mail

There is a "stop processing" action that tells rulemap to stop processing the mail (no other rules will be applied afterwards). If a rule just stops running without a "stop processing" happening somewhere, it will apply the other rules that would apply to that inbox too.
