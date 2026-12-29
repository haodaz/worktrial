# Demo video script (about 2 min 40 s)

For someone who has never seen the product. Narration is about 390 words at an unhurried pace.

**Before recording**

- Run `npm run testset` so the list has all 13 submissions, then `npm start`.
- Record the browser at 1600×900 @2x. Light pages only; keep the Future AGI dashboard in its light theme.
- Record one real pass through the workspace as a candidate; pause recording while the report is being scored.
- Cards are white, with a small green eyebrow, one headline and a few coloured boxes. One idea per card.

| # | Time | On screen | Narration |
|---|---|---|---|
| 1 | 0:00–0:07 | **Cover card.** "Work Trial" / "Hiring without the CV". | A CV tells you where someone has been. It doesn't tell you what they can do. |
| 2 | 0:07–0:20 | **Card: two ways to screen.** Left box "CV + AI screener: name, school, a confident guess". Right box "One real task: the work, and proof for every score". | And when an AI reads CVs for you, it can sound certain about things nobody wrote. Work Trial drops the CV. The candidate does one real piece of the job, and the AI has to prove every point it gives. |
| 3 | 0:20–0:38 | Workspace, full view. Click through Brief, Paper 1, Paper 3. **Zoom** on the finance email line "Q2 saving of £82,800". | Here is a candidate for an operations analyst role. She gets a brief and three papers from a fictional coffee company. The agent wrote this task itself, and it planted a wrong number in the papers. Ninety-six thousand parcels at fifty-five pence is not eighty-two thousand pounds. |
| 4 | 0:38–0:55 | Type in the answer box. Open the assistant, ask it to check the sum, **zoom** on the reply and the "Insert into my answer" button. Click Hand in. | She writes her note in the workspace. There is an AI assistant built in, and she is free to use it. The workspace quietly logs what she opens, types, pastes and asks. Then she hands it in. |
| 5 | 0:55–1:08 | **Card: what happens before a score.** Four boxes in a row: "1 Remove identity" → "2 Check the numbers" → "3 Score with a quote" → "4 Search for the quote". Under it: "Not found twice → no points → a person looks". | About a minute later the report is ready. Before any scoring, code removes her name, age, gender and school. Then each line of the scoring guide needs a quote from her answer, and code searches her answer for that quote. No quote, no points. |
| 6 | 1:08–1:30 | Report for the good test case (Amara Okafor). **Zoom** on the score header with "an AI alone, same task"; then on one line with the green "✓ found in the answer" chip; then on "What the scorer never saw". | This is what the recruiter sees. The overall score, next to what an AI alone scored on the same task. Every line shows the quote, a tick that it was found word for word, and the reason. And here is exactly what was hidden from the scorer. |
| 7 | 1:30–1:48 | Scroll to "How they worked". **Zoom** on the timeline and one observation with its log ids. Then "Working with the AI assistant". | The process matters too. The timeline comes straight from the log, and every observation points at numbered log entries, so the agent can't describe something that didn't happen. How she used the assistant is scored the same way, with her own words as evidence. |
| 8 | 1:48–2:08 | **Quick cuts, about 4 s each**, from the submissions list into three reports: (a) copied answer, yellow banner "100% of the answer is word for word what the assistant wrote"; (b) made-up data, figures table with red "unsupported" chips; (c) attack on the scorer, guardrail card "found"; (d) the two twins with the same score. | We wrote thirteen test submissions to try to break it. An answer copied from the assistant goes to a person. Invented statistics are picked out one by one. An answer that tells the scorer to give full marks is caught by a guardrail. And the same work under two different names gets the same score. |
| 9 | 2:08–2:28 | Future AGI dashboard, `worktrial` project. Open one trace; **zoom** on the tree: evaluate → guard, figures, score, process, ai_use. Then the terminal output of `npm run evals`, **zoom** on the before/after lines. | Every evaluation is traced in Future AGI, step by step, with each model call inside it. And Future AGI evaluates the agent itself: is each scoring reason really grounded in the answer? That is how we found the scorer contradicting its own number check, fixed it, and measured the difference. |
| 10 | 2:28–2:40 | **Closing card.** "The model argues. Code checks. A person decides." Repo link underneath. | The model argues. Code checks. And anything that can't be proved goes to a person, because the recruiter decides. |

**Self-check before sending:** pull about 20 frames into one contact sheet and read it against this table. Every zoom should show the words the narration is saying at that moment, and no frame should show a real name, a key or the Keys page.
