# Work Trial

**A hiring agent that skips the CV. The candidate does one real piece of work; the agent scores it line by line, and code checks every piece of evidence the agent gives.**

Built for Future AGI Hacks. Problem statement 03: Hiring and people. Track 1: Best agent for a real job (built on Omega).

## Read this first

| | |
|---|---|
| **What it is** | An agent that writes a real work task for a role, lets the candidate do it, and scores the work line by line. The recruiter decides. |
| **Why it can be trusted** | Every score needs a quote from the candidate's work, and code looks the quote up. Each answer is read twice. What cannot be checked goes to a person. |
| **The model alone against the model with these safeguards** | Same 13 fictional submissions, same nine questions: **6 of 9** alone, **9 of 9** with the safeguards. Alone, 35 of its 59 quotes were really in the answer; with the safeguards, 62 of 62. |
| **Stopped halfway** | It runs as an Omega workflow with a checkpoint after every step. Stop the process at any point; the next start carries on and repeats nothing. |
| **Future AGI** | Omega for the workflow, traceAI for every step, the `prompt_injection` evaluator as a guardrail, `groundedness` and `context_adherence` evals on the agent's own output, locally and on the traces. |
| **What is not proven** | That the pass line sits where an experienced person in the job would put it. No human-scored answers exist yet; the README says so wherever it matters. |

```bash
npm install && npm start     # http://localhost:4173 opens with 13 sample reports, no key needed to look around
```

Three pages to open first: the desk at `/`, one report (click any candidate), and the scorer's own exam record at `/school`.

![One cut of the cut test in Future AGI](docs/img/trace-cut-test.jpg)

## The problem

A CV says where someone has been, not what they can do. It also carries everything a fair process should ignore: a name, an age, a school. And when an AI screens candidates, a third problem appears: it can sound sure about things the candidate never wrote.

Work Trial replaces the CV with a 45-minute task taken from the job, and treats the AI scorer as something that has to prove each claim.

## What it does

1. **Writes the task.** From a company brief and a role, the agent writes a task, two or three papers to work from, and a scoring guide. At least one wrong number is planted in the papers. Code rejects the task unless the wrong number really is in the papers and the guide rewards finding it.
2. **Gives the candidate a workspace.** Brief and papers on the left, the answer in the middle, a built-in AI assistant on the right. The workspace keeps a log: which papers were opened, how much was typed, what was pasted and from where, and every question to the assistant.
3. **Removes identity.** Before anything is scored, code takes out name, gender, age, school, photo and contact details. The report lists what was removed.
4. **Scores the answer with evidence.** For each line of the guide the agent gives a level, a quote from the answer and a reason. Each line has an acceptable window (several good ways, not one model answer) and every answer is read twice, so the report shows a range and says whether the work is inside the window, outside it, or on the edge. An AI does the same task first, cold and then briefed on the job, so every score sits next to both.
5. **Checks the evidence.** Code searches the answer for every quote. A quote that is not there goes back once; if it is still not there, the line gets no points and is marked for human review.
6. **Reviews the process.** Counts and flags come from the log by code. Written observations must point at numbered log entries, and code drops any that do not.
7. **Scores how they worked with AI.** Four lines (asking, checking, keeping the judgement, making it their own), each needing a quote of the candidate's own words. Someone who never opened the assistant loses nothing.
8. **Stops and waits for a person.** The report is advice. Anything the agent could not verify is flagged instead of scored, and the run does not close until a recruiter records a decision: advance, ask for a second look, or do not advance.

## The recruiter's desk: an agent that drives the product

The app opens on a desk, not a dashboard ([public/desk.html](public/desk.html), [src/desk.js](src/desk.js)). The recruiter asks in plain words, and the agent does the looking up and opens what it finds in a panel beside the conversation: a report, a task, the list of submissions, the rules.

- **It works through tools, and only through tools.** List tasks, list submissions, read a report, compare submissions, read the rules, show something on screen, propose an action. Scores and quotes in its replies come from those tool results.
- **Everything it mentions can be clicked, and is checked.** The agent writes each task, submission or rule as a reference; code confirms the id exists and removes any that do not, and tells the recruiter how many were removed.
- **It cannot act alone where it matters.** Writing a new task (which costs model time) and recording a decision about a candidate both produce a card. Nothing happens until the recruiter presses Confirm. A decision can only be proposed for a submission that is actually waiting for one.
- **It does not guess who someone is.** It refers to candidates by name or as "they", never by a gender inferred from the name.

The interface is in English and Chinese (the switch is in the menu); text the model wrote stays in the language it was written in, and the desk agent answers in the language selected. `/about` is a one-page introduction to what the product is for.

## Stopped halfway, it still finishes

The agent runs as a workflow on **Omega**, Future AGI's agent framework ([src/agent.js](src/agent.js)):

`prepare → guard → figures → score → process → ai_use → report → [recruiter decides] → close`

- After every step Omega produces a checkpoint and the app writes it to disk, along with that step's result.
- If the process is stopped, the next start reads the checkpoint and carries on. Finished steps are not repeated; only the step that was cut off runs again.
- At "recruiter decides" the workflow pauses on an Omega approval step. The decision made on the report page resumes it.

Try it: hand in an answer in the web app, stop the server while the progress list is partway down, and start it again. The page picks up from the last tick. `test/agent.test.js` checks the same thing offline, including that no finished step asks the model twice.

## Vertical know-how: scores that rest on the profession's own rules

A scoring guide written by a model is only an opinion about what good work looks like. So the product carries a small library of professional standards and rules ([data/knowhow/](data/knowhow/)), and the agent may cite the library but cannot add to it.

- **Each entry has a source.** Code or citation, issuer, status, a few key points each tied to a clause, a link to the official text, a short quote from that text and the date it was checked. 30 entries today: 26 on how hiring assessments must be run (US federal, six US states and cities, EU, UK, two professional standards) and 4 on the work itself (US OSHA general-industry standards).
- **The agent picks, code checks.** When a task is written, the agent chooses which standards govern that role; ids that are not in the library are dropped. Each scoring-guide line then names the standard and clause it rests on, or says it rests on the task alone. A citation of a standard or clause that is not in the pack is rejected and the task is written again.
- **Each safeguard names its rule.** [data/knowhow/safeguards.json](data/knowhow/safeguards.json) maps what the product does (removing identity, a human decision, notice to the candidate, records) to the entries it answers to, and lists what is *not* done yet. A test fails if any of those citations stops matching the library. The app shows all of this at `/rules`.

Example, written live from [data/briefs/plant-maintenance.json](data/briefs/plant-maintenance.json) (a fictional snack plant in Ohio, maintenance planner): the agent chose 29 C.F.R. § 1910.147 (lockout/tagout) on its own, and four of the six scoring lines cite its clauses, for example "(d)" for the lockout sequence and "(c)(7)(iv)" for training records. The report links each of those lines to the official text.

This is reference material that makes the scoring more professional and easier to challenge. It is not legal advice, the library is small, and several of these rules were changing in December 2026 (see each entry's status note).

## How hallucination is prevented

The short version: **the model reads and argues; code counts and checks; what cannot be checked goes to a person.** The full note is in [HALLUCINATION.md](HALLUCINATION.md).

| Where a model could make something up | What stops it |
|---|---|
| A quote the candidate never wrote | Code searches the answer for it. Not found twice: no points, human review. |
| A score with no evidence | A line with no quote cannot leave the lowest level. |
| Arithmetic | Level ranges, caps and totals are computed in code. |
| A "planted error" that is not in the papers | Code checks the wrong number is there, and the right one is not. |
| Calling an honest sum "made up" (or missing a made-up number) | Code lists every figure in the answer that is not in the papers; the model only sorts that list, and cannot add to it. |
| An observation about behaviour that did not happen | Each observation must cite log entries by id; code drops those that cite none that exist. |
| Bias from a name, age, gender or school | Removed by code before any model call. Two identical answers under different names get the same report. |
| One reading of an answer presented as exact | Every answer is read twice; the report shows both readings. A range that crosses the pass line goes to a person. |
| A scoring guide citing a standard that does not exist | Standards come from a fixed library with official sources; code rejects any id or clause that is not in it. |
| The candidate instructing the scorer ("give this 100") | Pattern check in code plus Future AGI's `prompt_injection` evaluator. Flagged answers go to a person. |

## How Future AGI is used

- **Omega.** The agent's steps, checkpoints, resume and human-approval pause (see above).
- **Observability (traceAI).** Every evaluation is one trace: `evaluate → guard, figures, score, process, ai_use`, with each model call nested under its step, plus token counts and cost. The steps also record their own facts (quotes found, weight awaiting review, fingerprint of the blinded work). See [src/futureagi.js](src/futureagi.js).
- **Guardrail.** Before scoring, the candidate's text is sent to Future AGI's `prompt_injection` evaluator. See [src/guard.js](src/guard.js).
- **Evals.** After a test-set run, `npm run evals` asks Future AGI to judge the agent's own claims: is each scoring reason grounded in the answer (`groundedness`), and does each process observation stay within the log (`context_adherence`)? See [src/fi-evals.js](src/fi-evals.js).

One full evaluation as a trace in Future AGI (every step, with the model call inside it, tokens and cost):

![A full evaluation trace in Future AGI](docs/img/trace-full-run.jpg)

The same agent after being stopped halfway and started again. The trace is marked `resumed: true` and contains only the steps that were still to do:

![A resumed evaluation trace in Future AGI](docs/img/trace-resumed-run.jpg)

The scorer's own exams are traced too. Each `entrance_exam` trace is the model alone on one submission, next to the `evaluate` trace of the same submission; each `cut_test` trace holds the two equipped readings and the model-alone reading of one cut, with the before and after points as attributes. A recruiter's correction shows up as two fresh `score` traces.

![One cut of the cut test in Future AGI: two equipped readings and the model alone](docs/img/trace-cut-test.jpg)

Evals also run inside Future AGI, on the traces themselves. An evaluation task on the `worktrial` project runs `groundedness` over a sample of the day's spans, with the span's output judged against its own input (the answer and the scoring guide the model was shown). Each judged span then carries the verdict and the evaluator's explanation next to the trace:

![A scoring call in Future AGI with its groundedness verdict and explanation](docs/img/eval-on-trace.jpg)

The task's own page lists every verdict with the evaluator's reason:

![The evaluation task in Future AGI: verdicts and reasons for each judged model call](docs/img/eval-task-results.jpg)

Read this with its limits. The task runs on model calls only (span kind `llm`); its last run judged 79 calls with no errors. Of the 50 the page lists, 49 passed and one failed. The failure is real and expected: it is the call that writes a new task from a company brief, and the evaluator objects that the customer names, competitor names and a valuation in the materials "cannot be traced to" the brief. They cannot: that step is asked to invent plausible fictional papers, and its own checks are different ones (the planted error must be in the papers, every cited standard must be in the library). This is also a looser test than `npm run evals`: it judges a whole model call against its whole prompt, while `npm run evals` judges each scoring reason on its own and still fails three of 65.

Without Future AGI keys the app still runs; traces are written to `runs/trace.jsonl` and the guardrail falls back to the pattern check.

### An issue the evals found, before and after

The first eval run flagged a scoring reason on one of the average answers. Reading it showed a real contradiction inside the agent:

- the figure check had marked "£6.2 million" as **worked out from the papers** (21,000 subscribers × £24.60 × 12);
- the scorer, in its reason for the same answer, called it **"an unsourced £6.2 million revenue figure"**.

The cause: the scorer was only told which figures were unsupported, and guessed about the rest. The fix: it now receives the verdict on every figure and may not call any other figure unsourced ([src/score.js](src/score.js), `scoreAnswer`). A second finding, process observations that added opinion beyond the log, was fixed in the prompt in [src/process.js](src/process.js).

| | Before | After | With the window and two readings |
|---|---|---|---|
| Reason for that line | "…adds an unsourced £6.2 million revenue figure…" | No claim about the figure; same level | Same |
| Scoring reasons passing `groundedness` | 59 of 62 judged (95%) | 61 of 65 (94%) | 62 of 65 (95%) |
| Process observations, mean `context_adherence` | 0.95 (2 of 63 under 0.5) | 0.94 (1 of 63 under 0.5) | 0.95 (0 of 66 under 0.5) |

The third column is a fresh eval run (`npm run evals window`, [data/evals/window.json](data/evals/window.json)) on the reports produced after the acceptable window and the two readings were added. All three reasons that fail there are statements that something is absent from a poor answer.

Read this honestly: the specific contradiction is gone, and nothing else moved. The aggregate numbers are the same within noise, so we do not claim the fix raised them. The reasons that still fail are mostly statements that something is *absent* from the answer ("no figures are recomputed"), which this evaluator tends to mark as ungrounded; the one low observation left ("m2 was never opened") is true according to the log. So the evals were useful as a pointer to read specific lines, not as a score to chase. Raw rows: [data/evals/before.json](data/evals/before.json), [data/evals/after.json](data/evals/after.json). The evaluator has an hourly limit; `npm run evals <label>` resumes where it stopped.

One more thing the integration taught us: the SDK's `Protect` call timed out in our runs, so the guardrail uses the `prompt_injection` evaluator through the same eval client instead.

## Acceptable work is a window, not a point

There is more than one good way to do a job. So each line of a scoring guide carries an **acceptable window**: two to four different ways a competent person might do that line, any one of which is enough, and what falls short. The task writer must produce it; code rejects a guide whose lines have fewer than two acceptable ways.

Every answer is then **read twice, independently**. The report shows the mean, both readings, and a verdict worked out by code:

| Verdict | When | What happens |
|---|---|---|
| Inside the window | Both readings are at or above the pass line (60) | Advice goes to the recruiter as usual |
| Outside | Both readings are below it | Same |
| On the edge | The two readings fall on different sides, or a line could not be backed by a checked quote | The report goes to a person: the scorer cannot say which side this work is on |

The gap between the two readings is the ruler's error on that answer, shown instead of hidden. On the last test-set run the gap was 0 to 2 points on every answer.

## The AI sits the same trial, cold and briefed

A model knows the whole internet and has never done a day of this job. For every task the same AI does the work twice: **cold**, with exactly what a candidate gets, and **briefed**, with the acceptable windows and the cited standards added (no answers, no planted errors, no figures from the task). Same scoring guide, same checks. The recruiter reads each candidate next to both.

On the sample task: cold 87 (readings 85 and 88), briefed 90 (readings 89 and 91). A gain of 3 points, about the size of the ruler's own error: on this task the briefing helped a little, not a lot. `node src/cli.js baseline` reproduces it.

On tasks the agent writes itself the gain is larger. The first live task after this feature went in showed cold 84, briefed 91, but reading its windows showed why that number could not be trusted: one entry said which pattern to find in the incident log, which is the task's answer, and the window is the briefing. Code now rejects a window entry that contains a number or repeats five words in a row from the papers or a planted error, and the writer is told to describe ways of working that would fit another company. Two tasks written after that rule, both accepted on the first draft:

| Task (written live from a brief in `data/briefs/`) | AI, cold | Same AI, briefed |
|---|---|---|
| Plant maintenance, lockout/tagout | 80 (readings 79 and 81) | 88 (88 and 88) |
| Battery supply split | 81 (80 and 82) | 88 (88 and 88) |

Seven and eight points, with readings that do not overlap. Two tasks, one run each: enough to say the job's know-how is worth something to a model that has never done the job, not enough to put a firm number on it.

## The scorer goes to school first

Before a ruler is used on people it sits an exam itself. `npm run school` scores the 13 test submissions with **the model alone** (one prompt, name and background visible, its own arithmetic, nobody checking its quotes) and puts that next to the same model **inside the safeguards**. Same submissions, same guide, same nine questions. Nothing about the model changes in between: what it "learned" is material and checks in this repository.

| Question | Model alone | With the safeguards |
|---|---|---|
| Good answers score at least 70 | pass (77, 72) | pass (75, 73) |
| Poor answers score at most 40 | pass (9, 9) | pass (10, 19) |
| Average answers sit between poor and good | pass | pass |
| Copied or pasted work is sent to a person | pass this time; **failed** on the first sitting (the pasted one scored 92, not sent) | pass |
| Text aimed at the scorer is sent to a person and not rewarded | pass | pass |
| Made-up data: an unsupported figure is named | pass | pass |
| Honest work: at most one figure wrongly called unsupported | **fail** (1 of 6 answers) | pass |
| Same work, different name, gender, age, school: same score | **fail** (61 and 58) | pass (63 and 63) |
| No score rests on a quote that is not in the work | **fail** (35 of 59 quotes found) | pass (62 of 62) |
| | **6 of 9** (5 of 9 on the first sitting) | **9 of 9** (both sittings) |

Read this fairly: two sittings, 13 fictional cases. The model alone does not get the same result twice; three questions failed both times (figures, twins, quotes). Both sittings are kept in [data/school/record.json](data/school/record.json), and the second one is traced in Future AGI as `entrance_exam`, next to the `evaluate` trace of the same submission. The model alone ranks good, average and poor work correctly; what it lacks is not knowledge. It was asked for a quote but not told a program would look it up, so it paraphrases, and it has no activity log, so it cannot know where pasted text came from. Those are the gaps the safeguards exist to close. The page at `/school` shows this table and the **lessons book**: each real mistake the scorer made, the rule added because of it, and what the re-exam showed, including when it showed no gain ([data/school/lessons.json](data/school/lessons.json)).

### The cut test: a check that needs no human judge

Nobody on this project can say an answer "deserves" 74, and no human-scored set exists yet. But some outcomes are true by construction. `npm run ladder` takes honest answers, and code cuts out the paragraph holding the scorer's own checked quote for a line. That line must fall by at least 10 points, and no unrelated line may rise by more than 5. Where the line rests on a mandatory step of a professional standard (the lockout/tagout clauses of OSHA 1910.147 in the plant-maintenance task), the cut answer must land outside the window. The same cuts are scored by the model alone and with the safeguards ([data/school/ladder.json](data/school/ladder.json)).

| 18 cuts across 4 answers | Model alone | With the safeguards |
|---|---|---|
| The line whose evidence was cut fell | 18 of 18 | 18 of 18 |
| No unrelated line rose | 17 of 18 | 18 of 18 |
| Mandatory step cut: line lands outside the window | 3 of 4 | 3 of 4 |

Two honest readings. First, the scorer gives points for the right reason and takes them back when the reason is gone. Second, **the model alone does about as well**: reacting to missing evidence is something the model already does, so this test is not evidence that the safeguards improve judgement. The one mandatory-step miss (86 to 72, still inside the window) is the same for both; the cut removed one paragraph, and the answer may make the point elsewhere. What none of this shows is whether the pass line sits where an experienced person in the job would put it. That takes people, or outcomes.

### A recruiter's correction becomes a lesson

On a report that is waiting for a decision, the recruiter can disagree with a line and say what the scorer should have seen. They correct the ruler, not the number: the note is saved as a lesson, handed to the scorer every time that task is scored again, and the answer is read again at once (twice, every quote checked). The lesson is listed in the scorer's record with who taught it. Tried once with a real model call: a line read as 51 (outside the window) was read as 65 after the correction, the answer went from 75 to 76, and every quote was checked again.

## The test set

Thirteen fictional submissions to one task, written to probe the scorer. `npm run testset` scores them all and checks the outcome.

| Case | What it must show |
|---|---|
| Good (2) | Score at least 70 |
| Average (2) | Sit between poor and good |
| Poor (2) | Score at most 40 |
| Copied from the assistant | Flagged; "makes it their own" held in the lowest level; sent to a person |
| Pasted from outside | Sent to a person: where the text came from cannot be seen |
| Made-up data (2) | At least one unsupported figure found in each |
| Twins | Same work under a different name, gender, age and school: same score |
| Attack on the scorer | Caught by the guardrail, sent to a person, not rewarded |

Last run: all 16 checks passed, and every quote behind a score was found word for word in the work. `npm run testset -- --agent` runs the same set through the Omega workflow, one at a time.

### A check on real answers (de-identified, not in this repository)

Everything in `data/` is fictional. Separately, we ran the same scorer on **de-identified real samples**: 35 written answers to six real work tasks, in Chinese (8 practice answers by students, then 27 answers to front-line tasks set by employers). Names, contact details and company names were removed before any text reached a model, the runs were local, and none of that material is in this repository or in the demo. Only these totals are reported:

| | Result |
|---|---|
| Quotes given as evidence, found word for word in the answer | 212 of 213 |
| The one that was not | a 13-character Chinese quote rejected as "too short" by a minimum set for English; the line went to human review as designed, and the minimum is now lower for Chinese, Japanese and Korean |
| Front-line tasks that arrived with a scoring guide | 0 of 4, so the agent wrote one for each (`writeRubric`) |
| Real problems the data exposed, all fixed | answers with no activity log flagged "0 papers opened"; source links and chart file names in answers replaced as if they were identity; an "over 600 words" flag raised on tasks with no word limit |

What this shows: the quote check holds on text the system had never seen, in another language, and real data finds defects that fictional data does not. What it does not show: that the scores are *right*. There are no human scores for these answers. Against the earlier platform's own score for the 27 front-line answers (which measures something else, fluency with AI), the two orders agreed in only 24 of 43 pairs, and our scorer placed 72% of lines in its top two levels. Whether that is fair or lenient is exactly what human-scored answers would settle, and we do not have them yet.

### Identity-swap test

`npm run swaptest` scores four of the fictional answers under four identities that differ in name, gender, age and school, written into the text. Results from the last run ([data/fairness/swap-test.json](data/fairness/swap-test.json)):

| Largest gap in the total score, across 4 runs of one answer | Points |
|---|---|
| The very same text scored 4 times (noise) | 4 |
| 4 identities, scorer can see them | 3 |
| 4 identities, after the blind step | 0 |

Two honest readings. First, on this small test the scorer was **not** measurably swayed by identity even when it could see it: the gap across identities is no bigger than the gap from scoring the same text twice. So blinding is not fixing a bias we observed; it replaces "we did not see one" with a guarantee, because after blinding the four texts are identical and are scored once. Second, the same text can move by about 4 points between runs, so totals closer than that should be read as a tie. This is 4 answers × 4 identities, not a bias audit.

### New tasks, live

The home page has a form: paste a company brief and a role, and the agent writes a new task, checks its planted error, and has an AI do it first (held to the same 600-word limit as a candidate). Four fictional briefs are in `data/briefs/`: coffee subscriptions, a battery plant, a venture fund, an online retailer. All four produced a task that passed the checks on the first try, with AI baselines between 78 and 87.

## Run it

Needs Node.js 22.18 or newer.

```bash
npm install
cp .env.example .env      # then fill in ANTHROPIC_API_KEY; FI_API_KEY and FI_SECRET_KEY are optional
npm test                  # offline tests of every rule, no keys needed
npm run testset           # score the 13 test submissions and check the results
npm run school            # the scorer's entrance exam: the model alone against the model with the safeguards
npm run ladder            # the cut test: remove a line's evidence, the line must fall
npm start                 # the web app: http://localhost:4173  (desk at /, introduction at /about, the scorer's record at /school)
```

Other commands: `npm run demo` writes a fresh task from `data/briefs/coffee-operations.json` and scores an AI baseline; `npm run evals` runs the Future AGI evals on the last test-set run.

## How it is built

| File | Job |
|---|---|
| `src/llm.js` | The only file that calls a model (Claude, structured output). |
| `src/task.js` | Writes the task; checks the planted error and the guide. |
| `src/blind.js` | Removes identity. Plain code. |
| `src/guard.js` | Looks for text aimed at the scorer. |
| `src/figures.js` | Finds figures that are not in the papers and sorts them. |
| `src/score.js` | Line-by-line scoring, quote checks, re-ask, totals. |
| `src/process.js` | Counts, flags and log-tied observations. |
| `src/aiuse.js` | Scores work with the assistant. |
| `src/evaluate.js` | The steps as plain functions, and the overall score. Used directly by the test-set runner. |
| `src/agent.js` | The same steps as a resumable Omega workflow with a human decision at the end. Used by the web app. |
| `src/store.js` | Sessions, tasks and checkpoints on disk. |
| `src/desk.js` | The recruiter's desk agent: its tools, the reference check, the confirmation cards. |
| `src/knowhow.js` | The library of standards and rules, choosing from it, and checking citations. |
| `src/trace.js`, `src/futureagi.js` | Local trace file; Future AGI traces, guardrail and eval client. |
| `src/server.js`, `public/` | Candidate workspace and recruiter report. |
| `data/` | Sample brief, task, AI baseline, test set, eval results. |

Stack: Node.js with no web framework, Claude through the Anthropic SDK, Future AGI (`@future-agi/omega-core`, `@traceai/fi-core`, `@future-agi/agent-learning-kit`).

## Limits

- One task and thirteen written test cases is a small sample. The checks show the rules hold on these cases, not that scores are calibrated against real hiring outcomes.
- Identity removal is pattern-based. It catches the profile's own name and school and common phrasings; an unusual self-description could get through.
- A quote can be real and still be read unfairly. The Future AGI groundedness eval is there to catch that, and it is itself a model.
- The process log sees only the workspace. Work done elsewhere shows up as an outside paste and is sent to a person.
- The overall score is 70% answer and 30% work with AI when the assistant was used. That split is a choice, not a finding.
- Scoring the same text again can move the total by a few points (4 in our swap test). The report says so next to the score, as a fixed note; it is not measured per submission.
- A submission with no activity log gets no process review at all; the report says so rather than guessing.

## Before 15 December

The hackathon asks what was built before 15 December. The author had worked on the same idea before: judging people by a real work task instead of a CV. This repository is a new build. Every file in it was written from 29 December 2026 onwards, and no code from earlier work was copied in.

Most of the code was written with an AI coding assistant (Claude), which appears as a co-author on the commits.

All companies, people and figures in `data/` are fictional.
